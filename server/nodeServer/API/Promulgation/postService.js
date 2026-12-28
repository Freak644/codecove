import { syncMentions } from "../Notification/events.js";
import { contribute } from "../getUsers/userInfo/contributions.js";
import { trackProgress } from "../Achievement/progress.js";
import { ValidationError } from "./postValidator.js";
import { postImages } from "./mediaUrls.js";

export class PostCommitError extends Error {}

export async function savePost(database, {
  post_id, user_id, cloudLiks, caption, moderationLevel,
  canComment, likeCount, canSave, post_moment, tagIds,
}) {
  const connection = await database.getConnection();
  let commitStarted = false;
  let reusable = true;

  try {
    await connection.beginTransaction();
    await connection.execute(
      `INSERT INTO posts
        (post_id, user_id, images_url, caption, moderationLevel, canComment, likeCount, canSave, post_moment)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [post_id, user_id, JSON.stringify(cloudLiks), caption, moderationLevel,
        canComment, likeCount, canSave, post_moment],
    );

    await syncMentions(connection, user_id, post_id, caption);
    await contribute(connection, user_id, post_moment === "article" ? "article" : post_moment === "project" ? "project" : "moment", post_id);
    if (tagIds.length) {
      const placeholders = tagIds.map(() => "(?, ?)").join(", ");
      try {
        await connection.execute(
          `INSERT INTO post_tags (post_id, tag_id) VALUES ${placeholders}`,
          tagIds.flatMap((tagId) => [post_id, tagId]),
        );
      } catch (error) {
        if (error.code === "ER_NO_REFERENCED_ROW_2") throw new ValidationError("One or more tags no longer exist");
        throw error;
      }
    }
    if (post_moment === "til") await trackProgress(connection, user_id, { lessons: 1 });
    commitStarted = true;
    await connection.commit();
  } catch (error) {
    if (commitStarted) {
      reusable = false;
      connection.destroy();
      throw new PostCommitError("Post commit outcome is unknown", { cause: error });
    }
    try {
      await connection.rollback();
    } catch {
      reusable = false;
      connection.destroy();
    }
    throw error;
  } finally {
    if (reusable) connection.release();
  }
}

export async function findPublishedPost(database, post_id, user_id) {
  const [[row]] = await database.execute(
    `SELECT post_id, user_id, images_url, caption, moderationLevel,
            canComment, likeCount, canSave, post_moment
     FROM posts WHERE post_id = ? AND user_id = ?`,
    [post_id, user_id],
  );
  if (!row) return null;
  const { images_url, ...post } = row;
  return {
    ...post,
    cloudLiks: postImages(post_id, images_url),
    canSave: Number(post.canSave),
    postType: ["project", "article"].includes(post.post_moment) ? post.post_moment : "moment",
  };
}
