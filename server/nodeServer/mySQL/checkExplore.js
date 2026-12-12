import "dotenv/config";
import { database } from "../Controllers/myConnectionFile.js";
import { publicExplorePost } from "../API/usersPOSTAPIs/postAccess.js";

try {
    const [[{ schemaName }]] = await database.query("SELECT DATABASE() AS schemaName");
    const [groups] = await database.query(`
        SELECT p.status, p.visibility, p.explore_public, u.private_ac, u.acStatus,
               COUNT(*) AS posts, COUNT(CASE WHEN ${publicExplorePost} THEN 1 END) AS eligible
        FROM posts p LEFT JOIN users u ON u.user_id = p.user_id
        GROUP BY p.status, p.visibility, p.explore_public, u.private_ac, u.acStatus
        ORDER BY posts DESC
    `);
    console.log(JSON.stringify({
        database: schemaName,
        totalPosts: groups.reduce((sum, group) => sum + Number(group.posts), 0),
        explorePosts: groups.reduce((sum, group) => sum + Number(group.eligible), 0),
        groups,
    }, null, 2));
} finally {
    await database.end();
}
