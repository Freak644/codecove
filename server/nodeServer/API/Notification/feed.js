import { publishChanges } from "./live.js";
import { database } from "../../Controllers/myConnectionFile.js";
import redis from "../../Controllers/src/config/redis.js";

import { acknowledge, cursor, filters, readActivity } from "./inbox.js";
export { cursor };

export async function notifications(req, res) {
    const { type = "", before } = req.query;
    if ((!filters.has(type) && type !== "summary") || (before !== undefined && !cursor(before)) ||
        Object.keys(req.query).some(k => !["type","before"].includes(k)))
        return res.status(400).json({ err: "Invalid notification filter." });
    res.json(await readActivity(database, req.authData.user_id, type, before));
}

export async function markRead(req, res) {
    const uid = req.authData.user_id;
    const changed = await acknowledge(database, uid, req.body);
    if (changed) await publishChanges(redis, [uid]).catch(() => {});
    res.json({ changed });
}
