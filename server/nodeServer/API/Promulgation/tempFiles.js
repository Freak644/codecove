import path from 'path';
import fs from 'fs';

export const TEMP_DIR = path.join(process.cwd(), "Images", "temp");

if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

// Takes full file paths. Missing files (already removed) are ignored, and one
// failure does not stop the others from being removed.
export const clearTemp = async (filePaths) => {
  await Promise.all(
    filePaths.map(async (filePath) => {
      try {
        await fs.promises.unlink(filePath);
      } catch (err) {
        if (err.code !== "ENOENT") {
          console.log("temp cleanup failed:", filePath, err.message);
        }
      }
    })
  );
};
