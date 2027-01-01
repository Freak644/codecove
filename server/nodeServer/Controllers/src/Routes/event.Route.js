import { database } from "../../myConnectionFile.js";
import { Auth } from "../../../API/Login/tokenChecker.js";
import { makeEvents } from "../../../API/Events/router.js";
import { commonStack } from "../middleware/common.js";
import { userMediaLimiter, userReadLimiter, userUploadLimiter, userWriteLimiter } from "../../rateLimits.js";

const guards = [...commonStack, Auth];
export const events = makeEvents(database, {
    read: [...guards, userReadLimiter],
    media: [...guards, userMediaLimiter],
    write: [...guards, userWriteLimiter],
    uploadBudget: [...guards, userUploadLimiter],
});
