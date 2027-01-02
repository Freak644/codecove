import { visiblePublicPost } from "../postAccess.js";
import { postImageUrl } from "../../Promulgation/mediaUrls.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { addTags } from "./getPostFeed/queries.js";

class InvalidFilter extends Error {}

function field(query, name, fallback, max) {
    const value = query[name] ?? fallback;
    if (typeof value !== "string" || value.length > max) throw new InvalidFilter("Invalid " + name);
    return value.trim();
}

function choice(query, key, choices) {
    const value = field(query, key, choices[0], 12);
    if (!choices.includes(value)) throw new InvalidFilter("Invalid " + key);
    return value;
}

export async function explore(req, res) {
    res.set("Cache-Control", "private, no-store");
    try {
        const type = choice(req.query, "type", ["all", "project", "moment", "article"]);
        const sort = choice(req.query, "sort", ["trending", "latest"]);
        const range = choice(req.query, "range", ["all", "week", "day", "month"]);
        const query = field(req.query, "q", "", 100);
        const tag = field(req.query, "tag", "", 50);
        const cursor = field(req.query, "cursor", "", 42);
        const where = [visiblePublicPost()];
        const values = [];
        if (type === "moment") where.push("p.post_moment NOT IN ('project','article')");
        if (type === "project" || type === "article") {
            where.push("p.post_moment = ?");
            values.push(type);
        }
        if (range !== "all") {
            where.push("p.created_at >= CURRENT_TIMESTAMP - INTERVAL ? DAY");
            values.push({ day: 1, week: 7, month: 30 }[range]);
        }
        if (query) {
            const words = query.match(/[\p{L}\p{N}_]+/gu) || [];
            if (!words.length) return res.json({ posts: [], nextCursor: null });
            where.push("MATCH(p.caption) AGAINST (? IN BOOLEAN MODE)");
            values.push(words.map(word => "+" + word + "*").join(" "));
        }
        if (tag) {
            where.push(`EXISTS (SELECT 1 FROM tags t JOIN post_tags pt ON pt.tag_id = t.tag_id
                WHERE t.tag_name = ? AND pt.post_id = p.post_id)`);
            values.push(tag);
        }
        const trending = sort === "trending";
        if (cursor) {
            const parts = cursor.split(".");
            if (parts.length !== (trending ? 2 : 1) || !parts.every(part => /^\d{1,19}$/.test(part)))
                throw new InvalidFilter("Invalid cursor");
            if (trending) {
                where.push("(p.explore_score < CAST(? AS SIGNED) OR (p.explore_score = CAST(? AS SIGNED) AND p.post_sr < CAST(? AS SIGNED)))");
                values.push(parts[0], parts[0], parts[1]);
            } else {
                where.push("p.post_sr < CAST(? AS SIGNED)");
                values.push(parts[0]);
            }
        }
        const viewer = req.authData.user_id;
        const [rows] = await database.query(`SELECT p.post_id, CAST(p.post_sr AS CHAR) AS serial,
            CAST(p.explore_score AS CHAR) AS ranking, p.created_at, p.post_moment,
            LEFT(p.caption, 350) AS excerpt, JSON_UNQUOTE(JSON_EXTRACT(p.images_url,'$[0]')) AS cover,
            p.totalViews, GREATEST(0, COALESCE(p.totalLike, 0) + COALESCE(r.like_delta, 0)) AS totalLike, p.totalComment, p.likeCount, p.canSave,
            u.user_id, u.username, u.name AS ownerName, u.avatar,
            EXISTS (SELECT 1 FROM postReports pr WHERE pr.post_id = p.post_id AND pr.user_id = ?) AS isReported,
            EXISTS (SELECT 1 FROM roles r WHERE r.user_id = u.user_id AND r.role_name = 'verified') AS verified,
            EXISTS (SELECT 1 FROM likes l WHERE l.post_id = p.post_id AND l.user_id = ?) AS isLiked,
            EXISTS (SELECT 1 FROM savePost s WHERE s.post_id = p.post_id AND s.user_id = ?) AS isSaved
            FROM posts p JOIN users u ON u.user_id = p.user_id
            LEFT JOIN post_reaction_pending r ON r.target_id = p.post_id AND r.user_id = ?
            WHERE ${where.join(" AND ")}
            ORDER BY ${trending ? "p.explore_score DESC," : ""} p.post_sr DESC LIMIT 25`,
            [viewer, viewer, viewer, viewer, ...values]);
        const posts = rows.slice(0, 24);
        const last = posts.at(-1);
        const nextCursor = rows.length > posts.length
            ? (trending ? last.ranking + "." + last.serial : last.serial) : null;
        if (posts.length) await addTags(posts);
        for (const post of posts) {
            post.cover = postImageUrl(post.post_id, post.cover);
            post.isLiked = Boolean(post.isLiked);
            delete post.serial;
            delete post.ranking;
            if (!post.likeCount) post.totalLike = null;
        }
        return res.json({ posts, nextCursor });
    } catch (error) {
        if (error instanceof InvalidFilter) return res.status(400).json({ err: error.message });
        console.error("Explore feed", error.message);
        return res.status(500).json({ err: "Could not load Explore posts" });
    }
}

// Every viewer sees the same public totals. Coalesce concurrent reads per server.
let trends;
let expires = 0;
export async function exploreTrends(req, res) {
    res.set("Cache-Control", "private, no-store");
    try {
        if (!trends || Date.now() >= expires) {
            expires = Infinity;
            trends = database.query(`SELECT t.tag_name, COUNT(*) AS posts
                FROM posts p JOIN users u ON u.user_id = p.user_id
                JOIN post_tags pt ON p.post_id = pt.post_id JOIN tags t ON t.tag_id = pt.tag_id
                WHERE ${visiblePublicPost()} AND p.created_at >= CURRENT_TIMESTAMP - INTERVAL 7 DAY
                GROUP BY t.tag_id ORDER BY posts DESC, t.tag_name LIMIT 8`)
                .then(([rows]) => {
                    expires = Date.now() + 60000;
                    return rows;
                }).catch(error => {
                    trends = null;
                    throw error;
                });
        }
        return res.json({ tags: await trends });
    } catch (error) {
        console.error("Explore trends", error.message);
        return res.status(500).json({ err: "Could not load trending tags" });
    }
}
