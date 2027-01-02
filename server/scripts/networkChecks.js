import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { nanoid } from "nanoid";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import express from "express";
import mysql from "mysql2/promise";
import { network } from "../nodeServer/API/getUsers/userInfo/network.js";
import { backfillLanguages, indexLanguages } from "../nodeServer/API/projects/languageIndex.js";
import { fileInfo } from "../nodeServer/API/projects/files.js";

const dir = process.env.NOTIFICATION_TEST_DIR;
assert.match(dir || "", /^\/tmp\/echo-notifications\.[a-zA-Z0-9]+$/);
const socketPath = dir + "/mysql.sock";
const connection = await mysql.createConnection({ socketPath, user: "root", multipleStatements: true });
let db, http;
try {
    for (const name of ["init", "network", "network"])
        await connection.query(await readFile("nodeServer/mySQL/" + name + ".sql", "utf8"));
    await connection.query((await readFile("nodeServer/mySQL/safety.sql", "utf8")).split(";")[0]);
    db = mysql.createPool({ socketPath, user: "root", database: "echonexy_db" });
    process.env.SAFETY_SOCKET = "/test";
    const app = express();
    app.get("/readUser/network", network(db));
    http = app.listen(0, "127.0.0.1");
    await once(http, "listening");
    const endpoint = "http://127.0.0.1:" + http.address().port + "/readUser/network";
    async function load(filters = {}, expected = 200) {
        const res = await fetch(endpoint + "?" + new URLSearchParams(filters));
        assert.equal(res.status, expected);
        return res.json();
    }
    async function developer(username, name, bio = "Building developer tools.") {
        const id = randomUUID();
        await db.execute("INSERT INTO users(user_id,username,name,bio,email) VALUES(?,?,?,?,?)", [
            id,
            username,
            name,
            bio,
            id + "@example.invalid",
        ]);
        return id;
    }
    async function project(owner, paths, status = "published", likes = 0, author = owner) {
        const id = randomUUID();
        const files = paths.map((name, i) => ({
            ...fileInfo(name, Buffer.alloc(100 - i)),
            language: "Wrong",
        }));
        await db.execute(
            "INSERT INTO posts(post_id,user_id,images_url,caption,moderationLevel,post_moment,status,totalLike) VALUES(?,?,JSON_ARRAY(),'private content',0,'project',?,?)",
            [id, author, status, likes],
        );
        await db.execute(
            "INSERT INTO projects(post_id,storage_id,owner_id,title,summary,readme,licence,files) VALUES(?,?,?,'Title','','','MIT',?)",
            [id, id.slice(0, 21), owner, JSON.stringify(files)],
        );
        return id;
    }
    const a = await developer("aarav_dev", "Aarav Mehta", "Building fast developer tools.");
    await db.execute("UPDATE users SET avatar='/fixture.svg' WHERE user_id=?", [a]);
    const b = await developer("yuna", "Yuna Park", "ML engineer working on speech.");
    const c = await developer("james", "James Cole", "Backend engineer and API designer.");
    const d = await developer("leilah", "Leila Hassan", "Working on distributed systems.");
    const e = await developer("diegodev", "Diego Silva", "Open source game developer.");
    const f = await developer("mayap", "Maya Patel", "I build tools for data teams.");
    const privateOnly = await developer("private", "Private");
    await project(a, ["main.RS", "lib.rs", "code.c", "README.md"], "published", 150);
    const python = await project(a, ["model.py"], "publiced");
    await project(a, ["secret.swift"], "private", 5000);
    await project(b, ["app.py", "x.c"], "published", 120);
    await project(c, ["core.java", "unit.cs", "app.tsx"], "published", 100);
    await project(d, ["main.rs", "Main.java"], "published", 90);
    await project(e, ["game.cs", "dev.c"], "published", 80);
    await project(f, ["app.py", "app.ts"], "published", 70);
    await project(privateOnly, ["app.py"], "private");
    await project(privateOnly, ["hidden.swift"], "hidden");
    await project(privateOnly, ["wrong.swift"], "published", 5000, a);
    await backfillLanguages(connection);
    await backfillLanguages(connection);
    const all = await load();
    assert.equal(all.items.length, 6);
    assert.equal(all.items[0].projects, 2);
    assert.deepEqual(all.items[0].languages, ["Rust", "Python", "C"]);
    assert.doesNotMatch(JSON.stringify(all), /Wrong|Swift|secret|private content|README|post_id/);
    assert.equal((await load({ q: "@AARAV_" })).items.length, 1);
    assert.equal((await load({ q: "MeHtA" })).items.length, 1);
    assert.equal((await load({ q: "%" })).items.length, 0);
    assert.equal((await load({ languages: "C#,TypeScript" })).items[0].username, "james");
    const both = () => load({ languages: "Rust,Python" });
    assert.equal((await both()).items.length, 1);
    await load({ languages: "made-up" }, 400);
    await load({ after: "abc" }, 400);
    await load({ sort: "made-up" }, 400);
    if (process.env.NETWORK_BROWSER_BUILD) {
        process.argv[2] = process.env.NETWORK_BROWSER_BUILD;
        const { checkNetwork } = await import("../../client/tests/network.browser.mjs");
        await checkNetwork(endpoint);
    }
    await db.execute("UPDATE posts SET status='private' WHERE post_id=?", [python]);
    assert.equal((await both()).items.length, 0);
    assert.equal((await load()).items[0].projects, 1);
    assert.deepEqual((await load()).items[0].languages, ["Rust", "C"]);
    await db.execute("UPDATE posts SET status='published' WHERE post_id=?", [python]);
    await connection.beginTransaction();
    await indexLanguages(connection, python, [fileInfo("test.cpp", Buffer.from("src"))]);
    await connection.rollback();
    assert.equal((await both()).items.length, 1);
    await indexLanguages(db, python, [
        fileInfo("test.cpp", Buffer.from("src")),
        fileInfo("test.py", Buffer.alloc(0)),
    ]);
    assert.equal((await both()).items.length, 0);
    assert.equal((await load({ languages: "C++" })).items.length, 1);
    await db.execute("DELETE FROM posts WHERE post_id=?", [python]);
    assert.equal((await load({ languages: "C++" })).items.length, 0);
    await db.execute("UPDATE users SET acStatus=0 WHERE user_id=?", [b]);
    await db.execute(
        "INSERT INTO account_effects(action_id,target,scope,effect,source_order,version,active,accepted) VALUES(UUID(),?,'profile','hide',1,1,1,1)",
        [d],
    );
    assert.equal((await load()).items.length, 4);
    for (let i = 0; i < 13; i++) await project(await developer("extra" + i, "Extra"), []);
    for (const sort of ["recommended", "recent"]) {
        const first = await load({ sort });
        const next = await load({ after: first.next, sort });
        assert.equal(first.items.length, 12);
        assert.equal(new Set([...first.items, ...next.items].map((i) => i.username)).size, 17);
        assert.equal(next.next, null);
    }
    // Exercise the same write paths as new uploads, forks and file edits.
    // Redirect the database and all file storage into the disposable test run.
    const cwd = process.cwd();
    globalThis.networkPool = db;
    const hooks = registerHooks({
        load(url, ctx, next) {
            if (url.endsWith("/nodeServer/Controllers/myConnectionFile.js")) {
                return {
                    shortCircuit: true,
                    format: "module",
                    source: "export const database=globalThis.networkPool;",
                };
            }
            return next(url, ctx);
        },
    });
    try {
        process.chdir(dir);
        const { insertProject } = await import("../nodeServer/API/projects/repository.js");
        const { writeTree } = await import("../nodeServer/API/projects/sourceTree.js");
        const { updateSources } = await import("../nodeServer/API/projects/addSources.js");
        const { forkProject } = await import("../nodeServer/API/projects/forkProject.js");
        const { withTransaction } = await import("../nodeServer/Controllers/withTransaction.js");
        const owner = await developer("owner", "Project owner");
        const id = nanoid(),
            storage = nanoid();
        const code = Buffer.from("package main");
        const files = await writeTree(storage, [fileInfo("main.go", code)], new Map([["main.go", code]]));
        await withTransaction(db, (c) =>
            insertProject(c, id, owner, {
                files,
                storage_id: storage,
                title: "Network",
                summary: "Testing automatic badges",
                licence: "MIT",
                readme: "",
                github_repo: null,
                has_thumbnail: false,
            }),
        );
        assert.equal((await load({ languages: "Go" })).items.length, 1);
        const req = { params: { id }, authData: { user_id: owner } };
        const extra = Buffer.from("print(1)");
        const file = fileInfo("test.py", extra);
        await updateSources(req, [file], [null], [extra]);
        const pair = () => load({ languages: "Go,Python" });
        assert.equal((await pair()).items.length, 1);
        await forkProject(
            { params: { id }, authData: { user_id: f } },
            { json: (result) => assert.ok(result.post_id) },
        );
        assert.equal((await pair()).items.length, 2);
        const empty = Buffer.alloc(0);
        await updateSources(req, [fileInfo("test.py", empty)], [file.version], [empty], { replace: true });
        assert.deepEqual(
            (await pair()).items.map((item) => item.username),
            ["mayap"],
        );
    } finally {
        hooks.deregister();
        delete globalThis.networkPool;
        process.chdir(cwd);
    }
    console.log("Network HTTP and MySQL checks passed");
} finally {
    http?.close();
    await db?.end();
    await connection.end();
}
