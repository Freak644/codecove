import { Router } from "express";
import { commonStack } from "../middleware/common.js";
import { identifier, jsonBody } from "../middleware/requestBody.js";
import { collection } from "../../../API/Achievement/collection.js";
import { userReadLimiter, userWriteLimiter } from "../../rateLimits.js";
import { Auth } from "../../../API/Login/tokenChecker.js";
import { acceptSolution } from "../../../API/Achievement/writeAchievemtns/acceptSolution.js";

export const readAchievement = Router();
readAchievement.get("/collection", ...commonStack, Auth, userReadLimiter, collection);

export const writeAchievement = Router();
writeAchievement.post("/acceptComment", ...commonStack, Auth, userWriteLimiter,
    jsonBody({ commentID: identifier }), acceptSolution);
