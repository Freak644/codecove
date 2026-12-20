import { avatarLimiter, userMediaLimiter } from "../../rateLimits.js";
import { Auth } from "../../../API/Login/tokenChecker.js";
import { commonStack } from "../middleware/common.js";
import { mediaRequest } from "../middleware/media.js";
import { getPostImage } from "../../../API/Promulgation/getPostImage.js";
import { Router } from "express";
import { getAvatar } from "../../imgcontroller.js";

const imgRoutes = Router();

const access = [...commonStack, mediaRequest, Auth, userMediaLimiter];
imgRoutes.get("/avatar/:id", avatarLimiter, ...access, getAvatar);
imgRoutes.get("/media/posts/:id/:attempt/:index", ...access, getPostImage);

export { imgRoutes };
