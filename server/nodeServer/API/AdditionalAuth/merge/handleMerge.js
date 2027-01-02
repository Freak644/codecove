import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";
import { Decrypt, Encrypt } from "../../../utils/Encryption.js";
import jwt from 'jsonwebtoken';
import { matchesPassword } from "../../Secure/passwords.js";
import { NewOAuthAc, OAuthLogin } from "../handleOAuth.js";

export const VerifyMergeToken = async (rkv, rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {token} = rkv.query;
    try {
        if (!token || token.length !== 21) {
            throw new Error("Token not valid");
            
        }
        const cookie = rkv.cookies.myMergeData;
        if (!cookie) return rspo.status(400).send({ err: "Merge cookie is missing" });
        const data = jwt.verify(await Decrypt(cookie), process.env.jwt_sec, { algorithms: ["HS256"] });
        if (data.request_id !== token || !data.user_id) throw new Error("Token not valid");
        const account = await withTransaction(database, async connection => {
            const [requests] = await connection.query(
                "SELECT created_at, user_id FROM merge_request WHERE request_id = ? FOR UPDATE", [token]
            );
            if (!requests.length) throw new Error("Token not valid");
            const { created_at, user_id } = requests[0];
            if (user_id !== data.user_id) throw new Error("Token not valid");
            if (Date.now() - new Date(created_at).getTime() > 5 * 60 * 1000) {
                throw new Error("This token is exp");
            }
            const [users] = await connection.query(
                "SELECT password FROM users WHERE user_id = ? LIMIT 1", [user_id]
            );
            if (!users.length) throw new Error("Token not valid");
            let linked;
            if (users[0].password === null) {
                linked = await NewOAuthAc(data, connection);
                if (linked.err) throw new Error("Unable to link account");
            }
            await connection.query("DELETE FROM merge_request WHERE user_id = ?", [user_id]);
            return linked;
        });

        if (!account) {
            const approved = jwt.sign({ ...data, mergeEmailVerified: true }, process.env.jwt_sec);
            rspo.cookie("myMergeData", await Encrypt(approved), {
                httpOnly: true, secure: true, sameSite: "lax", maxAge: 6 * 60 * 1000
            });
            return rspo.redirect(new URL("/userfound?page=password",process.env.FRONTEND_URL).href);
        }
        rspo.clearCookie("myMergeData");
        await OAuthLogin(rkv, rspo, account);
        return rspo.redirect(process.env.FRONTEND_URL);
    } catch (error) {
        rspo.redirect(
            `${process.env.FRONTEND_URL}?err=Invalid_merge_request`
        );
    } finally {
        completeRequest(crntIP, crntAPI)
    }
}

export const verifyPassword = async (rkv, rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {password} = rkv.body || {};
    try {
        if (!password || !password.trim()) return rspo.status(400).send({err:"Something Went Wrong"});
        let token = rkv.cookies.myMergeData;
        if (!token) {
            return rspo.status(400).send({ err: "Session missing or expired" });
        }
        // decoding the token
        const tokenData = jwt.verify(await Decrypt(token), process.env.jwt_sec, { algorithms: ["HS256"] });
        if (tokenData.mergeEmailVerified !== true) {
            return rspo.status(401).send({ err: "Verify your email link first" });
        }
        let {user_id} = tokenData;
        let [userInfo] = await database.query("SELECT email,password as userPass FROM users WHERE user_id = ?",[user_id]);
        if (userInfo.length === 0) return rspo.status(401).send({err:"Token is currepted"});
        let {userPass} = userInfo[0];
        
        let isPassMatch = userPass && await matchesPassword(password, userPass);
        if (!isPassMatch) {
            return rspo.status(401).send({err:"Check your Password"});
        }
        
        const request = await NewOAuthAc(tokenData);
        if (request.err) return rspo.status(500).json({err:request.err});
        const pending = await OAuthLogin(rkv, rspo, request);
        rspo.clearCookie("myMergeData");
        if (pending?.twoFactorRequired) return rspo.status(202).json(pending);
        rspo.json({ pass: "Merged" });
    } catch (error) {
       
        rspo.status(400).json({err:"Invalid or expired merge request"});
    } finally {
        completeRequest(crntIP, crntAPI);
    }
}