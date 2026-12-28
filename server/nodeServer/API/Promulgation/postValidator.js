import { mentions, mentionLimit, mentionError } from "../../../shared/mentions.js";
import { sanitize } from "../../utils/sanitize.js";

const MOMENT_CATEGORIES = new Set(["memes", "miniblog", "wip", "til", "bugs", "Bugs", "bug"]);
const CAPTION_LIMITS = new Map([["moment", 500], ["project", 5000], ["article", 15000]]);
const MAX_TAGS = 10;
const MAX_TAG_ID = 18446744073709551615n;

export class ValidationError extends Error {}

function booleanField(value, name) {
  if (value === true || value === "true") return 1;
  if (value === false || value === "false") return 0;
  throw new ValidationError(`Invalid ${name}`);
}

function parseTagIds(raw = []) {
  let tags;
  try {
    tags = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    throw new ValidationError("Invalid tags");
  }

  if (!Array.isArray(tags) || tags.length > MAX_TAGS) {
    throw new ValidationError(`Use at most ${MAX_TAGS} tags`);
  }

  const ids = new Set();
  for (const tag of tags) {
    const id = tag?.tag_id;
    const value = typeof id === "number" && Number.isSafeInteger(id) ? String(id) : id;
    if (typeof value !== "string" || !/^[1-9][0-9]{0,19}$/.test(value) || BigInt(value) > MAX_TAG_ID) {
      throw new ValidationError("Invalid tag ID");
    }
    ids.add(value);
  }
  return [...ids];
}

export function validateCaption(caption, postType) {
  const captionLimit = CAPTION_LIMITS.get(postType);
  if (!captionLimit) throw new ValidationError("Invalid post type");
  if (typeof caption !== "string" || !caption.trim() || caption.length > captionLimit) {
    throw new ValidationError(`Enter post text up to ${captionLimit} characters`);
  }
  const cleaned = sanitize(caption.trim()).trim();
  if (!cleaned || Buffer.byteLength(cleaned) > 65_535) {
    throw new ValidationError("Enter post text within the storage limit");
  }
  if (mentions(cleaned).length > mentionLimit) throw new ValidationError(mentionError);
  return cleaned;
}

export function validatePost(body, fileCount) {
  const fields = ["postType", "caption", "post_moment", "tags", "canComment", "canSave", "likeCount", "moderationLevel"];
  if (Object.keys(body).some(key => !fields.includes(key))) throw new ValidationError("Unexpected post field");
  const {
    postType = "moment", caption, post_moment, tags, canComment, canSave,
    likeCount = true, moderationLevel = 0,
  } = body;

  const cleaned = validateCaption(caption, postType);
  if (fileCount > 5 || (postType === "moment" && fileCount === 0)) {
    throw new ValidationError(postType === "moment" ? "Attach 1 to 5 images" : "Attach at most 5 images");
  }
  if (postType === "moment" && !MOMENT_CATEGORIES.has(post_moment)) {
    throw new ValidationError("Invalid Moment category");
  }
  if (![0, 1, 2, 3, 4, "0", "1", "2", "3", "4"].includes(moderationLevel)) {
    throw new ValidationError("Invalid moderation level");
  }

  return {
    postType,
    caption: cleaned,
    post_moment: postType === "moment" ? post_moment : postType,
    moderationLevel: Number(moderationLevel),
    canComment: booleanField(canComment, "canComment"),
    canSave: booleanField(canSave, "canSave"),
    likeCount: booleanField(likeCount, "likeCount"),
    tagIds: parseTagIds(tags),
  };
}
