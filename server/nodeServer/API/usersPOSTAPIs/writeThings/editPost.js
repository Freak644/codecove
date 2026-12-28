import { syncMentions } from "../../Notification/events.js";
import { mentions, mentionLimit, mentionError } from "../../../../shared/mentions.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { validateCaption, ValidationError } from "../../Promulgation/postValidator.js";
import { ProjectError, textField } from "../../projects/files.js";

export async function editPost(req, res) {
    const { post_id, caption, title, summary } = req.body;
    const owner = req.authData.user_id;
    try {
        const changes = await withTransaction(database, async connection => {
            const [[post]] = await connection.execute(
                "SELECT post_moment, caption FROM posts WHERE post_id = ? AND user_id = ? FOR UPDATE",
                [post_id, owner]
            );
            if (!post) return null;

            const edit = {};
            if (post.post_moment === "project") {
                if (caption !== undefined) throw new ValidationError("Edit the project title and description.");
                edit.title = textField(title, 140, "project title");
                edit.summary = textField(summary, 160, "description");
                edit.caption = edit.title + "\n" + edit.summary;
                const [result] = await connection.execute(
                    `UPDATE projects SET title=?, summary=?, updated_at=CURRENT_TIMESTAMP(3)
                     WHERE post_id=? AND owner_id=?`,
                    [edit.title, edit.summary, post_id, owner]
                );
                if (!result.affectedRows) return null;
            } else {
                if (title !== undefined || summary !== undefined) throw new ValidationError("Only the post text can be edited.");
                edit.caption = validateCaption(caption, post.post_moment === "article" ? "article" : "moment");
            }
            if (mentions(edit.caption).length > mentionLimit) throw new ValidationError(mentionError);
            await syncMentions(connection, owner, post_id, edit.caption, post.caption || "");
            await connection.execute("UPDATE posts SET caption=? WHERE post_id=? AND user_id=?", [edit.caption, post_id, owner]);
            return edit;
        });
        if (!changes) return res.status(404).json({ err: "Post unavailable." });
        res.json(changes);
    } catch (error) {
        if (error instanceof ValidationError || error instanceof ProjectError) return res.status(400).json({ err: error.message });
        throw error;
    }
}
