import { commonStack } from "../../Controllers/src/middleware/common.js";
import express from "express";
import { database } from "../../Controllers/myConnectionFile.js";
import redis from "../../Controllers/src/config/redis.js";
import { accountAuth } from "../Login/tokenChecker.js";
import { userWriteLimiter } from "../../Controllers/rateLimits.js";
import { makeSafety } from "./router.js";
if (process.env.SAFETY_SOCKET || process.env.SAFETY_SERVICE_KEY) {
    if (
        !process.env.SAFETY_SOCKET?.startsWith("/") ||
        !/^[a-f0-9]{64}$/.test(process.env.SAFETY_SERVICE_KEY || "")
    ) {
        throw new Error("Incomplete account service configuration");
    }
}
export const safety = makeSafety(database, redis, [
    ...commonStack,
    accountAuth,
    userWriteLimiter,
]);
