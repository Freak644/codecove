import { notifyReaction } from "../../../Controllers/src/services/reactionBuffer.js";
import { applyPostReaction } from "./reactionMutations.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";

export function postReaction(kind) {
    return async (req, res) => {
        const { post_id: postId, active } = req.body ?? {};
        const viewer = req.authData.user_id;
        if (typeof postId !== "string" || !postId.trim() || postId.length > 36 ||
            (active !== undefined && typeof active !== "boolean")) {
            return res.status(400).json({ err: "Invalid post reaction" });
        }
        try {
            const result = await withTransaction(database, connection =>
                applyPostReaction(connection, kind, viewer, postId, active));
            if (!result) return res.status(404).json({ err: "Post unavailable" });
            if (result.unsupported) return res.status(400).json({ err: "Projects only support stars." });
            const { changed, ...reaction } = result;
            if (changed) notifyReaction("post", postId);
            return res.json({ pass: "Ok", ...reaction });
        } catch (error) {
            console.error("Post reaction", error.code ?? error.name);
            return res.status(500).json({ err: "Could not update post reaction" });
        }
    };
}
