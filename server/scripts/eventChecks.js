import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import express from "express";
import mysql from "mysql2/promise";
import sharp from "sharp";
import { instant, eventLink } from "../shared/events.js";
import { apiError } from "../nodeServer/Controllers/src/middleware/requestBody.js";

const dir = process.env.NOTIFICATION_TEST_DIR;
assert.match(dir || "", /^\/tmp\/echo-notifications\.[a-zA-Z0-9]+$/);
const socketPath = dir + "/mysql.sock";
const connection = await mysql.createConnection({ socketPath, user: "root", multipleStatements: true });
let db, http;
try {
    for (const name of ["init", "events", "events"])
        await connection.query(await readFile("nodeServer/mySQL/" + name + ".sql", "utf8"));
    await connection.query((await readFile("nodeServer/mySQL/safety.sql", "utf8")).split(";")[0]);
    db = mysql.createPool({ socketPath, user: "root", database: "echonexy_db" });
    const owner = randomUUID(),
        guest = randomUUID();
    for (const id of [owner, guest]) {
        await db.execute("INSERT INTO users (user_id,name,username,email) VALUES (?,?,?,?)", [
            id,
            "Host",
            id,
            id,
        ]);
        await db.execute("INSERT INTO roles (user_id,role_name) VALUES (?,?)", [
            id,
            id === owner ? "verified" : "user",
        ]);
    }
    process.env.SAFETY_SOCKET = "/test";
    const { makeEvents } = await import("../nodeServer/API/Events/router.js");
    const app = express();
    let staff = null;
    const auth = (req, res, next) => {
        req.authData = { user_id: req.get("viewer") };
        next();
    };
    app.use(
        makeEvents(
            db,
            { read: auth, media: auth, write: auth, uploadBudget: auth },
            async (path, { ids }, uid) => {
                assert.equal(path, "/badge-list");
                assert.deepEqual(ids, [uid]);
                if (staff === "offline") throw Error();
                return { [uid]: { staff } };
            },
        ),
    );
    app.use(apiError);
    http = app.listen(0, "127.0.0.1");
    await once(http, "listening");
    const cover = await sharp({ create: { width: 160, height: 90, channels: 3, background: "blue" } })
        .png()
        .toBuffer();
    if (process.env.EVENT_BROWSER_BUILD) {
        process.argv[2] = process.env.EVENT_BROWSER_BUILD;
        const { checkEvents } = await import("../../client/tests/events.browser.mjs");
        await checkEvents({
            port: http.address().port,
            owner,
            guest,
            cover,
            setStaff: (value) => {
                staff = value;
            },
        });
    }
    const request = async (path, expected, viewer = owner, method = "GET", body) => {
        const res = await fetch("http://127.0.0.1:" + http.address().port + "/" + path, {
            headers: { viewer, "Sec-Fetch-Site": "same-origin" },
            method,
            body,
        });
        const data = res.headers.get("content-type")?.includes("json")
            ? await res.json()
            : Buffer.from(await res.arrayBuffer());
        if (expected === null) return res.status;
        assert.equal(
            res.status,
            expected,
            method + " " + path + " " + JSON.stringify(data.err || res.status),
        );
        return data;
    };
    const id = randomUUID();
    const event = {
        kind: "meetup",
        title: "Local 💻",
        description: "Discuss open source",
        link: "https://maps.app.goo.gl/xyz",
        zone: "Asia/Kolkata",
        format: "In person",
        starts: "2090-03-13T10:00",
        ends: "2090-03-14T10:00",
        schedule: [{ label: "Kickoff", at: "2090-03-13T10:00" }],
        publish: true,
        revision: 0,
        keepCover: false,
    };
    const put = (change, expected, viewer = owner, image = cover, key = id) => {
        const form = new FormData();
        form.set("event", JSON.stringify({ ...event, ...change }));
        if (image) form.set("cover", new Blob([image]), "cover.png");
        return request(key, expected, viewer, "PUT", form);
    };
    assert.throws(() => instant("2027-03-14T02:30", "America/New_York"));
    assert.throws(() => instant("2027-11-07T01:30", "America/New_York"));
    for (const link of [
        "javascript:alert(1)",
        "https://google.com.evil.net/maps",
        "https://google.com@evil.net/maps",
        "https://www.google.com/url?q=foo",
        "https://maps.app.goo.gl.evil.com/a",
        "https://maps.app.goo.gl/abc?link=https://example.com",
        "https://google.com/maps/../url",
    ]) {
        assert.equal(eventLink(link, "meetup"), null);
    }
    assert.ok(eventLink("https://www.google.com/maps/place/India", "meetup"));
    if (process.env.EVENT_BROWSER_BUILD) await db.execute("DELETE FROM events WHERE host_id=?", [owner]);
    const { checkSession } = await import("./eventSessionChecks.js");
    await checkSession(db, dir, owner, event, cover);
    await put({}, 403, guest);
    await put({ kind: "hackathon" }, 403, guest);
    await put({ link: "https://example.com" }, 400);
    await put({ description: "Visit https://example.com" }, 400);
    await put({ ends: event.starts }, 400);
    await put({ host_id: guest }, 400);
    await put({}, 400, owner, Buffer.from("<svg/>"));
    await put({}, 400, owner, null);
    for (staff of ["staff", "founder", "offline"]) await put({}, staff === "offline" ? 503 : 403);
    staff = "staff";
    assert.equal((await request("host", 200)).meetup, "staff");
    await put({ kind: "hackathon", link: "https://sprint.dev/register" }, 200, owner, cover, randomUUID());
    staff = null;
    await put({ publish: false }, 200);
    await request(id, 404, guest);
    await request(id + "/cover", 404, guest);
    await request(id + "/bookmark", 404, guest, "PUT");
    assert.equal((await request("?view=drafts", 200)).items.length, 1);
    assert.equal((await request("?view=drafts", 200, guest)).items.length, 0);
    await db.execute("UPDATE roles SET role_name='verified' WHERE user_id=?", [guest]);
    const publish = { revision: 1, keepCover: true };
    await put(publish, 409, guest, null);
    staff = "staff";
    await put(publish, 403, owner, null);
    staff = null;
    await put(publish, 200, owner, null);
    await put(publish, 409, owner, null);
    await request(id + "/draft", 404, owner, "DELETE");
    const item = await request(id, 200, guest);
    assert.equal(item.starts, Date.parse("2090-03-13T04:30Z"));
    assert.equal(item.schedule[0].at, item.starts);
    assert.equal(item.title, event.title);
    assert.equal((await sharp(await request(id + "/cover", 200, guest)).metadata()).format, "webp");
    for (let n = 0; n < 2; n++) await request(id + "/bookmark", 204, guest, "PUT");
    assert.equal((await request("?view=bookmarks", 200, guest)).items.length, 1);
    await request(id + "/bookmark", 204, guest, "DELETE");
    assert.equal((await request("?view=bookmarks", 200, guest)).items.length, 0);
    for (let n = 0; n < 17; n++) await put({}, 200, owner, cover, randomUUID());
    const first = await request("", 200);
    const second = await request("?after=" + first.next, 200);
    assert.equal(new Set([...first.items, ...second.items].map((e) => e.event_id)).size, 19);
    const draft = randomUUID();
    await put({ publish: false }, 200, owner, cover, draft);
    await request(draft + "/draft", 404, guest, "DELETE");
    await put({ publish: false, revision: 1 }, 200, owner, null, draft);
    await request(draft + "/cover", 404);
    await put({ publish: false, revision: 2 }, 200, owner, cover, draft);
    const races = await Promise.all(
        [1, 2].map(() => put({ publish: false, revision: 3 }, null, owner, cover, draft)),
    );
    assert.deepEqual(races.sort(), [200, 409]);
    assert.equal((await request(draft, 200)).revision, 4);
    await request(draft + "/draft", 204, owner, "DELETE");
    assert.equal(
        (await db.execute("SELECT event_id FROM event_covers WHERE event_id=?", [draft]))[0].length,
        0,
    );
    const { saveEvent } = await import("../nodeServer/API/Events/store.js");
    const { validateEvent } = await import("../nodeServer/API/Events/validation.js");
    await db.query(
        "CREATE TRIGGER fail_cover BEFORE INSERT ON event_covers FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test failure'",
    );
    await assert.rejects(saveEvent(db, owner, draft, validateEvent(event), cover), /test failure/);
    await request(draft, 404);
    await db.execute("UPDATE roles SET role_name='user' WHERE user_id=?", [owner]);
    await put({}, 403);
    console.log("Event HTTP / MySQL checks passed");
} finally {
    http?.close();
    await db?.end();
    await connection.end();
}
