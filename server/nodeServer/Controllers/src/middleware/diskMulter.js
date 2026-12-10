import { randomUUID } from "node:crypto";
import multer from "multer";
import { TEMP_DIR } from "../../../API/Promulgation/tempFiles.js";

const upload = multer({
  storage: multer.diskStorage({
    destination: TEMP_DIR,
    filename: (_req, _file, callback) => callback(null, randomUUID()),
  }),
  limits: {
    fileSize: 3 * 1024 * 1024,
    files: 5,
    fields: 25,
    fieldSize: 64 * 1024,
    fieldNameSize: 64,
    fieldNestingDepth: 0,
    parts: 32,
  },
}).array("postFiles", 5);

const trustedOrigins = new Set(
  (process.env.FRONTEND_URLS || process.env.FRONTEND_URL || "").split(",").map((origin) => origin.trim()).filter(Boolean),
);

const MAX_ACTIVE_POSTS = 4;
let activePosts = 0;

export function withPostUpload(handler) {
  return async (req, res) => {
    const fetchSite = req.get("Sec-Fetch-Site");
    if ((fetchSite === "cross-site" || fetchSite === "same-site") && !trustedOrigins.has(req.get("Origin"))) {
      return res.status(403).json({ err: "Untrusted publishing origin" });
    }
    if (!req.is("multipart/form-data")) return res.status(415).json({ err: "Use multipart/form-data" });
    if (activePosts >= MAX_ACTIVE_POSTS) return res.status(503).set("Retry-After", "5").json({ err: "Publishing is busy. Try again shortly." });

    activePosts++;
    try {
      await new Promise((resolve, reject) => {
        upload(req, res, (error) => error ? reject(error) : resolve());
      });
      await handler(req, res);
    } catch (error) {
      if (res.destroyed || res.headersSent) return;
      if (error instanceof multer.MulterError) {
        const status = ["LIMIT_FILE_SIZE", "LIMIT_FIELD_VALUE", "LIMIT_PART_COUNT", "LIMIT_FIELD_COUNT", "LIMIT_FILE_COUNT"].includes(error.code) ? 413 : 400;
        return res.status(status).json({ err: "Post upload exceeds a limit or contains an unexpected file field" });
      }
      if (!error.code) return res.status(400).json({ err: "Invalid multipart upload" });
      console.error("post_upload_failed", { requestId: req.requestId, code: error.code });
      return res.status(500).json({ err: "Unable to receive post upload" });
    } finally {
      activePosts--;
    }
  };
}
