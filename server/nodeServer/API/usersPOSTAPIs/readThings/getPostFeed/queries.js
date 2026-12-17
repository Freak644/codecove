import { database } from "../../../../Controllers/myConnectionFile.js";

export async function readPosts(userId, cursor, pageSize) {
    const [rows] = await database.query(`
        SELECT p.post_id, p.post_sr, p.user_id, u.private_ac,
               (SELECT CAST(fr.request_id AS CHAR) FROM follow_requests fr
                WHERE fr.requester_id = ? AND fr.owner_id = p.user_id) AS requestId, p.images_url, p.caption, p.visibility,
               p.totalViews, p.totalComment, p.totalSave, p.post_moment,
               GREATEST(0, COALESCE(p.totalLike, 0) + COALESCE(r.like_delta, 0)) AS totalLike,
               GREATEST(0, COALESCE(p.totalDislike, 0) + COALESCE(r.dislike_delta, 0)) AS totalDislike,
               p.canComment, p.likeCount, p.canSave, p.moderationLevel,
               u.username, u.avatar, u.name AS ownerName,
               EXISTS (SELECT 1 FROM post_views v WHERE v.post_id = p.post_id AND v.user_id = ?) AS hasWatched,
               (f.follower_id IS NOT NULL) AS isFollowing,
               (li.user_id IS NOT NULL) AS isLiked,
               (sp.user_id IS NOT NULL) AS isSaved,
               (pr.user_id IS NOT NULL) AS isReported,
               (di.user_id IS NOT NULL) AS isDisliked
        FROM posts AS p
        JOIN users AS u ON u.user_id = p.user_id
        LEFT JOIN post_reaction_pending r ON r.target_id = p.post_id AND r.user_id = ?
        LEFT JOIN follows AS f ON f.following_id = u.user_id AND f.follower_id = ?
        LEFT JOIN likes AS li ON li.post_id = p.post_id AND li.user_id = ?
        LEFT JOIN dislikes AS di ON di.post_id = p.post_id AND di.user_id = ?
        LEFT JOIN savePost AS sp ON sp.post_id = p.post_id AND sp.user_id = ?
        LEFT JOIN postReports AS pr ON pr.post_id = p.post_id AND pr.user_id = ?
        WHERE p.visibility = 'public' AND (? IS NULL OR p.post_sr < ?)
        ORDER BY p.post_sr DESC
        LIMIT ?
    `, [userId, userId, userId, userId, userId, userId, userId, userId, cursor, cursor, pageSize]);
    return rows;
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
