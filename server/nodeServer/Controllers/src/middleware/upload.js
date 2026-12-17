import multer from "multer";

const avatarTypes = new Set(["image/avif", "image/webp", "image/gif"]);
const parser = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 2 * 1024 * 1024, files: 1, fields: 6, parts: 7,
        fieldNameSize: 64, fieldSize: 4096, fieldNestingDepth: 0,
    },
    fileFilter(_req, file, next) {
        if (!avatarTypes.has(file.mimetype)) return next(new multer.MulterError("LIMIT_UNEXPECTED_FILE", file.fieldname));
        next(null, true);
    },
});

export function avatarUpload(field) {
    const receive = parser.single(field);
    return (req, res, next) => receive(req, res, error => {
        if (error instanceof multer.MulterError) return next(error);
        if (error || Object.values(req.body).some(value => typeof value !== "string")) {
            return res.status(400).json({ err: "Invalid avatar upload." });
        }
        next();
    });
}
