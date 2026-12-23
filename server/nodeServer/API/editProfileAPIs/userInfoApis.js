import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import { authorized } from "../Settings/verification.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { getIO } from "../../myServer.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { replaceAvatar } from "../../Controllers/src/services/finalImageCache.js";
import { completeRequest } from "../../Controllers/src/middleware/progressTracker.js";
import { getAvatarPath } from "../../utils/getImagePath.js";

export const changeBio = async (rkv,rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id:id} = rkv.authData;
    let {user_id,bio} = rkv.body || {};
    try {
        if (user_id !== id) return rspo.status(401).send({err:"Auth Failed"});
        if (typeof bio !== "string" || bio.length > 100) return rspo.status(406).send({err:"Bio must be at most 100 characters."});
        if (!await authorized(rkv,rspo)) return;
        await database.query("UPDATE users SET bio = ? WHERE user_id = ?",[bio,id]);
        const io = getIO();
        // Recheck profile access on read instead of sending the bio to an old room membership.
        io.to(`profile_${id}`).emit("bioChanged",{user_id:id});
        rspo.status(200).send({pass:"Done!"});
    } catch (error) {

        rspo.status(500).send({err:"Server side error"});
    } finally {
        completeRequest(crntIP,crntAPI)
    }
}


export const changeDP = async (rkv, rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    const { user_id } = rkv.authData;

    try {
        const io = getIO();
        const file = rkv.file;

        if (!file || !Buffer.isBuffer(file.buffer)) {
            return rspo.status(400).send({ err: "Invalid file buffer" });
        }

        const MAX_FILE_SIZE = 2 * 1024 * 1024;

        if (file.buffer.length > MAX_FILE_SIZE) {
            return rspo.status(413).send({ err: "File too large" });
        }

        const type = await fileTypeFromBuffer(file.buffer).catch(() => null);

        const allowed = [
            "image/webp",
            "image/avif",
            "image/gif"
        ];

        if (!type || !allowed.includes(type.mime)) {
            return rspo.status(400).send({ err: "Invalid file type" });
        }

        const meta = await sharp(file.buffer).metadata().catch(() => ({}));

        if (!meta.width || !meta.height) {
            return rspo.status(400).send({ err: "Invalid image" });
        }

        const MAX_WIDTH = 4096;
        const MAX_HEIGHT = 4096;
        const MAX_PIXELS = 16 * 1024 * 1024;

        if (
            meta.width > MAX_WIDTH ||
            meta.height > MAX_HEIGHT ||
            meta.width * meta.height > MAX_PIXELS
        ) {
            return rspo.status(413).send({ err: "Image too large" });
        }

        const photo = await sharp(file.buffer)
            .resize(256, 256, { fit: "cover" })
            .webp({ quality: 80 })
            .toBuffer();

        // Serialize replacements for the same account across server processes.
        const avatarURL = await withTransaction(database, async db => {
            const [rows] = await db.execute("SELECT user_id FROM users WHERE user_id=? FOR UPDATE", [user_id]);
            if (!rows.length) return null;

            const { filePath } = getAvatarPath(user_id);
            const version = await replaceAvatar(filePath, photo);
            const url = `/myServer/avatar/${user_id}?v=${version}`;
            await db.execute("UPDATE users SET avatar=? WHERE user_id=?", [url, user_id]);
            return url;
        });
        if (!avatarURL) return rspo.status(404).send({ err: "User not found" });

        io.to(`profile_${user_id}`).emit("DPchange", {
            user_id: user_id,
            newAvtar: avatarURL
        });

        rspo.status(200).send({
            pass: "Profile picture updated",
            avatar: avatarURL
        });

    } catch (err) {

        console.error(err);

        rspo.status(500).send({
            err: "Server side error"
        });

    } finally {
        completeRequest(crntIP, crntAPI);
    }
};