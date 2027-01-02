import { saveEligibility, validApproval } from "../CreateUser/eligibility.js";
import { challenge } from "../TwoFactor/login.js";
import { isSignupEmail, signupEmailError } from "../../../shared/signupEmail.js";
import {nanoid} from 'nanoid';
import {v4 as uuid4} from 'uuid'
import { database } from '../../Controllers/myConnectionFile.js';
import { withTransaction } from "../../Controllers/withTransaction.js";
import { SaveThisSession } from '../Login/userSession.js';
import { issueSession } from "../Login/activeSession.js";
import fs from 'fs';
import sharp from 'sharp'
import { getAvatarPath } from '../../utils/getImagePath.js';


const NewOAuthAc = async (tokenData, connection = database, approval) => {
    const oauthId = nanoid(25);
    const { provider, providerAccount_id, email, avatar, accessToken, user_id, username, name } = tokenData;
    const insertProvider = (db, userId) => db.query(
        `INSERT INTO oauth_accounts
             (oauth_id, user_id, provider_name, provider_account_id, provider_email, access_token)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [oauthId, userId, provider, providerAccount_id, email, accessToken]
    );

    try {
        if (user_id) {
            if (typeof user_id !== "string" || user_id.length !== 36) throw new Error("Invalid user");
            await insertProvider(connection, user_id);
            return { id: oauthId, user_id };
        }

        if (process.env.SAFETY_SOCKET) {
            const { default: redis } = await import("../../Controllers/src/config/redis.js");
            if (await redis.exists(["policy:registration", "policy:maintenance"])) {
                return { code: 403, err: "Registration paused." };
            }
        }
        if (!isSignupEmail(email)) return { code: 400, err: signupEmailError };
        if (!validApproval(approval)) return {code:403,err:"Complete registration first."};
        const userId = uuid4();
        let avatarURL = null;
        if (avatar) {
            const image = await fetch(avatar);
            if (!image.ok) throw new Error("Failed to fetch image");
            const { dir, filePath } = getAvatarPath(userId);
            await fs.promises.mkdir(dir, { recursive: true });
            await sharp(Buffer.from(await image.arrayBuffer()))
                .resize(256, 256, { fit: "cover" })
                .webp({ quality: 80 })
                .toFile(filePath);
            avatarURL = `/myServer/avatar/${userId}`;
        }
        await withTransaction(database, async db => {
            const baseName = username.slice(0, 50);
            const displayName = (name || baseName).slice(0, 50);
            const insertUser = candidate => db.query(
                `INSERT INTO users (user_id, username, email, avatar, name)
                 VALUES (?, ?, ?, COALESCE(?, DEFAULT(avatar)), ?)`,
                [userId, candidate, email, avatarURL, displayName]
            );
            try {
                await insertUser(baseName);
            } catch (error) {
                if (error.code !== "ER_DUP_ENTRY") throw error;
                // Different provider accounts can suggest the same username.
                await insertUser(`${baseName.slice(0, 41)}_${nanoid(8)}`);
            }
            await db.query("INSERT INTO roles (user_id) VALUES (?)", [userId]);
            await saveEligibility(db,userId,approval);
            await insertProvider(db, userId);
        });
        return { id: oauthId, user_id: userId };
    } catch (error) {
        console.error("OAuth account write failed", error.code || error.name);
        return { err: "Unable to save OAuth account" };
    }
};

async function OAuthLogin(req, res, { user_id }) {
    const [[user]] = await database.execute(`SELECT u.user_id,u.acStatus,u.password,u.email,t.enabled AS factorEnabled, SUBSTR(t.encrypted_secret,1,36) AS factor_id FROM users u
        LEFT JOIN user_2fa t ON t.user_id=u.user_id AND t.enabled=1 WHERE u.user_id=?`, [user_id]);
    if (user?.acStatus !== 1) throw new Error("Account unavailable");
    if (user.factorEnabled) {
        await challenge(req,res,user);
        return {twoFactorRequired:true};
    }
    const { session_id } = await SaveThisSession(req, user_id);
    if (!session_id) throw new Error("Unable to create session");
    try {
        await issueSession(req, res, user_id, session_id);
    } catch (error) {
        await database.execute("DELETE FROM user_sessions WHERE user_id = ? AND session_id = ?", [user_id, session_id]);
        throw error;
    }
}

export { NewOAuthAc, OAuthLogin };
