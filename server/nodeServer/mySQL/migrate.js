import "dotenv/config";
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";

let connection;
try {
    if (process.argv.length > 2) throw new Error("Use npm run migrate without feature flags");
    const db = process.env.mySQL_DB || "echonexy_db";
    const schema = await readFile(new URL("./init.sql", import.meta.url), "utf8");
    connection = await mysql.createConnection({
        host: process.env.mySQL_host,
        user: process.env.mySQL_user,
        password: process.env.mySQL_password,
        multipleStatements: true,
    });
    await connection.query(schema.replaceAll("`echonexy_db`", () => mysql.escapeId(db, true)));
    console.log(`MySQL schema initialized for ${db}`);
} catch (error) {
    console.error("MySQL setup failed", error.message);
    process.exitCode = 1;
} finally {
    if (connection) await connection.end();
}
