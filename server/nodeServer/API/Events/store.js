import { eventLevel, maxLevel, policyMessage } from "../../Controllers/src/services/audience.js";
import { eventId } from "../../../shared/events.js";
import { EventError } from "./validation.js";

const visible =
    "u.acStatus=1" +
    (process.env.SAFETY_SOCKET
        ? ` AND NOT EXISTS
    (SELECT 1 FROM account_effects a WHERE a.target=u.user_id AND a.effect='hide'
    AND a.scope='profile' AND a.active=1)`
        : "");
const host = "u.username,u.name,u.avatar,COALESCE(r.role_name='verified',0) verified";
const people = "users u LEFT JOIN roles r ON u.user_id=r.user_id";

export async function currentHost(db, uid, lock = false) {
    const [[row]] = await db.execute(
        `SELECT ${host} FROM ${people}
        WHERE u.user_id=? AND ${visible}${lock ? " FOR SHARE" : ""}`,
        [uid],
    );
    if (!row || (lock && !row.verified)) throw new EventError("Only verified hosts can create events.", 403);
    return row;
}

const summary = `e.event_id,e.kind,e.title,e.format,e.zone,e.starts,e.ends,e.revision,e.has_cover,
    e.published,${host},b.user_id IS NOT NULL bookmarked`;
const joins = `FROM events e JOIN users u ON u.user_id=e.host_id
    LEFT JOIN roles r ON r.user_id=u.user_id
    LEFT JOIN event_bookmarks b ON b.event_id=e.event_id AND b.user_id=?`;

export async function listEvents(db, uid, { view = "upcoming", after = "" }) {
    const drafts = view === "drafts";
    if (!["drafts", "bookmarks", "upcoming"].includes(view)) throw new EventError("Invalid view.");
    const params = [uid];
    let filter;
    if (drafts) {
        filter = "e.host_id=? AND e.published=0";
        params.push(uid);
        if (after) {
            if (!eventId.test(after)) throw new EventError("Invalid cursor.");
            filter += " AND e.event_id>?";
            params.push(after);
        }
    } else {
        filter = "e.published=1 AND ";
        if (view === "bookmarks") filter += "b.user_id IS NOT NULL";
        else {
            filter += "e.starts>?";
            params.push(Date.now());
        }
        if (after) {
            const [ms, id, ...extra] = after.split(":");
            if (!/^\d{12,13}$/.test(ms) || !eventId.test(id) || extra.length)
                throw new EventError("Invalid cursor.");
            filter += " AND (e.starts>? OR (e.starts=? AND e.event_id>?))";
            params.push(Number(ms), Number(ms), id);
        }
    }
    const [items] = await db.execute(
        `SELECT ${summary} ${joins}
        WHERE ${filter} AND ${visible} AND e.safety_level <= ${maxLevel()} ORDER BY ${drafts ? "" : "e.starts,"}e.event_id LIMIT 19`,
        params,
    );
    const last = items[17];
    const next = items.length > 18 ? (drafts ? "" : last.starts + ":") + last.event_id : null;
    return { items: items.slice(0, 18), next };
}

export async function getEvent(db, uid, id, cover = false) {
    const [[row]] = await db.execute(
        cover
            ? `SELECT c.image,e.revision FROM events e JOIN users u ON e.host_id=u.user_id
        JOIN event_covers c ON c.event_id=e.event_id` + access()
            : `SELECT ${summary},e.description,e.link,e.schedule ${joins}` + access(),
        cover ? [id, uid] : [uid, id, uid],
    );
    if (!row) throw new EventError("Event unavailable.", 404);
    return row;
}
const access = () => ` WHERE e.safety_level <= ${maxLevel()} AND e.event_id=? AND (e.published=1 OR e.host_id=?) AND ${visible}`;

export async function bookmark(db, uid, id, add) {
    if (!add) {
        await db.execute("DELETE FROM event_bookmarks WHERE user_id=? AND event_id=?", [uid, id]);
        return;
    }
    const [[match]] = await db.execute(
        `SELECT 1 FROM events e JOIN users u ON u.user_id=e.host_id
        WHERE e.event_id=? AND e.safety_level <= ${maxLevel()} AND e.published=1 AND ${visible}`,
        [id],
    );
    if (!match) throw new EventError("Event unavailable.", 404);
    await db.execute("INSERT INTO event_bookmarks VALUES (?,?) ON DUPLICATE KEY UPDATE event_id=event_id", [
        uid,
        id,
    ]);
}

// A client-chosen UUID protects even the first publication from duplicate submissions.
// Later writes require an exact draft revision. Publication closes the editing path.
export async function saveEvent(db, uid, id, data, image) {
    const level=eventLevel(data);
    if(level>maxLevel()) throw new EventError(policyMessage,422);
    const conn = await db.getConnection();
    const {
        revision,
        kind,
        title,
        description,
        zone,
        format,
        starts,
        ends,
        link,
        schedule,
        publish,
        keepCover,
    } = data;
    try {
        await conn.beginTransaction();
        await currentHost(conn, uid, true);
        let previousCover = false;
        if (revision) {
            const [[draft]] = await conn.execute(
                "SELECT has_cover FROM events WHERE event_id=? AND host_id=? AND published=0 AND revision=? FOR UPDATE",
                [id, uid, revision],
            );
            if (!draft) throw new EventError("Draft unavailable or changed. Reload your drafts.", 409);
            previousCover = Boolean(draft.has_cover);
        }
        const hasCover = Boolean(image || (keepCover && previousCover));
        if (publish && !hasCover) throw new EventError("Select a cover image.");
        if (publish && starts <= Date.now()) throw new EventError("The event must start in the future.");
        const values = [
            level,
            kind,
            title,
            description,
            zone,
            format,
            starts,
            ends,
            link,
            JSON.stringify(schedule),
            publish,
            hasCover,
            revision + 1,
            id,
            uid,
        ];
        if (revision) {
            await conn.execute(
                `UPDATE events SET safety_level=?,kind=?,title=?,description=?,zone=?,format=?,starts=?,ends=?,link=?,
                schedule=?,published=?,has_cover=?,revision=? WHERE event_id=? AND host_id=?`,
                values,
            );
        } else {
            await conn.execute(
                `INSERT INTO events (safety_level,kind,title,description,zone,format,starts,ends,link,schedule,
                published,has_cover,revision,event_id,host_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
                values,
            );
        }
        if (image)
            await conn.execute(
                `INSERT INTO event_covers VALUES (?,?) AS new
            ON DUPLICATE KEY UPDATE image=new.image`,
                [id, image],
            );
        else if (!hasCover && previousCover)
            await conn.execute("DELETE FROM event_covers WHERE event_id=?", [id]);
        await conn.commit();
        return { event_id: id, revision: revision + 1, published: publish };
    } catch (err) {
        await conn.rollback();
        if (err.code === "ER_DUP_ENTRY")
            throw new EventError("Event already saved. Reload your events.", 409);
        throw err;
    } finally {
        conn.release();
    }
}
