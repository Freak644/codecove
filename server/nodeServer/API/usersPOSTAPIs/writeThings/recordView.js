import { eligibleProjectWatch } from "../../projects/watchReceipt.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { visibleToViewer } from "../postAccess.js";

export async function recordView(req, res) {
    const { post_id: postId, source, visible_ms: visibleMs } = req.body ?? {};
    const viewer = req.authData.user_id;
    if (typeof postId !== "string" || !/^[\w-]{21}$/.test(postId)) {
        return res.status(400).json({ err: "Invalid post" });
    }
    if (!["feed", "detail"].includes(source) || !Number.isSafeInteger(visibleMs) || visibleMs < 5000) {
        return res.status(400).json({ err: "A watch requires five visible seconds" });
    }
    try {
        const views = await withTransaction(database, async connection => {
            await connection.execute("SELECT user_id FROM users WHERE user_id = ? FOR UPDATE", [viewer]);
            const [rows] = await connection.execute(`SELECT p.totalViews, p.post_moment FROM posts p
                WHERE p.post_id = ? AND ${visibleToViewer} FOR UPDATE`, [postId, viewer, viewer]);
            if (!rows.length) return null;
            if (rows[0].post_moment === "project" && (source !== "detail" || visibleMs < 10000 ||
                !eligibleProjectWatch(req.body.watchReceipt, req.authData, postId))) return false;
            const currentCount = Number(rows[0].totalViews);
            try {
                await connection.execute(
                    "INSERT INTO post_views (post_id, user_id, watch_source) VALUES (?, ?, ?)",
                    [postId, viewer, source]);
            } catch (error) {
                if (error.code === "ER_DUP_ENTRY") return currentCount;
                throw error;
            }
            await connection.execute("UPDATE posts SET totalViews = totalViews + 1 WHERE post_id = ?", [postId]);
            return currentCount + 1;
        });
        if (views === false) return res.status(400).json({ err: "Open the project for ten visible seconds." });
        if (views === null) return res.status(404).json({ err: "Post unavailable" });
        return res.json({ totalViews: views });
    } catch (error) {
        console.error("Record post view", error.message);
        return res.status(500).json({ err: "Could not record view" });
    }
}
