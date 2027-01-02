import { safetyLevel, maxLevel, policyMessage } from "../../../Controllers/src/services/audience.js";
import { queueActivity } from "../../Notification/events.js";
import { contribute } from "../../getUsers/userInfo/contributions.js";
import { createHash } from "node:crypto";
import { nanoid } from "nanoid";
import { recordInteraction } from "../../../Controllers/src/services/interactions.js";
import { visiblePost } from "../postAccess.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";
import { moderateContent } from "../../../Controllers/src/services/moderateContent.js";

export async function CommentAPI(req, res) {
    const viewer = req.authData.user_id;
    const { text, pID: postId, requestId } = req.body ?? {};
    try {
        if (typeof text !== "string" || !text.trim() || text.length > 400 ||
            typeof postId !== "string" || !postId.trim() || postId.length > 36) {
            return res.status(400).json({ err: "Invalid comment" });
        }
        if (requestId !== undefined && (typeof requestId !== "string" || !/^[a-f0-9]{32}$/.test(requestId))) {
            return res.status(400).json({ err: "Invalid comment request" });
        }
        const commentId = requestId
            ? createHash("sha256").update(JSON.stringify([viewer, postId, requestId])).digest("base64url").slice(0, 21)
            : nanoid();
        const result = await withTransaction(database, async connection => {
            await connection.execute("SELECT user_id FROM users WHERE user_id = ? FOR UPDATE", [viewer]);
            const [[post]] = await connection.execute(`SELECT p.user_id, p.moderationLevel FROM posts p
                WHERE p.post_id = ? AND p.canComment = 1 AND ${visiblePost()} FOR UPDATE`, [postId]);
            if (!post) return { status: 404, err: "Post unavailable" };

            let added = true;
            if (requestId) {
                const [existing] = await connection.execute(
                    "SELECT commentID FROM comments WHERE commentID = ? AND user_id = ? AND post_id = ?",
                    [commentId, viewer, postId]);
                added = existing.length === 0;
            }
            if (added) {
                const level = safetyLevel(text);
                if (level > maxLevel()) return {status:422,err:policyMessage};
                const moderation = moderateContent(text, post.moderationLevel);
                if (moderation.reject) return { status: 422, err: "Comment rejected by moderation" };
                const warnings = moderation.matches.map(match => match.category);
                await connection.execute(
                    "INSERT INTO comments (commentID, post_id, user_id, comment, warnCategory, safety_level) VALUES (?,?, ?, ?, ?, ?)",
                    [commentId, postId, viewer, moderation.safeString, JSON.stringify(warnings), level]);
                await contribute(connection, viewer, "comment", postId, commentId, commentId);
                await queueActivity(connection, "Comment", viewer, post.user_id, postId);
                await recordInteraction(connection, "comment", viewer, { postId, commentId });
                await connection.execute("UPDATE posts SET totalComment = totalComment + 1 WHERE post_id = ?", [postId]);
            }
            const [[comment]] = await connection.execute(`SELECT u.username, u.avatar, c.*,
                EXISTS (SELECT 1 FROM roles badge WHERE badge.user_id=u.user_id AND badge.role_name='verified') AS verified,
                EXISTS (SELECT 1 FROM commentLikes li WHERE li.user_id = ? AND li.commentID = c.commentID) AS isLiked
                FROM comments c JOIN users u ON u.user_id = c.user_id WHERE c.commentID = ? AND c.safety_level <= ${maxLevel()}`, [viewer, commentId]);
            if (!comment) return {status:404,err:"Comment unavailable"};
            delete comment.safety_level;
            return { added, owner: post.user_id, comment };
        });
        if (result.err) return res.status(result.status).json({ err: result.err });
        return res.json({ pass: result.comment });
    } catch (error) {
        console.error("Create comment", error.code ?? error.name);
        return res.status(500).json({ err: "Could not add comment" });
    } finally {
        completeRequest(req.userIp, req.originalUrl.split("?")[0]);
    }
}
