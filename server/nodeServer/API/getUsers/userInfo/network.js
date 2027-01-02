import { projectLanguages } from "../../../../shared/projectLanguages.js";
import { withTransaction } from "../../../Controllers/withTransaction.js";
import { visiblePost } from "../../usersPOSTAPIs/postAccess.js";

const pageSize = 12;
const supported = new Set(projectLanguages);
function project(post, project) {
    return `${post}.post_moment='project' AND ${project}.owner_id=${post}.user_id AND ${visiblePost().replaceAll("p.", post + ".")}`;
}
const publicProject = () => project("p", "pr");

function filters(query) {
    const { q = "", languages = "", sort = "recommended", after = "" } = query;
    if (
        Object.keys(query).some((key) => !["q", "languages", "sort", "after"].includes(key)) ||
        Object.values(query).some((value) => typeof value !== "string") ||
        q.length > 60 ||
        languages.length > 640 ||
        !["recommended", "recent"].includes(sort)
    )
        return;
    const required = languages ? [...new Set(languages.split(","))] : [];
    if (required.some((name) => !supported.has(name))) return;
    if (after && !/^-?\d{1,20}:[1-9]\d{0,18}$/.test(after)) return;
    const handle = q.trim().startsWith("@");
    const term = q
        .trim()
        .slice(handle ? 1 : 0)
        .replace(/[!_%]/g, "!$&");
    return { required, recent: sort === "recent", cursor: after.split(":"), term, handle };
}

// The highest-ranked public project represents each developer. An ordered
// scan can stop after a page without grouping every developer in the network.
async function candidates(connection, { required, recent, cursor, term, handle }) {
    const args = [];
    const where = [publicProject(), "u.acStatus=1"];
    if (process.env.SAFETY_SOCKET)
        where.push(`NOT EXISTS (SELECT 1 FROM account_effects a
        WHERE a.target=u.user_id AND a.scope='profile' AND a.effect='hide' AND a.active=1)`);
    if (term) {
        if (handle) {
            where.push("u.username LIKE ? ESCAPE '!'");
            args.push(term + "%");
        } else {
            where.push("(u.name LIKE ? ESCAPE '!' OR u.username LIKE ? ESCAPE '!')");
            args.push("%" + term + "%", "%" + term + "%");
        }
    }
    if (required.length) {
        // A developer can satisfy different filters in different public projects.
        where.push(`u.user_id IN (
            SELECT p.user_id FROM project_languages l
            JOIN projects pr ON pr.post_id=l.post_id JOIN posts p ON p.post_id=pr.post_id
            WHERE l.language IN (?) AND ${publicProject()}
            GROUP BY p.user_id HAVING COUNT(DISTINCT l.language)=?
        )`);
        args.push(required, required.length);
    }
    const [score, serial] = cursor;
    if (serial) {
        if (recent) {
            where.push("p.post_sr < ?");
            args.push(serial);
        } else {
            where.push("(p.explore_score < ? OR (p.explore_score=? AND p.post_sr < ?))");
            args.push(score, score, serial);
        }
    }
    const better = recent
        ? "rival.post_sr>p.post_sr"
        : "(rival.explore_score>p.explore_score OR (rival.explore_score=p.explore_score AND rival.post_sr>p.post_sr))";
    const [rows] = await connection.query(
        `
        SELECT u.user_id, u.username, u.name, u.avatar, u.bio,
               CAST(p.post_sr AS CHAR) serial, CAST(p.explore_score AS CHAR) score
        FROM posts p JOIN projects pr ON pr.post_id=p.post_id JOIN users u ON u.user_id=p.user_id
        WHERE ${where.join(" AND ")}
          AND NOT EXISTS (
            SELECT 1 FROM posts rival JOIN projects other ON other.post_id=rival.post_id
            WHERE rival.user_id=p.user_id AND ${project("rival", "other")}
            AND ${better}
          )
        ORDER BY ${recent ? "" : "p.explore_score DESC,"} p.post_sr DESC LIMIT ${pageSize + 1}`,
        args,
    );
    return rows;
}

async function directory(connection, options) {
    const matches = await candidates(connection, options);
    const page = matches.slice(0, pageSize);
    if (!page.length) return { items: [], next: null };
    const ids = page.map((row) => row.user_id);
    const [stats] = await connection.query(
        `
        SELECT p.user_id, l.language, SUM(l.bytes) AS total, COUNT(DISTINCT p.post_id) AS projects
        FROM posts p JOIN projects pr ON pr.post_id=p.post_id
        LEFT JOIN project_languages l ON l.post_id=p.post_id
        WHERE p.user_id IN (?) AND ${publicProject()}
        GROUP BY p.user_id,l.language WITH ROLLUP
        HAVING GROUPING(p.user_id)=0 AND (l.language IS NOT NULL OR GROUPING(l.language)=1)
        ORDER BY total DESC,l.language`,
        [ids],
    );
    const byId = new Map(page.map((row) => [row.user_id, { ...row, languages: [], projects: 0 }]));
    for (const stat of stats) {
        const entry = byId.get(stat.user_id);
        if (!entry) continue;
        if (stat.language) entry.languages.push(stat.language);
        else entry.projects = Number(stat.projects);
    }
    const last = page.at(-1);
    return {
        items: [...byId.values()].map(({ username, name, avatar, bio, languages, projects }) => ({
            username,
            name,
            avatar,
            bio,
            languages,
            projects,
        })),
        next: matches.length > pageSize ? last.score + ":" + last.serial : null,
    };
}

export function network(database) {
    return async (req, res) => {
        const options = filters(req.query);
        if (!options) return res.status(400).json({ err: "Invalid Network filters." });
        res.json(await withTransaction(database, (connection) => directory(connection, options)));
    };
}
