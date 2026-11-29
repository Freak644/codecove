import pLimit from 'p-limit';
import { cloudinary } from './cloudinary.js';
import { FileChecker, safeUnlink } from './fileChecker.js';

// Returns the error payload if any file fails the check, otherwise null.
export const checkFiles = async (files) => {
  for (const file of files) {
    const result = await FileChecker(file.path, file.size);
    if (result.err) return result.err;
  }
  return null;
};

// Uploads every file into the user's Cloudinary folder.
// Returns [{ url, publicId }] in the same order as `files`.
// If any upload fails, the uploads that succeeded are deleted from Cloudinary and the error is thrown.
export const uploadImages = async (files, username) => {
  const uploadLimit = pLimit(2);

  const results = await Promise.allSettled(
    files.map((file) =>
      uploadLimit(async () => {
        const result = await cloudinary.uploader.upload(file.path, {
          folder: username,
          transformation: [
            { quality: "auto", fetch_format: "auto" },
            { width: 800, crop: "scale" }
          ]
        });
        await safeUnlink(file.path);
        return { url: result.secure_url, publicId: result.public_id };
      })
    )
  );

  const failed = results.find((r) => r.status === "rejected");
  if (failed) {
    await Promise.allSettled(
      results
        .filter((r) => r.status === "fulfilled")
        .map((r) => cloudinary.uploader.destroy(r.value.publicId))
    );
    throw failed.reason;
  }

  return results.map((r) => r.value);
};
