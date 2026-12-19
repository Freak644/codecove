import { jsonBody, noBody, text, matchesFields, optional } from "../middleware/requestBody.js";
import { Router } from "express";
import { commonStack } from "../middleware/common.js";
import {
    checkAuthLimiter,
    refreshIpLimiter,
    loginIpLimiter,
    mergeTokenIpLimiter,
    oauthCallbackIpLimiter,
    oauthStartIpLimiter,
    verifyPasswordIpLimiter,
} from "../../rateLimits.js";
import { startGithubLogin, startGoogleLogin } from "../../auth.controller.js";
import { googleCallBackHandler } from "../../../API/AdditionalAuth/google.services.js";
import { githubCallBackHandler } from "../../../API/AdditionalAuth/github.services.js";
import { VerifyMergeToken, verifyPassword } from "../../../API/AdditionalAuth/merge/handleMerge.js";
import { LoginAPI } from "../../../API/Login/loginAPI.js";
import { Auth, checkAuth, refreshSession } from "../../../API/Login/tokenChecker.js";

const authRoute = Router();

authRoute.get("/google", ...commonStack, oauthStartIpLimiter, startGoogleLogin);
authRoute.get("/google/callback", ...commonStack, oauthCallbackIpLimiter, googleCallBackHandler);
authRoute.get("/github", ...commonStack, oauthStartIpLimiter, startGithubLogin);
authRoute.get("/github/callback", ...commonStack, oauthCallbackIpLimiter, githubCallBackHandler);
authRoute.get("/verify/mergeToken", ...commonStack, mergeTokenIpLimiter, VerifyMergeToken);
const loginBody = jsonBody({
    Email: text, Password: text, device_id: optional(text),
    clientInfo: value => matchesFields(value, { timeZone: text, userAgent: optional(text) }),
});
authRoute.post("/login", ...commonStack, loginIpLimiter, loginBody, LoginAPI);
// The access cookie may already have expired. Renewal authenticates the refresh cookie.
authRoute.post("/refresh", ...commonStack, refreshIpLimiter, noBody, refreshSession);
authRoute.get("/checkAuth", ...commonStack, Auth, checkAuthLimiter, checkAuth);
authRoute.post("/verifyPassword", ...commonStack, verifyPasswordIpLimiter, jsonBody({ password: text }), verifyPassword);

export { authRoute };
