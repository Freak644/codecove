import { jsonBody, text } from "./requestBody.js";
import multer from "multer";
import { RELEASE_BYTES, RELEASE_LIMIT_MESSAGE } from "../../../API/projects/releaseAsset.js";
import { archiveName, FILE_BYTES, MAX_FILES, problem, TOTAL_BYTES } from "../../../API/projects/files.js";

let receiving = 0;
export async function receiveMultipart(req, res, fields, totalBytes, fileBytes, fieldCount) {
    const length = Number(req.get("content-length"));
    if (!req.is("multipart/form-data")) throw problem(415, "Use multipart form data.");
    if (!Number.isSafeInteger(length) || length <= 0) throw problem(413, "Upload exceeds the request size limit or has no length.");
    if (length > totalBytes) throw problem(413, fields.some(field => field.name === "release")
        ? "Upload too large. " + RELEASE_LIMIT_MESSAGE : "Upload exceeds the request size limit.");
    if (receiving >= 3) throw problem(503, "Uploads are busy. Try again shortly.");
    const files = fields.reduce((n, field) => n + field.maxCount, 0);
    const upload = multer({
        fileFilter(req, file, accept) {
            if (file.fieldname === "source" && archiveName(file.originalname))
                return accept(problem(400, "Extract source ZIPs before uploading files."));
            accept(null, true);
        },
        storage: multer.memoryStorage(), limits: {
            files, fields: fieldCount, parts: files + fieldCount, fileSize: fileBytes,
            fieldNameSize: 64, fieldSize: 256 * 1024, fieldNestingDepth: 0
        }
    }).fields(fields);
    receiving++;
    const releaseSlot = () => {
        res.off("finish", releaseSlot);
        res.off("close", releaseSlot);
        receiving--;
    };
    res.once("finish", releaseSlot);
    res.once("close", releaseSlot);
    await new Promise((resolve, reject) => upload(req, res, error => {
        if (!error) return resolve();
        if (error.code === "LIMIT_FILE_SIZE" && error.field === "release") return reject(problem(413, RELEASE_LIMIT_MESSAGE));
        if (error.status === 400) return reject(error);
        reject(error instanceof multer.MulterError ? error : problem(400, "Invalid multipart upload."));
    }));
    if (req.aborted || res.writableEnded || req.abortController?.signal.aborted) throw problem(408, "Project upload interrupted.");
}

const releaseFields = ["releaseVersion", "releaseNotes", "releaseUrl"];
const parseEdit = jsonBody({ path: text, version: text, text }, 2 * FILE_BYTES + 8192);

function validateFields(body, allowed) {
    if (!body || Array.isArray(body) || Object.entries(body).some(([key, value]) =>
        !allowed.includes(key) || typeof value !== "string" || !value.isWellFormed() || value.includes("\0"))) {
        throw problem(400, "Invalid or repeated project field.");
    }
}

export async function uploadProject(req, res, next) {
    if (!/^[\w-]{16,80}$/.test(req.get("Idempotency-Key") || "")) throw problem(400, "Invalid publish request ID.");
    await receiveMultipart(req, res, [
        { name: "source", maxCount: MAX_FILES },
        { name: "thumbnail", maxCount: 1 },
        { name: "release", maxCount: 1 },
    ], TOTAL_BYTES + RELEASE_BYTES + 1024 * 1024, RELEASE_BYTES, 12);
    validateFields(req.body, ["title", "summary", "repo", "licence", "readme", "moderationLevel", "paths", ...releaseFields]);
    next();
}

export async function uploadSources(req, res, next) {
    await receiveMultipart(req, res, [{ name: "source", maxCount: MAX_FILES }], TOTAL_BYTES + 128 * 1024, FILE_BYTES, 2);
    validateFields(req.body, ["paths", "versions"]);
    next();
}

export async function uploadReplacement(req, res, next) {
    if (req.is("application/json")) return parseEdit(req, res, next);
    await receiveMultipart(req, res, [{ name: "source", maxCount: 1 }], FILE_BYTES + 8192, FILE_BYTES, 2);
    validateFields(req.body, ["path", "version"]);
    next();
}

export async function uploadRelease(req, res, next) {
    await receiveMultipart(req, res, [{ name: "release", maxCount: 1 }], RELEASE_BYTES + 32_768, RELEASE_BYTES, 4);
    validateFields(req.body, ["previous", ...releaseFields]);
    next();
}
