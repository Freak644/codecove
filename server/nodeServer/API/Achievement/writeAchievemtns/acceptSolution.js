import { nanoid } from "nanoid";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";


export const acceptSolution = async (rkv,rspo) => {
    let {id} = rkv.authData;
    let {commentID} = rkv.body || {};
    let token_id = nanoid(32);
    try {
        if (!commentID || !commentID.trim()) return rspo.status(401).send({err:"Unauthorize Request"});
        const denied = await withTransaction(database, async connection => {
            let [rows] = await connection.query("SELECT p.id AS owner_id, p.post_id, p.post_moment, c.id AS commentOwner_id, c.isAccepted FROM comments c INNER JOIN posts p ON c.post_id = p.post_id WHERE c.commentID = ? FOR UPDATE",
                [commentID]
            );
            if (rows.length === 0) return { status: 404, body: {err:"The comment is Deleted or hidden"} };
            let {owner_id,post_moment,commentOwner_id,isAccepted,post_id} = rows[0];
            if (isAccepted) return { status: 409, body: {err:"Solution Already Accepted"} };
            if (post_moment !== "Bugs") return { status: 401, body: {err:"Not Allowed"} };
            if (owner_id !== id) return { status: 401, body: {err:"You didn't have Owner Access"} }
            if (commentOwner_id === owner_id) return { status: 403, body: {err:"You Can't accept your own Solution"} }
            await connection.query("UPDATE comments SET isAccepted = 1 WHERE commentID = ?",[commentID]);

            await connection.query("INSERT INTO achievement_shoutouts (shoutout_id, post_id, id, commentID) VALUES (?,?,?,?)",
                [token_id, post_id, commentOwner_id, commentID])
        });
        if (denied) return rspo.status(denied.status).send(denied.body);
        rspo.status(200).send({pass:"Done"})
    } catch (error) {
        console.log({message:error.message,error});
        rspo.status(500).send({err:"Server side error"});
    }
}