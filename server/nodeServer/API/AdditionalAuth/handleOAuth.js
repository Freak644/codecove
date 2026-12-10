import {nanoid} from 'nanoid';
import {v4 as uuid4} from 'uuid'
import { database } from '../../Controllers/myConnectionFile.js';
import { withTransaction } from "../../Controllers/withTransaction.js";
import { SaveThisSession } from '../Login/userSession.js';
import jwt from 'jsonwebtoken'
import { Encrypt } from '../../utils/Encryption.js';
import fs from 'fs';
import sharp from 'sharp'
import { getAvatarPath } from '../../utils/getImagePath.js';


const NewOAuthAc = async (tokenData, connection = database) => {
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
            await insertProvider(db, userId);
        });
        return { id: oauthId, user_id: userId };
    } catch (error) {
        console.error("OAuth account write failed", error.code || error.name);
        return { err: "Unable to save OAuth account" };
    }
};

const OAuthLogin = async (rkv ,userInfo) => {
    let {id,user_id} = userInfo;
    try {
        const { session_id, err } = await SaveThisSession(rkv, user_id);
        if (err || !session_id) return { err: "Could not create login session" };
        let authData = jwt.sign({user_id,id:user_id,OAuth_id:id,session_id},process.env.jwt_sec,{expiresIn: "1d"});
        let encryptedToken = await Encrypt(authData);
        return encryptedToken
    } catch (err) {
        return {err:err.message}
    }
}


export {NewOAuthAc, OAuthLogin}