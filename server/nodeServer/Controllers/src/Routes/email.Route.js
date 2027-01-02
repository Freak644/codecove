import {sendGuardian, decideGuardian, guardianStatus} from "../../../API/CreateUser/eligibility.js";
import { jsonBody, noBody, text, optional } from "../middleware/requestBody.js";
import { Router } from "express";
import {
    EmailRateLimiter,
    passwordRecoveryIpLimiter,
    verifyEmailLiter,
} from "../../rateLimits.js";
import { commonStack } from "../middleware/common.js";
import { SendEmailVerify, verifyEmail } from "../../../API/CreateUser/verifyUser.js";
import { VerifyUserMail } from "../../../API/AdditionalAuth/merge/accountVerify.js";
import { forgotPass } from "../../../API/Secure/forgotPassMail.js";

const emailRoute = Router();

emailRoute.post(
    "/sendVerifyEmail",
    ...commonStack,
    EmailRateLimiter,
    jsonBody({ username: text, email: text, age: optional(text) }),
    SendEmailVerify
);

emailRoute.post(
    "/verifyEmail",
    ...commonStack,
    verifyEmailLiter,
    jsonBody({ username: text, email: text, inOTP: text }),
    verifyEmail
);

emailRoute.post(
    "/sendMergeMail",
    ...commonStack,
    EmailRateLimiter,
    noBody,
    VerifyUserMail
);

emailRoute.post(
    "/ForgotPassword",
    ...commonStack,
    passwordRecoveryIpLimiter,
    jsonBody({ Email: optional(text), email: optional(text), e_mail: optional(text) }),
    forgotPass
);

emailRoute.post("/guardian", ...commonStack, EmailRateLimiter, jsonBody({ guardian:text }), sendGuardian);
emailRoute.post("/guardianDecision", ...commonStack, verifyEmailLiter, jsonBody({token:text, decision:text}), decideGuardian);
emailRoute.get("/guardianStatus", ...commonStack, verifyEmailLiter, guardianStatus);

export default emailRoute;
