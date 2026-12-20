import { cloudinary } from "./cloudinary.js";
import { mediaPrefix } from "./mediaUrls.js";

export async function removeImages(publicIds, requestId, type = "authenticated") {
  for (const publicId of publicIds) {
    try {
      const { result } = await cloudinary.uploader.destroy(publicId, {
        resource_type: "image", type, invalidate: true, timeout: 5000,
      });
      if (!["ok", "not found"].includes(result)) throw new Error("Media cleanup failed");
    } catch {
      console.error("post_media_cleanup_failed", { requestId, publicId });
    }
  }
}

export async function uploadImage(filePath, publicId) {
  const result = await cloudinary.uploader.upload(filePath, {
    public_id: publicId,
    type: "authenticated",
    resource_type: "image",
    overwrite: false,
    timeout: 8000,
  });
  if (result.public_id !== publicId || result.type !== "authenticated") throw new Error("Unexpected media upload response");
  return mediaPrefix + publicId;
}
