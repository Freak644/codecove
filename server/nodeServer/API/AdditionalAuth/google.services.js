import jwt from 'jsonwebtoken'
import {envGoogle} from '../../lib/arctic.js';
import { handleOAuthLogin } from './authService.js';
import {Encrypt} from '../../utils/Encryption.js'
import { completeRequest } from '../../Controllers/src/middleware/progressTracker.js';
import { engine } from "../../Controllers/src/limits/runtime.js";
import { reject, unavailable } from "../../Controllers/src/limits/responses.js";
import { NewOAuthAc, OAuthLogin } from './handleOAuth.js';

export const googleCallBackHandler = async (rkv, rspo) => {
  const crntIP = rkv.userIp;
  const crntAPI = rkv.originalUrl.split("?")[0];
  try {
    const {code, state} = rkv.query;

    const { googleState, googleCodeVerifier } = rkv.session;
    delete rkv.session.googleState;
    delete rkv.session.googleCodeVerifier;
    if (typeof state !== "string" || !state || state !== googleState ||
        typeof code !== "string" || !code || !googleCodeVerifier) {
      return rspo.redirect(`${process.env.FRONTEND_URL}?err=Invalid_callback`);
    }

    const tokens = await envGoogle.validateAuthorizationCode(code, googleCodeVerifier);
    const accessToken = tokens.accessToken();
    const profile = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!profile.ok) throw new Error("Failed to retrieve Google profile");
    const payload = await profile.json();
    if (!payload.sub || !payload.email || payload.email_verified !== true) {
      return rspo.redirect(`${process.env.FRONTEND_URL}?err=No_verified_email`);
    }
    const authData = {
      provider: "Google",
      providerAccount_id: payload.sub,
      email: payload.email,
      name: payload.name,
      avatar: payload.picture,
      accessToken
    };

    const OAuthInfo = await handleOAuthLogin(authData);
    
    if (OAuthInfo.code === 202) {
      await OAuthLogin(rkv, rspo, OAuthInfo);
      return rspo.redirect(process.env.FRONTEND_URL);
    }
    if (OAuthInfo.code === 302) {
        const decision = await engine.destination("oauthLink", OAuthInfo.user_id).catch(() => null);
        if (!decision) return unavailable(rspo);
        if (decision.kind !== "allowed") return reject(rspo, decision);

        const { user_id, username, avatar, provider_name } = OAuthInfo;
        const token = jwt.sign({ ...authData, user_id, username, provider_name, accountAv: avatar },
            process.env.jwt_sec, { expiresIn: "6m" });
        rspo.cookie("myMergeData", await Encrypt(token), {
            httpOnly: true, secure: true, sameSite: "lax", maxAge: 6 * 60 * 1000,
        });
        return rspo.redirect(process.env.FRONTEND_URL + "userfound");
    }

    if (OAuthInfo.code === 404) {
        
        let username = authData.email.split("@")[0];

          const request = await NewOAuthAc({...authData, username});
          if (request.code === 400) {
            return rspo.redirect(process.env.FRONTEND_URL + "?err=" + encodeURIComponent(request.err));
          }
          if (request.err) {
            return rspo.status(500).json({ err: "Unable to create account." });
          }
          await OAuthLogin(rkv, rspo, request);
          return rspo.redirect(process.env.FRONTEND_URL);
      }

    
       rspo.redirect(`${process.env.FRONTEND_URL}?err="Something Went wrong"`);
  } catch (error) {
    console.error("OAuth callback failed", error.code || error.name)
    rspo.status(500).json({err:"Server side error"})
  } finally {
    completeRequest(crntIP, crntAPI);
  } 
}