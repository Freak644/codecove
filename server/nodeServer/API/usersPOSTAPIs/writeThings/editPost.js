import { postLevel, maxLevel, policyMessage } from "../../../Controllers/src/services/audience.js";
import { syncMentions } from "../../Notification/events.js";
import { mentions, mentionLimit, mentionError } from "../../../../shared/mentions.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { validateCaption, ValidationError } from "../../Promulgation/postValidator.js";
import { ProjectError, textField } from "../../projects/files.js";
import { legacyArticle, parseArticle } from "../../Promulgation/article.js";

async function editArticle(connection, post, input) {
    const {post_id, revision, caption, title, summary} = input;
    if (title !== undefined || summary !== undefined) throw new ValidationError("Use the article document.");
    const [[doc]] = await connection.execute(
        "SELECT is_legacy, has_cover, revision FROM article_documents WHERE post_id=? FOR UPDATE", [post_id]
    );
    if (!doc) throw new Error("Missing article metadata");
    let article, nextCaption;
    let previous = post.caption;
    if (doc.is_legacy) {
        if (input.article || revision !== undefined) throw new ValidationError("Edit this article as text.");
        nextCaption = validateCaption(caption, "article");
        article = legacyArticle(nextCaption, !!doc.has_cover);
        const [[saved]] = await connection.execute("SELECT content FROM article_content WHERE post_id=?", [post_id]);
        const blocks = typeof saved.content === "string" ? JSON.parse(saved.content) : saved.content;
        previous = blocks[0].runs[0][1];
    } else {
        if (!input.article || caption !== undefined || !revision) {
            throw new ValidationError("Provide the article document and its revision.");
        }
        if (revision !== doc.revision) return {conflict:true};
        const images = typeof post.images_url === "string" ? JSON.parse(post.images_url) : post.images_url;
        article = parseArticle(JSON.stringify(input.article), images.length, ValidationError);
        if (article.cover !== !!doc.has_cover) throw new ValidationError("Keep the existing cover and image slots.");
        nextCaption = validateCaption(article.title + "\n" + article.description, "article");
    }
    const level = postLevel(nextCaption, article);
    if (level > maxLevel()) throw new ValidationError(policyMessage);
    const [metadata] = await connection.execute(
        `UPDATE article_documents SET title=?, description=?, minutes=?, revision=revision+1, updated_at=CURRENT_TIMESTAMP(3)
         WHERE post_id=? AND revision=?`,
        [article.title, article.description, article.minutes, post_id, doc.revision]
    );
    if (metadata.affectedRows !== 1) throw new Error("Missing article metadata");
    const [body] = await connection.execute("UPDATE article_content SET content=? WHERE post_id=?",
        [JSON.stringify(article.blocks), post_id]);
    if (body.affectedRows !== 1) throw new Error("Missing article content");
    await syncMentions(connection, input.owner, post_id, nextCaption, previous || "");
    await connection.execute("UPDATE posts SET safety_level=?, caption=? WHERE post_id=? AND user_id=?",
        [level, article.legacy ? article.title : nextCaption, post_id, input.owner]);
    return {caption:nextCaption, revision:doc.revision+1};
}

export async function editPost(req, res) {
    const { post_id, caption, title, summary } = req.body;
    const owner = req.authData.user_id;
    try {
        const changes = await withTransaction(database, async connection => {
            const [[post]] = await connection.execute(
                "SELECT post_moment, caption, images_url FROM posts WHERE post_id = ? AND user_id = ? AND status<>'hidden' FOR UPDATE",
                [post_id, owner]
            );
            if (!post) return null;
            if (post.post_moment === "article") return editArticle(connection, post, {...req.body, owner});
            if (req.body.article || req.body.revision !== undefined) throw new ValidationError("Not an article.");

            const edit = {};
            let readme;
            if (post.post_moment === "project") {
                if (caption !== undefined) throw new ValidationError("Edit the project title and description.");
                const [[project]] = await connection.execute("SELECT readme FROM projects WHERE post_id=?", [post_id]);
                readme = project?.readme;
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
                edit.caption = validateCaption(caption, "moment");
            }
            const level = postLevel(edit.caption, null, readme);
            if (level > maxLevel()) throw new ValidationError(policyMessage);
            if (mentions(edit.caption).length > mentionLimit) throw new ValidationError(mentionError);
            await syncMentions(connection, owner, post_id, edit.caption, post.caption || "");
            await connection.execute("UPDATE posts SET safety_level=?, caption=? WHERE post_id=? AND user_id=?", [level, edit.caption, post_id, owner]);
            return edit;
        });
        if (!changes) return res.status(404).json({ err: "Post unavailable." });
        if (changes.conflict) return res.status(409).json({ err: "The article changed. Reload it before editing." });
        res.json(changes);
    } catch (error) {
        if (error instanceof ValidationError || error instanceof ProjectError) return res.status(400).json({ err: error.message });
        throw error;
    }
}
