import { maxLevel } from "../../../Controllers/src/services/audience.js";
import { database } from "../../../Controllers/myConnectionFile.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { calendar } from "./contributions.js";
import { postImages } from "../../Promulgation/mediaUrls.js";

const types = {
    article: "p.post_moment='article'",
    moment: "p.post_moment NOT IN ('project','article')",
    project: "p.post_moment='project' AND pr.owner_id=p.user_id",
};

async function posts(connection, user, type, before, limit) {
    const params = [user];
    if (before) params.push(before);
    const [rows] = await connection.execute(
        `SELECT p.post_id, CAST(p.post_sr AS CHAR) AS serial, p.caption, p.images_url, pr.title
         FROM posts p LEFT JOIN projects pr ON pr.post_id=p.post_id
         WHERE p.user_id=? AND p.status IN ('published','publiced') AND p.safety_level <= ${maxLevel()}
           AND ${types[type]} ${before ? "AND p.post_sr < ?" : ""}
         ORDER BY p.post_sr DESC LIMIT ${limit + 1}`, params);
    const items = rows.slice(0, limit).map(row => {
        const caption = row.caption?.trim() || "";
        const images = postImages(row.post_id, row.images_url);
        return {
            id: row.post_id, title: row.title || caption.split("\n")[0].replace(/^#+\s*/, "").slice(0, 160),
            cover: images?.[0] || null, minutes: Math.max(1, Math.ceil(caption.split(/\s+/).length / 220)),
        };
    });
    return { items, next: rows.length > limit ? rows[limit - 1].serial : null };
}

const projectFilter = () => `WHERE pr.owner_id=? AND p.user_id=pr.owner_id AND p.post_moment='project'
    AND p.status IN ('published','publiced') AND p.safety_level <= ${maxLevel()}`;

async function projects(connection, user) {
    // Summarize manifests in MySQL instead of serving source paths and hashes.
    const [languages] = await connection.execute(
        `SELECT f.lang AS name, SUM(f.bytes) AS bytes FROM projects pr JOIN posts p ON p.post_id=pr.post_id
         JOIN JSON_TABLE(pr.files, '$[*]' COLUMNS (
            lang VARCHAR(40) PATH '$.language', bytes INT PATH '$.size')) f ON TRUE
         ${projectFilter()} AND f.bytes > 0 AND f.lang NOT IN ('Markdown','JSON','YAML','TOML','XML')
         GROUP BY f.lang ORDER BY bytes DESC, name`, [user]);
    const [rows] = await connection.execute(
        `SELECT pr.post_id AS id, pr.title, pr.summary, pr.files, pin.slot,
            CASE WHEN p.likeCount THEN p.totalLike END AS stars
         FROM projects pr JOIN posts p ON p.post_id=pr.post_id
         LEFT JOIN profile_pins pin ON pin.post_id=p.post_id AND pin.user_id=p.user_id
         ${projectFilter()}
         ORDER BY pin.slot IS NULL, pin.slot, p.post_sr DESC LIMIT 2`, [user]);
    const pinned = rows.some(row => row.slot);
    const projects = rows.filter(row => !pinned || row.slot).map(({ files, ...row }) => {
        const sizes = new Map();
        for (const file of (typeof files === "string" ? JSON.parse(files) : files) || []) {
            if (languages.some(l => l.name === file.language)) {
                sizes.set(file.language, (sizes.get(file.language) || 0) + file.size);
            }
        }
        return { ...row, language: [...sizes].sort((a,b) => b[1]-a[1])[0]?.[0] };
    });
    return { languages: languages.map(row => ({ name: row.name, bytes: Number(row.bytes) })), projects, pinned };
}

export async function profileOverview(req, res) {
    const { username, type, before } = req.query;
    if (!username?.trim() || username.length > 50 ||
        Object.keys(req.query).some(key => !["username","type","before"].includes(key)) ||
        (type !== undefined && !Object.hasOwn(types, type)) ||
        (before !== undefined && (!type || !/^[1-9]\d{0,18}$/.test(before)))) {
        return res.status(400).json({ err: "Invalid profile or post filter." });
    }
    const data = await withTransaction(database, async connection => {
        const [[account]] = await connection.execute(
            `SELECT u.user_id FROM users u WHERE u.username=? AND u.acStatus=1 ${process.env.SAFETY_SOCKET ? "AND NOT EXISTS (SELECT 1 FROM account_effects e WHERE e.target=u.user_id AND e.scope='profile' AND e.effect='hide' AND e.active=1)" : ""}`, [username]);
        if (!account) return null;
        const user = account.user_id;
        if (type) return posts(connection, user, type, before, 18);
        return {
            activity: await calendar(connection, user),
            ...await projects(connection, user),
            articles: await posts(connection, user, "article", null, 2),
            moments: await posts(connection, user, "moment", null, 3),
        };
    });
    res.set("Cache-Control", "private, no-store");
    if (!data) return res.status(404).json({ err: "Profile unavailable." });
    res.json(data);
}
