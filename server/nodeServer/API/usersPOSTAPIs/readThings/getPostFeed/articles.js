import { activityAllowed } from "../../../../Controllers/src/services/interactions.js";
import { maxLevel } from "../../../../Controllers/src/services/audience.js";
import { database } from "../../../../Controllers/myConnectionFile.js";
import { visiblePublicPost } from "../../postAccess.js";
import { postImageUrl } from "../../../Promulgation/mediaUrls.js";
import { authorAndVotes, formatPost } from "./queries.js";

const available = () => visiblePublicPost() + " AND p.post_moment='article'";
const followed = "EXISTS (SELECT 1 FROM follows f WHERE f.follower_id=? AND f.following_id=p.user_id)";
const pageSize = 15;

async function page(viewer, tab, tag, cursor, limit) {
    const where = [available()];
    const personalize = tab === "personal" && maxLevel() === 1 && await activityAllowed(database,viewer);
    const preference = `EXISTS(SELECT 1 FROM post_tags topic
        JOIN user_tag_interactions i ON i.tag_id=topic.tag_id
        JOIN recommendation_preferences rp ON rp.user_id=i.user_id AND rp.enabled=1
        WHERE topic.post_id=p.post_id AND i.user_id=?
        AND i.likes_count+i.comment_count+i.save_count+i.profile_open_count > 0)`;
    const params = [];
    let rank = "0";
    if (tab === "following") {
        where.push(followed);
        params.push(viewer);
    } else if (tab === "saved") {
        where.push("EXISTS (SELECT 1 FROM savePost s WHERE s.user_id=? AND s.post_id=p.post_id)");
        params.push(viewer);
    } else if (tab === "top") {
        rank = "p.explore_score";
    }
    if (tag) {
        where.push("EXISTS (SELECT 1 FROM post_tags t WHERE t.post_id=p.post_id AND t.tag_id=?)");
        params.push(tag);
    }
    if (cursor) {
        const [score, serial] = cursor.split(".");
        if (tab === "top") {
            where.push("(p.explore_score < CAST(? AS SIGNED) OR (p.explore_score = CAST(? AS SIGNED) AND p.post_sr < CAST(? AS SIGNED)))");
            params.push(score, score, serial);
        } else {
            where.push("p.post_sr < CAST(? AS SIGNED)");
            params.push(serial);
        }
    }

    // Keep unfiltered scans in index order. Selective tag, saved and following
    // lookups may be cheaper starting from their own indexes.
    const ordered = !tag && tab !== "saved" && tab !== "following";
    const [rows] = await database.query(`
        SELECT /*+ MAX_EXECUTION_TIME(2500) */ p.post_id, CAST(p.post_sr AS CHAR) AS post_sr,
               p.user_id, p.created_at, CASE WHEN d.has_cover THEN JSON_EXTRACT(p.images_url,'$[0]') END AS cover,
               p.totalComment, p.canSave,
               u.username, u.avatar, u.name AS ownerName, candidates.priority,
               d.title, d.description, d.minutes,
               CASE WHEN p.likeCount THEN GREATEST(0, COALESCE(p.totalLike,0) + COALESCE(r.like_delta,0)) END AS totalLike,
               EXISTS (SELECT 1 FROM roles b WHERE b.user_id=u.user_id AND b.role_name='verified') AS verified,
               EXISTS (SELECT 1 FROM likes WHERE user_id=? AND post_id=p.post_id) AS isLiked,
               EXISTS (SELECT 1 FROM savePost WHERE user_id=? AND post_id=p.post_id) AS isSaved,
               ${personalize ? preference : "0"} AS preferred,
               (SELECT JSON_ARRAYAGG(JSON_OBJECT('tag_id', t.tag_id, 'tag_name', t.tag_name))
                FROM post_tags pt JOIN tags t ON t.tag_id=pt.tag_id WHERE pt.post_id=p.post_id) AS tags
        FROM (
            SELECT ${ordered ? "/*+ JOIN_FIXED_ORDER() NO_BNL(u) */" : ""} p.post_id, p.post_sr, ${rank} AS priority
            FROM posts p JOIN users u ON p.user_id=u.user_id
            WHERE ${where.join(" AND ")}
            ORDER BY ${tab === "top" ? "p.explore_score DESC," : ""} p.post_sr DESC LIMIT ?
        ) candidates
        JOIN posts p ON p.post_id=candidates.post_id
        ${authorAndVotes}
        JOIN article_documents d ON d.post_id=p.post_id
        ORDER BY candidates.priority DESC, candidates.post_sr DESC`,
        [viewer, viewer, ...(personalize ? [viewer] : []), ...params, limit + 1, viewer]);
    // Prioritize opted-in topics inside the current chronological page. Keep
    // the cursor chronological so changing preferences can't skip older stories.
    const selected = rows.slice(0, limit);
    if (personalize) selected.sort((a,b) => b.preferred - a.preferred);
    const items = selected.map(row => {
        const post = formatPost(row);
        return {
            post_id: post.post_id, user_id: post.user_id, username: post.username,
            avatar: post.avatar, ownerName: post.ownerName, verified: post.verified,
            created_at: post.created_at, title: post.title, description: post.description,
            minutes: post.minutes, cover: post.cover ? postImageUrl(post.post_id, post.cover) : null,
            tags: post.tags, totalLike: post.totalLike, totalComment: post.totalComment,
            isLiked: post.isLiked, isSaved: !!post.isSaved, canSave: !!Number(post.canSave),
        };
    });
    const last = rows[limit - 1];
    return {items, next: rows.length > limit ? last.priority + "." + last.post_sr : null};
}

async function sidebar(viewer) {
    const recent = `SELECT /*+ JOIN_FIXED_ORDER() NO_BNL(u) */ p.post_id, p.user_id FROM posts p JOIN users u ON u.user_id=p.user_id
                    WHERE ${available()} ORDER BY p.post_sr DESC LIMIT 250`;
    const [[topics], [writers], saved] = await Promise.all([
        database.query(`SELECT t.tag_id, t.tag_name FROM (${recent}) recent
            JOIN post_tags pt ON pt.post_id=recent.post_id JOIN tags t ON t.tag_id=pt.tag_id
            GROUP BY t.tag_id,t.tag_name ORDER BY COUNT(*) DESC,t.tag_name LIMIT 8`),
        database.query(`SELECT DISTINCT u.user_id,u.username,u.name,u.avatar,u.follower_count
            FROM (${recent}) recent JOIN users u ON u.user_id=recent.user_id
            WHERE u.user_id<>? AND NOT EXISTS (SELECT 1 FROM follows f
                WHERE f.follower_id=? AND f.following_id=u.user_id)
            ORDER BY u.follower_count DESC,u.user_id LIMIT 4`, [viewer,viewer]),
        page(viewer, "saved", "", "", 3),
    ]);
    return {topics, writers, saved:saved.items};
}

export async function articles(req, res) {
    const {tab = "personal", tag = "", cursor = ""} = req.query;
    if (Object.keys(req.query).some(key => !["tab","tag","cursor"].includes(key)) ||
        !["personal","following","latest","top","saved"].includes(tab) ||
        typeof tag !== "string" || (tag && !/^[1-9]\d{0,19}$/.test(tag)) ||
        typeof cursor !== "string" || (cursor && (!/^\d{1,19}\.[1-9]\d{0,18}$/.test(cursor) ||
            (tab !== "top" && !cursor.startsWith("0."))))) {
        return res.status(400).json({err:"Invalid article filter."});
    }
    const viewer = req.authData.user_id;
    const [result, side] = await Promise.all([
        page(viewer, tab, tag, cursor, pageSize),
        cursor ? undefined : sidebar(viewer),
    ]);
    res.set("Cache-Control", "private, no-store").json({...result, side});
}
