import { engine } from "./src/limits/runtime.js";
import { reject, unavailable } from "./src/limits/responses.js";

function middleware(evaluate) {
    return async (req, res, next) => {
        let decision;
        try {
            decision = await evaluate(req);
        } catch {
            return unavailable(res);
        }
        if (res.destroyed || res.writableEnded) return;
        if (decision.kind !== "allowed") return reject(res, decision);
        next();
    };
}

function network(policy) {
    return middleware(req => engine.network(req.userIp, policy));
}

function account(policy, perRoute = false) {
    return middleware(req => {
        // Use registered templates only. Never key on user-controlled paths or queries.
        const method = req.method === "HEAD" ? "GET" : req.method;
        const endpoint = perRoute ? (method + ":" + req.baseUrl + String(req.route.path)).toLowerCase() : "";
        return engine.account(req.authData, policy, endpoint);
    });
}

export const networkLimiter = network("network");
export const anonymousLimiter = network("anonymous");
export const avatarLimiter = network("avatar");
export const userMediaLimiter = account("media");
export const loginIpLimiter = network("login");
export const oauthStartIpLimiter = network("oauthStart");
export const oauthCallbackIpLimiter = network("oauthCallback");
export const mergeTokenIpLimiter = network("mergeToken");
export const refreshIpLimiter = network("refresh");
export const verifyPasswordIpLimiter = network("verifyPassword");
export const usernameCheckLimiter = network("username");
export const registrationIpLimiter = network("registration");
export const EmailRateLimiter = network("email");
export const verifyEmailLiter = network("verifyEmail");
export const passwordRecoveryIpLimiter = network("recovery");
export const publicReadIpLimiter = network("publicRead");
export const passwordChangeIpLimiter = network("passwordChange");

export const checkAuthLimiter = account("checkauth");
export const logoutLimiter = account("logout");
export const userReadLimiter = account("read", true);
export const userWriteLimiter = account("write", true);
export const userUploadLimiter = account("upload", true);
