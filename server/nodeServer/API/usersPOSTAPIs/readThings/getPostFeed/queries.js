import { visiblePublicPost } from "../../postAccess.js";
import { postImages } from "../../../Promulgation/mediaUrls.js";
import { database } from "../../../../Controllers/myConnectionFile.js";

// Both endpoints return the same snapshot of the viewer's actions and pending votes.
// A correlated aggregate keeps the payload at one row per post, even for long articles.
const postFields = `
    p.post_id, CAST(p.post_sr AS CHAR) AS post_sr, p.user_id, p.images_url, p.caption,
    p.totalViews, p.totalComment, p.totalSave, p.post_moment,
    p.canComment, p.likeCount, p.canSave, p.moderationLevel,
    u.username, u.avatar, u.name AS ownerName,
    EXISTS (SELECT 1 FROM roles badge WHERE badge.user_id=u.user_id AND badge.role_name='verified') AS verified,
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

export const authorAndVotes = `
    JOIN users u ON u.user_id=p.user_id
    LEFT JOIN post_reaction_pending r ON r.target_id=p.post_id AND r.user_id=?`;

export function formatPost(row) {
    row.images_url = postImages(row.post_id, row.images_url);
    row.tags = (typeof row.tags === "string" ? JSON.parse(row.tags) : row.tags) ?? [];
    if (row.projectLanguages) {
        const languages = typeof row.projectLanguages === "string" ? JSON.parse(row.projectLanguages) : row.projectLanguages;
        row.projectLanguages = [...new Set(languages.filter(Boolean))].slice(0, 4);
    }
    row.isLiked = Boolean(row.isLiked);
    // Preserve the original numeric API for safe serials without rounding larger cursors.
    if (row.post_sr !== null && Number.isSafeInteger(Number(row.post_sr))) row.post_sr = Number(row.post_sr);
    return row;
}

// Select eligible IDs in index order before looking up any viewer-specific state.
// The inner LIMIT prevents MySQL from merging the page into the outer joins.
export async function readPosts(userId, cursor, pageSize) {
    const [rows] = await database.query(`
        SELECT /*+ MAX_EXECUTION_TIME(2000) JOIN_FIXED_ORDER() */ ${postFields},
            p.created_at AS published_at, pr.github_repo, SUBSTR(pr.readme, 1, 480) AS readmePreview,
            JSON_EXTRACT(pr.files, '$[0].language', '$[1].language', '$[2].language', '$[3].language',
                '$[4].language', '$[5].language', '$[6].language', '$[7].language') AS projectLanguages,
            CASE WHEN pr.post_id IS NOT NULL THEN
                (SELECT COUNT(*) FROM projects f WHERE f.forked_from=pr.post_id) END AS forkCount
        FROM (
            SELECT /*+ JOIN_FIXED_ORDER() */ p.post_id, p.post_sr
            FROM posts p FORCE INDEX (post_sr)
            JOIN users u ON u.user_id=p.user_id
            WHERE ${visiblePublicPost()} AND p.post_moment <> 'article'
                ${cursor === null ? "" : "AND p.post_sr < CAST(? AS SIGNED)"}
            ORDER BY p.post_sr DESC LIMIT ?
        ) page
        JOIN posts p ON p.post_id=page.post_id
        ${authorAndVotes}
        LEFT JOIN projects pr ON p.post_moment='project' AND pr.post_id=p.post_id AND pr.owner_id=p.user_id
        ORDER BY page.post_sr DESC`,
        [userId, userId, userId, userId, userId, userId, ...(cursor === null ? [] : [cursor]), pageSize, userId]);
    return rows.map(formatPost);
}

export async function readPost(userId, postId) {
    const [[row]] = await database.query(`
        SELECT /*+ MAX_EXECUTION_TIME(2000) */ ${postFields}, p.created_at,
            d.title, d.description, d.has_cover, d.minutes, d.is_legacy,
            d.revision, d.updated_at, c.content AS blocks
        FROM posts p ${authorAndVotes}
        LEFT JOIN article_documents d ON p.post_moment='article' AND d.post_id=p.post_id
        LEFT JOIN article_content c ON c.post_id=d.post_id
        WHERE p.post_id=? AND ${visiblePublicPost()}`,
        [userId, userId, userId, userId, userId, userId, userId, postId]);
    if (!row) return null;
    const {title, description, has_cover, minutes, is_legacy, revision, updated_at, created_at, blocks, ...fields} = row;
    const post = formatPost(fields);
    if (post.post_moment === "article") {
        if (blocks == null) throw new Error("Article storage is incomplete. Check the article migration.");
        const content = typeof blocks === "string" ? JSON.parse(blocks) : blocks;
        if (is_legacy) {
            post.caption = content[0].runs[0][1];
        } else {
            post.article = {title, description, has_cover, minutes, revision, updated_at, created_at, blocks:content};
        }
    }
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
