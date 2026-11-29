const ALLOWED_CATEGORIES = ["memes", "miniblog", "wip", "til"];
const BOOL_VALUES = ["true", "false"];

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
    this.status = 400;
  }
}

export const toBool = (v) => (v === "true" ? 1 : 0);

export const validatePostFields = ({ canComment, canSave, post_moment }) => {
  if (!BOOL_VALUES.includes(canComment) || !BOOL_VALUES.includes(canSave)) {
    throw new ValidationError("BoolendError");
  }
  if (!ALLOWED_CATEGORIES.includes(post_moment)) {
    throw new ValidationError("ValidationFaild");
  }
};

//? Accepts an array, or a JSON string of an array (multipart forms send strings).
//? Every item must be an object with a truthy tag_id. Returns the tags array.
export const parseTags = (raw) => {
  let tags = JSON.parse(raw ?? "[]")
  

  if (!Array.isArray(tags)) throw new ValidationError("Invalid tags");
  console.log('here');
  const allValid = tags.every((tag) => Boolean(tag.tag_id));
  if (!allValid) throw new ValidationError("Invalid tags");

  return tags;
};
