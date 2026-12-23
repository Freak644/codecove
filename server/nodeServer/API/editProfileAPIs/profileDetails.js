import { authorized } from "../Settings/verification.js";
import { database } from "../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../Controllers/withTransaction.js";
import { getIO } from "../../myServer.js";

export async function updateDetails(req, res) {
    const user = req.authData.user_id;
    const bio = req.body.bio.trim();
    const location = req.body.location.trim();
    let website = req.body.website.trim();
    if (bio.length > 100 || location.length > 80 || /[\r\n]/.test(location)) {
        return res.status(400).json({ err: "Use up to 100 characters for your bio and 80 for location." });
    }
    if (website) {
        try {
            const url = new URL(website);
            if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.href.length > 512) throw new Error();
            website = url.href;
        } catch {
            return res.status(400).json({ err: "Enter a valid http or https website." });
        }
    }
    const name = req.body.name?.trim();
    if (name !== undefined && (!name || name.length > 50)) return res.status(400).json({err:"Enter a display name up to 50 characters."});
    if (!await authorized(req,res)) return;
    await withTransaction(database, async connection => {
        await connection.execute("UPDATE users SET bio=?,name=COALESCE(?,name) WHERE user_id=?", [bio,name ?? null,user]);
        await connection.execute(
            `INSERT INTO profile_details (user_id,location,website) VALUES (?,?,?)
             ON DUPLICATE KEY UPDATE location=?, website=?`, [user, location, website, location, website]);
    });
    getIO().to("profile_" + user).emit("bioChanged", { user_id: user });
    res.json({ name, bio, location, website });
}

export async function pinProjects(req, res) {
    const user = req.authData.user_id;
    const { posts } = req.body;
    const saved = await withTransaction(database, async connection => {
        await connection.execute("SELECT user_id FROM users WHERE user_id=? FOR UPDATE", [user]);
        for (const id of posts) {
            const [[project]] = await connection.execute(
                `SELECT p.post_id FROM projects pr JOIN posts p ON p.post_id=pr.post_id
                 WHERE p.post_id=? AND p.user_id=? AND pr.owner_id=p.user_id AND p.post_moment='project'
                   AND p.status IN ('published','publiced') FOR UPDATE`, [id, user]);
            if (!project || project.post_id !== id) return false;
        }
        await connection.execute("DELETE FROM profile_pins WHERE user_id=?", [user]);
        for (const [i,id] of posts.entries()) {
            await connection.execute("INSERT INTO profile_pins (user_id,slot,post_id) VALUES (?,?,?)", [user,i+1,id]);
        }
        return true;
    });
    if (!saved) return res.status(400).json({ err: "Choose your own published projects." });
    res.json({ posts });
}
