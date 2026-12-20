import { publicExplorePost } from "../../postAccess.js";
import { postImages } from "../../../Promulgation/mediaUrls.js";
import { database } from "../../../../Controllers/myConnectionFile.js";

// Both endpoints return the same snapshot of the viewer's actions and pending votes.
// A correlated aggregate keeps the payload at one row per post, even for long articles.
const postFields = `
    p.post_id, CAST(p.post_sr AS CHAR) AS post_sr, p.user_id, p.images_url, p.caption,
    p.totalViews, p.totalComment, p.totalSave, p.post_moment,
    p.canComment, p.likeCount, p.canSave, p.moderationLevel,
    u.username, u.avatar, u.name AS ownerName,
    CASE WHEN p.likeCount THEN GREATEST(0, COALESCE(p.totalLike, 0) + COALESCE(r.like_delta, 0)) END AS totalLike,
    CASE WHEN p.likeCount THEN GREATEST(0, COALESCE(p.totalDislike, 0) + COALESCE(r.dislike_delta, 0)) END AS totalDislike,
    EXISTS (SELECT 1 FROM post_views WHERE user_id=? AND post_id=p.post_id) AS hasWatched,
    EXISTS (SELECT 1 FROM follows WHERE follower_id=? AND following_id=p.user_id) AS isFollowing,
    EXISTS (SELECT 1 FROM likes WHERE user_id=? AND post_id=p.post_id) AS isLiked,
    EXISTS (SELECT 1 FROM savePost WHERE user_id=? AND post_id=p.post_id) AS isSaved,
    EXISTS (SELECT 1 FROM postReports WHERE user_id=? AND post_id=p.post_id) AS isReported,
    EXISTS (SELECT 1 FROM dislikes WHERE user_id=? AND post_id=p.post_id) AS isDisliked,
    (SELECT JSON_ARRAYAGG(JSON_OBJECT('tag_id', t.tag_id, 'tag_name', t.tag_name))
     FROM post_tags pt JOIN tags t ON t.tag_id=pt.tag_id WHERE pt.post_id=p.post_id) AS tags`;

const authorAndVotes = `
    JOIN users u ON u.user_id=p.user_id
    LEFT JOIN post_reaction_pending r ON r.target_id=p.post_id AND r.user_id=?`;

function formatPost(row) {
    row.images_url = postImages(row.post_id, row.images_url);
    row.tags = (typeof row.tags === "string" ? JSON.parse(row.tags) : row.tags) ?? [];
    row.isLiked = Boolean(row.isLiked);
    // Preserve the original numeric API for safe serials without rounding larger cursors.
    if (row.post_sr !== null && Number.isSafeInteger(Number(row.post_sr))) row.post_sr = Number(row.post_sr);
    return row;
}

// Select eligible IDs in index order before looking up any viewer-specific state.
// The inner LIMIT prevents MySQL from merging the page into the outer joins.
export async function readPosts(userId, cursor, pageSize) {
    const [rows] = await database.query(`
        SELECT /*+ MAX_EXECUTION_TIME(2000) JOIN_FIXED_ORDER() */ ${postFields}
        FROM (
            SELECT /*+ JOIN_FIXED_ORDER() */ p.post_id, p.post_sr
            FROM posts p FORCE INDEX (post_sr)
            JOIN users u ON u.user_id=p.user_id
            WHERE ${publicExplorePost} ${cursor === null ? "" : "AND p.post_sr < CAST(? AS SIGNED)"}
            ORDER BY p.post_sr DESC LIMIT ?
        ) page
        JOIN posts p ON p.post_id=page.post_id
        ${authorAndVotes}
        ORDER BY page.post_sr DESC`,
        [userId, userId, userId, userId, userId, userId, ...(cursor === null ? [] : [cursor]), pageSize, userId]);
    return rows.map(formatPost);
}

export async function readPost(userId, postId) {
    const [[row]] = await database.query(`
        SELECT /*+ MAX_EXECUTION_TIME(2000) */ ${postFields}
        FROM posts p ${authorAndVotes}
        WHERE p.post_id=? AND ${publicExplorePost}`,
        [userId, userId, userId, userId, userId, userId, userId, postId]);
    if (!row) return null;
    const post = formatPost(row);
    for (const tag of post.tags) tag.post_id = post.post_id;
    return post;
}

export async function addTags(posts) {
    const postIds = posts.map(post => post.post_id);
    const [tags] = await database.query(`
        SELECT pt.post_id, t.tag_id, t.tag_name
        FROM post_tags AS pt JOIN tags AS t ON t.tag_id = pt.tag_id
        WHERE pt.post_id IN (?)
    `, [postIds]);

    const tagsByPost = new Map(postIds.map(id => [id, []]));
    for (const { post_id, tag_id, tag_name } of tags) {
        tagsByPost.get(post_id).push({ tag_id, tag_name });
    }
    for (const post of posts) post.tags = tagsByPost.get(post.post_id);
}
