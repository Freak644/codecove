import sharp from "sharp";
import { fileTypeFromFile } from "file-type";
import { ValidationError } from "./postValidator.js";

const ALLOWED_FORMATS = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_DIMENSION = 8000;
const MAX_PIXELS = 20_000_000;

export async function prepareImage(filePath) {
  const outputPath = `${filePath}.webp`;
  try {
    const type = await fileTypeFromFile(filePath);
    if (!ALLOWED_FORMATS.has(type?.mime)) throw new ValidationError("Upload a PNG, JPEG or WebP image");

    const image = sharp(filePath, { limitInputPixels: MAX_PIXELS, failOn: "warning" });
    const { width, height, pages } = await image.metadata();
    if (!width || !height || width > MAX_DIMENSION || height > MAX_DIMENSION ||
        width * height > MAX_PIXELS || (pages ?? 1) > 1) {
      throw new ValidationError("Image dimensions or frame count exceed the upload limit");
    }

    await image.rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp().toFile(outputPath);
    return outputPath;
  } catch (error) {
    if (error instanceof ValidationError || ["EACCES", "ENOENT", "ENOSPC", "EIO"].includes(error.code)) throw error;
    throw new ValidationError("Image could not be decoded");
  }
}
