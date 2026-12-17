import { createHash } from "node:crypto";
import { nanoid } from "nanoid";
import { database } from "../../Controllers/myConnectionFile.js";
import { sanitize } from "../../utils/sanitize.js";
import { prepareImage } from "./fileChecker.js";
import { removeImages, uploadImage } from "./imageService.js";
import { findPublishedPost, PostCommitError, savePost } from "./postService.js";
import { validatePost, ValidationError } from "./postValidator.js";
import { clearTemp } from "./tempFiles.js";

export async function CreatePost(req, res) {
  const files = req.files ?? [];
  const tempPaths = files.flatMap(({ path }) => [path, `${path}.webp`]);
  const publicIds = [];
  let committed = false;
  let post_id;
  const requestKey = req.get("Idempotency-Key");

  try {
    if (req.body?.postType === "project") throw new ValidationError("Use Create Project to publish project files or a GitHub repository.");
    const { user_id } = req.authData;
    const { tagIds, ...post } = validatePost(req.body ?? {}, files.length);
    post.caption = sanitize(post.caption).trim();
    if (!post.caption || Buffer.byteLength(post.caption) > 65_535) {
      throw new ValidationError("Enter post text within the storage limit");
    }

    if (requestKey !== undefined && !/^[a-zA-Z0-9_-]{16,80}$/.test(requestKey)) {
      throw new ValidationError("Invalid idempotency key");
    }
    post_id = requestKey
      ? createHash("sha256").update(JSON.stringify([user_id, requestKey])).digest("base64url").slice(0, 21)
      : nanoid();

    if (requestKey) {
      const existing = await findPublishedPost(database, post_id, user_id);
      if (res.destroyed || res.headersSent) return;
      if (existing) return res.status(200).json({ pass: "Post published", postData: existing });
    }

    const preparedPaths = [];
    for (const file of files) {
      if (res.destroyed || res.headersSent) return;
      preparedPaths.push(await prepareImage(file.path));
    }

    const uploadAttempt = files.length ? nanoid() : null;
    const cloudLiks = [];
    for (const path of preparedPaths) {
      if (res.destroyed || res.headersSent) return;
      const publicId = `posts/${post_id}/${uploadAttempt}/${cloudLiks.length}`;
      publicIds.push(publicId);
      cloudLiks.push(await uploadImage(path, publicId));
    }

    if (res.destroyed || res.headersSent) return;
    const postData = { ...post, post_id, user_id, cloudLiks };
    try {
      await savePost(database, { ...postData, tagIds });
    } catch (error) {
      if (requestKey && error.code === "ER_DUP_ENTRY") {
        const existing = await findPublishedPost(database, post_id, user_id);
        if (res.destroyed || res.headersSent) return;
        if (existing) return res.status(200).json({ pass: "Post published", postData: existing });
      }
      throw error;
    }
    committed = true;
    if (!res.destroyed && !res.headersSent) {
      return res.status(201).json({ pass: "Post published", postData });
    }
  } catch (error) {
    // A lost COMMIT acknowledgement may still mean the post was published.
    console.log(error.message);
    if (error instanceof PostCommitError) committed = true;
    if (!(error instanceof ValidationError)) {
      console.error("post_create_failed", { requestId: req.requestId, post_id, code: error.code, name: error.name });
    }
    if (!res.destroyed && !res.headersSent) {
      if (error instanceof ValidationError) return res.status(400).json({ err: error.message });
      if (error instanceof PostCommitError) {
        return res.status(503).json({ err: "Publishing could not be confirmed. Check your feed or retry with the same request key." });
      }
      return res.status(500).json({ err: "Unable to publish post" });
    }
  } finally {
    await clearTemp(tempPaths);
    if (!committed) await removeImages(publicIds, req.requestId);
  }
}
