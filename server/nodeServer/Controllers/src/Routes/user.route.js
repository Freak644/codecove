import { recommendationStatus, setRecommendations } from "../../../API/Settings/recommendations.js";
import { startSetup, finishSetup, cancelSetup } from "../../../API/TwoFactor/settings.js";
import { validCode } from "../../../API/TwoFactor/crypto.js";
import { notifications, markRead, cursor } from "../../../API/Notification/feed.js";
import { chatDirectory, chatProfiles } from "../../../API/Settings/chatDirectory.js";
import { jsonBody, noBody, text, flag, identifier, optional, requireMultipart } from "../middleware/requestBody.js";
import { Router } from "express";
import { commonStack } from "../middleware/common.js";
import {
    verifyPasswordIpLimiter, EmailRateLimiter, logoutLimiter,
    passwordChangeIpLimiter,
    passwordRecoveryIpLimiter,
    publicReadIpLimiter,
    registrationIpLimiter,
    userReadLimiter,
    userUploadLimiter,
    userWriteLimiter,
    usernameCheckLimiter,
} from "../../rateLimits.js";
import { getUsers } from "../../../API/getUsers/getUsers.js";
import { loggedMeOut } from "../../../API/Login/userSession.js";
import { ActivityInfo } from "../../../API/Login/getSessionInfo.js";
import { changePassSecure } from "../../../API/Secure/SecureAccount.js";
import { verification, resetPassword } from "../../../API/Secure/userVerification/verificationAPI.js";
import { Auth, accountAuth, logoutAuth } from "../../../API/Login/tokenChecker.js";
import { getUserinfo } from "../../../API/getUsers/prifileAPIs.js";
import { profileOpen } from "../../../API/editProfileAPIs/profileOpen.js";
import { followAPI } from "../../../API/editProfileAPIs/followUnfollow.js";
import { changeBio, changeDP } from "../../../API/editProfileAPIs/userInfoApis.js";
import { avatarUpload } from "../middleware/upload.js";
import { CreateUser } from "../../../API/CreateUser/createUser.js";
import { MergeRequestData } from "../../../API/getUsers/mergeRequestData.js";
import { findUsers } from "../../../API/getUsers/userInfo/getUserforSerarch.js";
import { FindFriends } from "../../../API/getUsers/userInfo/findFriends.js";

import { profileOverview } from "../../../API/getUsers/userInfo/profileOverview.js";
import { network } from "../../../API/getUsers/userInfo/network.js";
import { database } from "../../myConnectionFile.js";
import { pinProjects, updateDetails } from "../../../API/editProfileAPIs/profileDetails.js";

import { settings, changeEmail, endSession, preferences, block } from "../../../API/Settings/account.js";
import { activity, chatRecipient } from "../../../API/Settings/activity.js";
import { sendCode } from "../../../API/Settings/verification.js";

const userRoutes = Router();

// Public endpoints: IP-based limits.
userRoutes.get("/getUsername", ...commonStack, usernameCheckLimiter, getUsers);
userRoutes.post("/CreateUser", ...commonStack, registrationIpLimiter, requireMultipart, avatarUpload("avatar"), CreateUser);
userRoutes.get("/checkActivety", ...commonStack, publicReadIpLimiter, ActivityInfo);
userRoutes.post("/ForgotPassword/verify", ...commonStack, passwordRecoveryIpLimiter, jsonBody({ Username: text, Email: text, token: text }), verification);
userRoutes.patch("/ForgotPassword/reset", ...commonStack, passwordRecoveryIpLimiter, jsonBody({ pass: text, conPass: text, token: text }), resetPassword);
userRoutes.get("/userFound", ...commonStack, publicReadIpLimiter, MergeRequestData);

// Authenticated endpoints: Auth must run before the user-based limiter.
userRoutes.post("/Logout", ...commonStack, logoutAuth, logoutLimiter, noBody, loggedMeOut);
userRoutes.patch("/upDatePass", ...commonStack, passwordChangeIpLimiter, jsonBody({ basePass: text, token: text }), changePassSecure);
userRoutes.get("/searchUsers", ...commonStack, Auth, userReadLimiter, findUsers);

const readRoutes = Router();
readRoutes.get("/getUserInfo", ...commonStack, Auth, userReadLimiter, getUserinfo);
readRoutes.get("/profileOverview", ...commonStack, Auth, userReadLimiter, profileOverview);
readRoutes.get("/network", ...commonStack, Auth, userReadLimiter, network(database));
readRoutes.get("/findFriends", ...commonStack, Auth, userReadLimiter, FindFriends);


const writeRoutes = Router();
readRoutes.get("/recommendations", ...commonStack, Auth, userReadLimiter, recommendationStatus);
writeRoutes.patch("/recommendations", ...commonStack, Auth, userWriteLimiter,
    jsonBody({enabled:flag}), setRecommendations);
readRoutes.get("/notifications", ...commonStack, Auth, userReadLimiter, notifications);
writeRoutes.post("/notifications/read", ...commonStack, Auth, userWriteLimiter,
    jsonBody({ through: cursor, id: optional(cursor) }), markRead);
readRoutes.get("/settings", ...commonStack, accountAuth, userReadLimiter, settings);
readRoutes.get("/activity", ...commonStack, Auth, userReadLimiter, activity);
readRoutes.get("/chatRecipient", ...commonStack, Auth, userReadLimiter, chatRecipient);
readRoutes.get("/chatProfiles", ...commonStack, Auth, userReadLimiter, chatProfiles);
readRoutes.get("/chatDirectory", ...commonStack, Auth, userReadLimiter, chatDirectory);

const proof = {password: optional(text), otp: optional(text)};
const essentialWrite = [...commonStack, accountAuth, userWriteLimiter, verifyPasswordIpLimiter];
const verifiedWrite = [...commonStack, Auth, userWriteLimiter, verifyPasswordIpLimiter];
writeRoutes.post("/twoFactor/start", ...essentialWrite,
    jsonBody({...proof,action:value => ["enable","disable"].includes(value)}), startSetup);
writeRoutes.post("/twoFactor/finish", ...essentialWrite, jsonBody({id:identifier,code:validCode}), finishSetup);
writeRoutes.post("/twoFactor/cancel", ...commonStack, accountAuth, userWriteLimiter, jsonBody({id:identifier}), cancelSetup);
writeRoutes.post("/settingsCode", ...commonStack, accountAuth, userWriteLimiter, EmailRateLimiter, jsonBody({newEmail:optional(text)}), sendCode);
writeRoutes.patch("/email", ...verifiedWrite, jsonBody({...proof,newEmail:text,newCode:text}), changeEmail);
writeRoutes.post("/endSession", ...essentialWrite, jsonBody({...proof,session:identifier}), endSession);
writeRoutes.patch("/chatPreferences", ...essentialWrite,
    jsonBody({
        ...proof, audience:optional(text), ghost:optional(flag), online:optional(flag),
        seen:optional(flag), nameColor:optional(text), bubbleColor:optional(text),
    }), preferences);
writeRoutes.post("/chatBlock", ...verifiedWrite, jsonBody({...proof,username:text,blocked:flag}), block);
const source = { sourcePostId: optional(identifier), sourceCommentId: optional(identifier), surface: optional(text) };
writeRoutes.post("/profileOpen", ...commonStack, Auth, userWriteLimiter, jsonBody({ user_id: identifier, visitId: text, ...source }), profileOpen);
writeRoutes.post("/follow", ...commonStack, Auth, userWriteLimiter, jsonBody({ user_id: identifier, active: flag, ...source }), followAPI);
writeRoutes.patch("/profileDetails", ...verifiedWrite,
    jsonBody({ ...proof, name: optional(text), bio: text, location: text, website: text }), updateDetails);
writeRoutes.put("/profilePins", ...commonStack, Auth, userWriteLimiter,
    jsonBody({ posts: ids => Array.isArray(ids) && ids.length <= 2 && ids.every(identifier) && new Set(ids).size === ids.length }), pinProjects);
writeRoutes.patch("/changeBio", ...verifiedWrite, jsonBody({ ...proof, user_id: identifier, bio: text }), changeBio);
writeRoutes.put(
    "/changeDP",
    ...commonStack,
    Auth,
    userUploadLimiter,
    requireMultipart,
    avatarUpload("file"),
    changeDP
);

export { userRoutes, readRoutes, writeRoutes };
