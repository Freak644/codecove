import { nanoid } from 'nanoid';
import { completeRequest } from '../../Controllers/src/middleware/progressTracker.js';
import { checkFiles, uploadImages } from './services/imageService.js';
import { savePost } from './services/postService.js';
import { getUsername } from './services/userService.js';
import { validatePostFields, parseTags, toBool, ValidationError } from './validators/postValidator.js';
import { sanitize } from './utils/sanitize.js';
import { clearTemp } from './utils/tempFiles.js';
import './config/cloudinary.js';

export const CreatePost = async (rkv, rspo) => {
  const crntIP = rkv.userIp;
  const crntAPI = rkv.originalUrl.split("?")[0];
  const fileArray = rkv.files || [];
  const tempPaths = fileArray.map((file) => file.path);

  try {
    const { user_id } = rkv.authData;
    let { caption, canComment, canSave, tags, post_moment, moderationLevel, likeCount: showLikesCount, visibility } = rkv.body || {};

    if (fileArray.length === 0) return rspo.status(400).send({ err: "No file Found" });

    validatePostFields({ canComment, canSave, post_moment });
    tags = parseTags(tags);

    const normalized = {
      canComment: toBool(canComment),
      canSave: toBool(canSave),
      likeCount: toBool(showLikesCount),
    };

    caption = sanitize(caption ?? "");

    const fileError = await checkFiles(fileArray);
    if (fileError) {
      await clearTemp(tempPaths);
      return rspo.status(400).send(fileError);
    }

    const username = await getUsername(user_id);
    if (!username) {
      await clearTemp(tempPaths);
      return rspo.status(404).send({ err: "User not found" });
    }

    const uploaded = await uploadImages(fileArray, username);
    const cloudLiks = uploaded.map((img) => img.url);
    const post_id = nanoid();

    await savePost({
      post_id, user_id, cloudLiks, caption, moderationLevel,
      visibility, normalized, post_moment, tags
    });

    rspo.status(201).send({
      pass: "Your Post is POst",
      postData: {
        post_id, user_id, cloudLiks, caption, moderationLevel, visibility,
        canComment: normalized.canComment,
        likeCount: normalized.likeCount,
        canSave: normalized.canSave,
        post_moment
      }
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      await clearTemp(tempPaths);
      return rspo.status(400).send({ err: error.message });
    }
    console.log(error);
    await clearTemp(tempPaths);
    return rspo.status(500).send({ err: "server side error" });
  } finally {
    completeRequest(crntIP, crntAPI);
  }
};
