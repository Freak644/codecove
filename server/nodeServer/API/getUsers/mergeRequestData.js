import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";
import {Decrypt} from '../../utils/Encryption.js'
import jwt from 'jsonwebtoken'
export const MergeRequestData = async (rkv, rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    console.log(crntIP)
    try {
        let token = rkv.cookies.myMergeData;
        if (!token) {
            return rspo.status(400).send({err:"Cookie is missing or expired"})
        }
        let decryptedToken = await Decrypt(token);
        let tokenData = jwt.verify(decryptedToken, process.env.jwt_sec, { algorithms: ["HS256"] });
        const { email, username, provider, provider_name, avatar, accountAv, name } = tokenData;
        rspo.json({ pass: { email, username, provider, provider_name, avatar, accountAv, name } });
    } catch (error) {
        console.log(error.message)
        rspo.status(500).send({err:"Server Side Error"});
    } finally {
        
        completeRequest(crntIP,crntAPI);
    }
}