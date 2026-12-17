import { database } from "../../../Controllers/myConnectionFile.js";

export const requestId = value => typeof value === "string" && /^[1-9]\d{0,19}$/.test(value)
    && BigInt(value) <= 18446744073709551615n;

export async function followRequests(req, res) {
    const { before } = req.query;
    if (Object.keys(req.query).some(key => key !== "before") || (before !== undefined && !requestId(before))) {
        return res.status(400).json({ err: "Invalid request cursor." });
    }
    const limit = 20;
    const params = [req.authData.user_id];
    if (before) params.push(before);
    const [rows] = await database.query(
        `SELECT CAST(r.request_id AS CHAR) AS requestId, r.created_at, u.username, u.avatar, u.name
         FROM follow_requests r JOIN users u ON u.user_id = r.requester_id
         WHERE r.owner_id = ? AND u.acStatus = 1 ${before ? "AND r.request_id < ?" : ""}
         ORDER BY r.request_id DESC LIMIT ?`, [...params, limit + 1]);
    const requests = rows.slice(0, limit);
    res.set("Cache-Control", "private, no-store");
    res.json({ requests, next: rows.length > limit ? requests.at(-1).requestId : null });
}
