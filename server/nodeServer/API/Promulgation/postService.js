import { database } from "../../Controllers/myConnectionFile.js";

// the post row are removed again so no partial post is left behind.
export const savePost = async ({
  post_id, user_id, cloudLiks, caption, moderationLevel,
  visibility, normalized, post_moment, tags
}) => {
  await database.query(
    `INSERT INTO posts
    (post_id, user_id, images_url, caption, moderationLevel, visibility, canComment, likeCount, canSave, post_moment)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      post_id,
      user_id,
      JSON.stringify(cloudLiks),
      caption,
      parseInt(moderationLevel),
      visibility,
      normalized.canComment,
      normalized.likeCount,
      normalized.canSave,
      post_moment
    ]
  );

  try {
    for (const tag of tags) {
      await database.query(
        `INSERT INTO post_tags (post_id, tag_id) VALUES (?, ?)`,
        [post_id, tag.tag_id]
      );
    }
  } catch (err) {
    try {
      await database.query(`DELETE FROM post_tags WHERE post_id = ?`, [post_id]);
      await database.query(`DELETE FROM posts WHERE post_id = ?`, [post_id]);
    } catch (rollbackErr) {
      console.log("post rollback failed:", post_id, rollbackErr);
    }
    throw err;
  }
};
