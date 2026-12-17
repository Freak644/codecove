import { visibleToViewer } from "../postAccess.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { completeRequest } from "../../../Controllers/src/middleware/progressTracker.js";
export { GetPostForFeed } from "./getPostFeed/index.js";

export const getPost = async (rkv, rspo) => {
    const crntIP = rkv.userIp;
    const crntAPI = rkv.originalUrl.split("?")[0];
    let {user_id:crntUser} = rkv.authData;
    let {post_id} = rkv.query;
    try {
        if (!post_id || post_id.length !== 21) return rspo.status(400).send({err:"Link is Broken"});
        let [row] = await database.query(`SELECT p.post_id, p.post_sr, p.user_id, u.private_ac,
               (SELECT CAST(fr.request_id AS CHAR) FROM follow_requests fr
                WHERE fr.requester_id = ? AND fr.owner_id = p.user_id) AS requestId, p.images_url, p.caption, p.moderationLevel, p.visibility, p.totalViews, GREATEST(0, COALESCE(p.totalLike, 0) + COALESCE(r.like_delta, 0)) AS totalLike, GREATEST(0, COALESCE(p.totalDislike, 0) + COALESCE(r.dislike_delta, 0)) AS totalDislike, p.totalComment, p.totalSave, p.post_moment, p.canComment, p.likeCount, p.canSave,
                        u.username, u.avatar, u.user_id,
                        u.name as ownerName,
                        EXISTS (SELECT 1 FROM postReports r WHERE r.user_id = ? AND r.post_id = p.post_id) AS isReported,
                        EXISTS (SELECT 1 FROM post_views v WHERE v.user_id = ? AND v.post_id = p.post_id) AS hasWatched,
                        EXISTS (SELECT 1 FROM savePost s WHERE s.user_id = ? AND s.post_id = p.post_id) AS isSaved,
                        EXISTS (SELECT 1 FROM likes l WHERE l.user_id = ? AND l.post_id = p.post_id) AS isLiked,
                        EXISTS (SELECT 1 FROM dislikes d WHERE d.user_id = ? AND d.post_id = p.post_id) AS isDisliked,
                        EXISTS (
                        SELECT 1 FROM follows 
                        WHERE follower_id = ?
                        AND following_id = u.user_id) AS isFollowing FROM posts p
                        INNER JOIN users u ON u.user_id = p.user_id
                        LEFT JOIN post_reaction_pending r ON r.target_id = p.post_id AND r.user_id = ?
                        WHERE p.post_id = ? AND ${visibleToViewer}`,[crntUser,crntUser,crntUser,crntUser,crntUser,crntUser,crntUser,crntUser,post_id,crntUser,crntUser]);
        if (row.length !== 1) return rspo.status(400).send({err:"Something went wrong"});
        const [tagRow] = await database.query(`
            SELECT pt.post_id, t.tag_id, t.tag_name FROM post_tags AS pt
            INNER JOIN tags AS t ON t.tag_id = pt.tag_id WHERE pt.post_id = ?`, [post_id])
        row[0].tags = tagRow
        row[0].isLiked = Boolean(row[0].isLiked);
        if (!row[0].likeCount) row[0].totalLike = null;

        rspo.status(200).send({pass:row[0]})
    } catch (error) {
        // console.log(error.message);
        rspo.status(500).send({err:"Server side error"})
    } finally {
        completeRequest(crntIP,crntAPI);
    }
}