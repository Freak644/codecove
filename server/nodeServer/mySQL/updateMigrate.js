import { readFile } from "node:fs/promises";
import "dotenv/config";
import mysql from "mysql2/promise";

let connection;
try {
    const updates = new Map([
        ["--notifications", "./notifications.sql"],
        ["--two-factor", "./two-factor.sql"],
        ["--articles", "./articles.sql"],
        ["--network", "./network.sql"],
        ["--events", "./events.sql"],
        ["--eligibility", "./eligibility.sql"],
    ]);
    const update = updates.get(process.argv[2]);
    if (process.argv.length > (update ? 3 : 2)) throw new Error("Unsupported database update option");
    connection = await mysql.createConnection({
        ...(update && { socketPath: "/run/mysqld/mysqld.sock" }),
        host: process.env.mySQL_host, user: process.env.mySQL_user,
        password: process.env.mySQL_password, database: process.env.mySQL_DB || "echonexy_db",
        multipleStatements: true,
    });
    const sql = await readFile(new URL(update || "./update.sql", import.meta.url), "utf8");
    await connection.query(sql);
    if (!update || process.argv[2] === "--articles") {
        const { migrateArticles } = await import("./migrateArticles.js");
        await migrateArticles(connection);
    }
    if (!update || process.argv[2] === "--network") {
        const { backfillLanguages } = await import("../API/projects/languageIndex.js");
        await backfillLanguages(connection);
    }
    if (!update || process.argv[2] === "--eligibility") {
        // The generic update can also run on installations that predate events.
        if (!update) await connection.query(await readFile(new URL("./events.sql", import.meta.url),"utf8"));
        const { migrateAudience } = await import("./migrateAudience.js");
        await migrateAudience(connection);
    }
    console.log("Database update complete.");
} catch (error) {
    console.error("Database update failed", error.message);
    process.exitCode = 1;
} finally {
    if (connection) await connection.end();
}
