import { legacyArticle } from "../API/Promulgation/article.js";

// Run after articles.sql with article writes paused. DDL commits independently
// on MySQL. Each bounded data batch is atomic and safe to resume.
const batchSize = 100;

async function prepare(connection) {
    const [fields] = await connection.execute(
        `SELECT COLUMN_NAME AS name, IS_NULLABLE AS nullable, CHARACTER_SET_NAME AS encoding
         FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='article_documents'`
    );
    const columns = new Map(fields.map(field => [field.name, field]));
    const changes = [];
    if (!columns.has("is_legacy")) changes.push("ADD is_legacy BOOLEAN NOT NULL DEFAULT FALSE");
    if (!columns.has("revision")) changes.push("ADD revision INT UNSIGNED NOT NULL DEFAULT 1");
    if (!columns.has("updated_at")) changes.push("ADD updated_at DATETIME(3) NULL");
    if (columns.get("blocks")?.nullable === "NO") changes.push("MODIFY blocks JSON NULL");
    if (columns.get("title").encoding !== "utf8mb4") changes.push("MODIFY title VARCHAR(100) CHARACTER SET utf8mb4 NOT NULL");
    if (columns.get("description").encoding !== "utf8mb4") changes.push("MODIFY description VARCHAR(300) CHARACTER SET utf8mb4 NOT NULL");
    if (changes.length) await connection.query("ALTER TABLE article_documents " + changes.join(", "));
    if (columns.get("updated_at")?.nullable !== "NO") {
        await connection.execute(`UPDATE article_documents d JOIN posts p ON p.post_id=d.post_id
            SET d.updated_at=p.created_at WHERE d.updated_at IS NULL`);
        await connection.query("ALTER TABLE article_documents MODIFY updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)");
    }
    const [indexes] = await connection.execute(
        `SELECT DISTINCT INDEX_NAME AS name FROM information_schema.statistics
         WHERE table_schema=DATABASE() AND table_name='posts'`
    );
    const names = new Set(indexes.map(row => row.name));
    const add = [];
    if (!names.has("idx_article_latest")) add.push("ADD INDEX idx_article_latest (post_moment, post_sr DESC, status)");
    if (!names.has("idx_article_top")) add.push("ADD INDEX idx_article_top (post_moment, explore_score DESC, post_sr DESC, status)");
    if (add.length) await connection.query("ALTER TABLE posts " + add.join(", "));
    return columns.has("blocks");
}

async function batch(connection, run) {
    await connection.beginTransaction();
    try {
        const next = await run();
        await connection.commit();
        return next;
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

async function formatted(connection, after) {
    const [rows] = await connection.execute(
        `SELECT post_id FROM article_documents WHERE post_id>? AND blocks IS NOT NULL
         ORDER BY post_id LIMIT ? FOR UPDATE`, [after, batchSize]);
    if (!rows.length) return;
    const last = rows.at(-1).post_id;
    const range = "d.post_id>? AND d.post_id<=? AND d.blocks IS NOT NULL";
    await connection.execute(`INSERT INTO article_content (post_id,content)
        SELECT d.post_id,d.blocks FROM article_documents d LEFT JOIN article_content c ON c.post_id=d.post_id
        WHERE ${range} AND c.post_id IS NULL`, [after,last]);
    const [mismatch] = await connection.execute(`SELECT d.post_id FROM article_documents d
        LEFT JOIN article_content c ON c.post_id=d.post_id
        WHERE ${range} AND (c.post_id IS NULL OR BINARY c.content <> BINARY d.blocks) LIMIT 1`, [after,last]);
    if (mismatch.length) throw new Error("Conflicting article copies. Original blocks retained.");
    await connection.execute(`UPDATE article_documents d SET d.blocks=NULL WHERE ${range}`, [after,last]);
    return last;
}

async function captions(connection, after) {
    const [rows] = await connection.execute(
        `SELECT p.post_id, CAST(p.post_sr AS CHAR) AS serial, p.caption, JSON_LENGTH(p.images_url) AS images
         FROM posts p LEFT JOIN article_documents d ON d.post_id=p.post_id
         WHERE p.post_moment='article' AND p.post_sr>CAST(? AS SIGNED) AND d.post_id IS NULL
         ORDER BY p.post_sr LIMIT ? FOR UPDATE`, [after,batchSize]);
    if (!rows.length) return;
    const metadata = [], content = [];
    for (const row of rows) {
        const doc = legacyArticle(row.caption ?? "", row.images > 0);
        metadata.push(row.post_id, doc.title, doc.description, doc.cover, doc.minutes, row.post_id);
        content.push(row.post_id, JSON.stringify(doc.blocks));
    }
    const values = template => rows.map(() => template).join(",");
    await connection.execute(`INSERT INTO article_documents
        (post_id,title,description,has_cover,minutes,is_legacy,updated_at)
        VALUES ${values("(?,?,?,?,?,TRUE,(SELECT created_at FROM posts WHERE post_id=?))")}`, metadata);
    await connection.execute(`INSERT INTO article_content (post_id,content) VALUES ${values("(?,?)")}`, content);
    const ids = rows.map(row => row.post_id);
    const [verified] = await connection.execute(`SELECT p.post_id FROM posts p
        JOIN article_content c ON c.post_id=p.post_id WHERE p.post_id IN (${values("?")})
        AND BINARY JSON_UNQUOTE(JSON_EXTRACT(c.content,'$[0].runs[0][1]')) = BINARY COALESCE(p.caption,'')`, ids);
    if (verified.length !== rows.length) throw new Error("Caption verification failed. Original text retained.");
    await connection.execute(`UPDATE posts p JOIN article_documents d ON d.post_id=p.post_id
        SET p.caption=d.title WHERE p.post_id IN (${values("?")})`, ids);
    return rows.at(-1).serial;
}

export async function migrateArticles(connection) {
    const [[{locked}]] = await connection.execute("SELECT GET_LOCK('echonexy.article_storage', 5) AS locked");
    if (locked !== 1) throw new Error("Another article migration is running.");
    try {
        if (await prepare(connection)) {
            let after = "";
            while (after !== undefined) after = await batch(connection, () => formatted(connection, after));
        }
        let serial = "0";
        while (serial !== undefined) serial = await batch(connection, () => captions(connection, serial));
        const [missing] = await connection.execute(`SELECT p.post_id FROM posts p
            LEFT JOIN article_documents d ON d.post_id=p.post_id
            LEFT JOIN article_content c ON c.post_id=d.post_id
            WHERE p.post_moment='article' AND c.post_id IS NULL LIMIT 1`);
        if (missing.length) throw new Error("An article is missing its body. Check backups before reopening writes.");
    } finally {
        await connection.execute("SELECT RELEASE_LOCK('echonexy.article_storage')");
    }
}
