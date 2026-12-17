import { database } from "../../Controllers/myConnectionFile.js";

export async function collection(req, res) {
    const viewer = req.authData.user_id;
    const { username } = req.query;
    if (username !== undefined && (typeof username !== "string" || !username.trim() || username.length > 50)) {
        return res.status(400).json({ err: "Invalid username." });
    }
    const [[account]] = await database.execute(
        `SELECT u.user_id, u.username FROM users u
         WHERE ${username === undefined ? "u.user_id" : "u.username"} = ? AND u.acStatus = 1
         AND (u.user_id = ? OR u.private_ac = 0 OR EXISTS (
            SELECT 1 FROM follows WHERE following_id = u.user_id AND follower_id = ?))`,
        [username ?? viewer, viewer, viewer]);
    if (!account) return res.status(404).json({ err: "Collection unavailable." });

    const own = account.user_id === viewer;
    const [badges] = await database.execute(
        `SELECT a.code, a.badge_url, a.ach_mean AS description, a.difficulty, a.conditions, ua.achieved_at
         FROM achievements a LEFT JOIN user_achievements ua
             ON ua.achievement_id = a.achievement_id AND ua.user_id = ?
         WHERE a.achievement_id LIKE 'v1-%' ORDER BY a.achievement_id`, [account.user_id]);
    let progress;
    if (own) {
        const [[row]] = await database.execute(
            "SELECT solved, launches, lessons, best_stars FROM achievement_progress WHERE user_id = ?", [viewer]);
        progress = row ?? { solved: 0, launches: 0, lessons: 0, best_stars: 0 };
    }
    res.set("Cache-Control", "private, no-store");
    res.json({ username: account.username, own, badges, progress });
}
