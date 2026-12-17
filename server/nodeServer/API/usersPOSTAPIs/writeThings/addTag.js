import { database } from "../../../Controllers/myConnectionFile.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";



const MAX_TAGS        = 5;
const MAX_TAG_LENGTH  = 50;
const MIN_TAG_LENGTH  = 1;
  // reject absurd arrays before iterating

class ValidationError extends Error {}

function normalizeTags(input) {
    if (!Array.isArray(input)) {
        throw new ValidationError("Tags must be an array");
    }



    if (input.length === 0) {
        throw new ValidationError("At least one tag is required");
    }

    if (input.length > MAX_TAGS) {
        throw new ValidationError(`Maximum ${MAX_TAGS} tags allowed`);
    }

    const cleaned = new Set();

    for (const item of input) {
        const tag = typeof item === "string"
            ? item
            : item?.tag_name;

        if (typeof tag !== "string") {
            throw new ValidationError("Every tag must be a string");
        }

        if (/[\u0000-\u001F\u007F]/.test(tag)) {
            throw new ValidationError("Tags contain invalid characters");
        }

        const normalized = tag
            .normalize("NFKC")
            .trim()
            .replace(/^#+/, "")
            .trim()
            .toLowerCase();

        if (!normalized) {
            throw new ValidationError("Tags cannot be empty");
        }

        if (
            normalized.length < MIN_TAG_LENGTH ||
            normalized.length > MAX_TAG_LENGTH
        ) {
            throw new ValidationError(
                `Tag length must be between ${MIN_TAG_LENGTH} and ${MAX_TAG_LENGTH} characters`
            );
        }

        cleaned.add(normalized);
    }

    return [...cleaned];
}

// in catch:


export const AddTag = async (rkv, rspo) => {
  const crntIp   = rkv.userIp;
  const crntAPI  = rkv.originalUrl.split("?")[0];

  try {
    // Guard: body must exist and be an object
    if (!rkv.body || typeof rkv.body !== "object") {
        throw new ValidationError("Request body must be a JSON object");
    }
    let { tagArray } = rkv.body;
  
    if (!Array.isArray(tagArray) || tagArray.length > MAX_TAGS) throw new ValidationError("Use up to five tags.");
  
    const tags = normalizeTags(tagArray);
    const placeholders = tags.map(() => "(?)").join(", ");
    await database.query(
      `INSERT INTO tags (tag_name) VALUES ${placeholders}
       ON DUPLICATE KEY UPDATE tag_name = tag_name;`,
      tags
    );

    const [rows] = await database.query("SELECT tag_id, tag_name FROM tags WHERE tag_name IN (?)", [tags]);
    return rspo.json({ pass: "added", tags_withId: rows });
  } catch (error) {
    if (error instanceof ValidationError) return rspo.status(400).json({ err: error.message });
    return rspo.status(500).json({ err: "Server side error" });
  } finally {
    completeRequest(crntIp, crntAPI);
  }
};
