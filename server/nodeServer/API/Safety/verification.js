import { publicExplorePost } from "../usersPOSTAPIs/postAccess.js";

const minimum = 1000;

// changeFollow updates this counter in the same transaction as the relationship.
// Read the enabled flag only. The authenticator secret stays in the login service.
export async function verificationStatus(db, uid) {
    const [[row]] = await db.execute(
        `SELECT u.follower_count followers, COALESCE(f.enabled,0) twoFactor,
                COALESCE(r.role_name,'user') accountRole
         FROM users u LEFT JOIN user_2fa f USING(user_id) LEFT JOIN roles r USING(user_id)
         WHERE u.user_id=? AND u.acStatus=1 AND NOT EXISTS (
             SELECT 1 FROM account_effects e WHERE e.target=u.user_id
             AND e.effect='hide' AND e.scope='profile' AND e.active=1)`,
        [uid],
    );
    if (!row) return null;
    const followers = Number(row.followers || 0);
    const twoFactor = row.twoFactor === 1;
    return {
        minimum,
        followers,
        twoFactor,
        verified: row.accountRole === "verified",
        eligible:
            row.accountRole === "user" && followers >= minimum && twoFactor,
    };
}

// Only the applicant's published text. Never include another author's post,
// comment threads, files, profile contact data or private conversations.
export async function verificationActivity(db, uid) {
    async function sample(sql) {
        const [rows] = await db.execute(sql, [uid]);
        return rows.map(({ excerpt, posted }) => ({
            excerpt: (excerpt || "").replace(/[\p{Cc}\p{Cf}]/gu, " ").trim(),
            posted: Number(posted),
        }));
    }
    const [comments, posts, projects] = await Promise.all([
        sample(`SELECT LEFT(c.comment,240) excerpt, UNIX_TIMESTAMP(c.created_at) posted
            FROM comments c JOIN posts p USING(post_id) JOIN users u ON u.user_id=p.user_id
            WHERE c.user_id=? AND c.isBlocked=0 AND ${publicExplorePost}
            AND NOT EXISTS (SELECT 1 FROM account_effects e WHERE e.target=p.user_id
                AND e.effect='hide' AND e.scope='profile' AND e.active=1)
            ORDER BY c.comment_sr DESC LIMIT 5`),
        sample(`SELECT LEFT(CASE WHEN p.post_moment='article'
                THEN CONCAT_WS(' — ',a.title,a.description) ELSE p.caption END,240) excerpt,
                UNIX_TIMESTAMP(p.created_at) posted
            FROM posts p JOIN users u ON u.user_id=p.user_id LEFT JOIN article_documents a USING(post_id)
            WHERE p.user_id=? AND p.post_moment<>'project' AND ${publicExplorePost}
            ORDER BY p.post_sr DESC LIMIT 3`),
        sample(`SELECT LEFT(CONCAT_WS(' — ',pr.title,pr.summary),240) excerpt,
                UNIX_TIMESTAMP(p.created_at) posted
            FROM posts p JOIN users u ON u.user_id=p.user_id
            JOIN projects pr ON pr.post_id=p.post_id AND pr.owner_id=p.user_id
            WHERE p.user_id=? AND p.post_moment='project' AND ${publicExplorePost}
            ORDER BY p.post_sr DESC LIMIT 3`),
    ]);
    return { comments, posts, projects };
}
