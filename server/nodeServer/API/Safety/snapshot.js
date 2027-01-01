import { createHash } from "node:crypto";

const clean = (value, size) =>
    String(value ?? "")
        .replace(/[\x00-\x1f\x7f]/g, " ")
        .trim()
        .slice(0, size);
const digest = (data) =>
    createHash("sha256").update(JSON.stringify(data)).digest("hex");

export async function snapshot(db, kind, target, viewer, lock = false) {
    const query = async (sql, args) =>
        (await db.execute(sql + (lock ? " FOR SHARE" : ""), args))[0][0];
    // Existing hidden targets cannot be used to manufacture fresh reports.
    if (
        viewer &&
        ["release", "profile"].includes(kind) &&
        (await query(
            "SELECT 1 FROM account_effects WHERE target=? AND scope=? AND effect='hide' AND active=1 LIMIT 1",
            [target, kind],
        ))
    )
        return;
    let row;
    if (["site", "security", "verification", "profile"].includes(kind)) {
        if (kind !== "profile" && viewer !== target) return;
        row = await query(
            "SELECT user_id owner,username title,bio text FROM users WHERE user_id=? AND acStatus=1",
            [target],
        );
    } else if (kind === "comment" || kind === "reply") {
        row = await query(
            `SELECT c.user_id owner,c.comment text,c.post_id title FROM comments c
            JOIN posts p ON p.post_id=c.post_id WHERE c.commentID=? AND c.isBlocked=0 AND p.status IN ('published','publiced')`,
            [target],
        );
        kind = "comment";
    } else if (
        ["article", "project", "moment", "post", "release"].includes(kind)
    ) {
        row = await query(
            `SELECT p.user_id owner,p.post_moment category,p.caption,p.images_url media,
            a.title,a.description,a.revision,ac.content,pr.files,pr.readme,r.asset
            FROM posts p LEFT JOIN article_documents a USING(post_id) LEFT JOIN article_content ac USING(post_id)
            LEFT JOIN projects pr USING(post_id) LEFT JOIN project_releases r USING(post_id)
            WHERE p.post_id=? AND p.status IN ('published','publiced')`,
            [target],
        );
        if (!row) return;
        if (kind === "release") {
            if (!row.asset) return;
            row = {
                owner: row.owner,
                title: "Project release",
                text: JSON.stringify(row.asset),
            };
        } else {
            kind = ["article", "project"].includes(row.category)
                ? row.category
                : "moment";
            row.text = row.content ? JSON.stringify(row.content) : row.caption;
        }
    }
    if (!row) return;
    if (
        viewer &&
        viewer !== row.owner &&
        (await query(
            "SELECT 1 FROM chat_blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?) LIMIT 1",
            [viewer, row.owner, row.owner, viewer],
        ))
    )
        return;
    return {
        owner: row.owner,
        kind,
        target,
        revision: digest(row),
        visible: true,
        title: clean(row.title || kind, 140),
        text: clean(row.text, 6000),
    };
}
