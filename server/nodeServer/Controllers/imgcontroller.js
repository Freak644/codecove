import { getAvatarPath } from "../utils/getImagePath.js";

import path from "path";
import { getTheCache } from "./src/services/finalImageCache.js";
const getAvatar = async (req, res) => {
  try {
    const userId = req.params.id;
    if (!/^[\w-]{1,36}$/.test(userId) || (req.query.size !== undefined && !/^[1-9]\d{0,3}$/.test(req.query.size))) {
      return res.status(400).json({ err: "Invalid avatar request." });
    }
    const size = Number(req.query.size) || 100;

    const { filePath } = getAvatarPath(userId)
    const finalPath = await getTheCache(filePath,size)

    res.set("Cache-Control", "public, max-age=31536000, immutable");
    res.sendFile(path.resolve(finalPath));
  } catch (err) {
    res.status(404).json({ err: "Image not found." });
  }
};

export {getAvatar}