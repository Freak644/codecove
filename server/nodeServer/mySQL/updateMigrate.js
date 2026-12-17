import { readFile } from "node:fs/promises";
import "dotenv/config";
import mysql from "mysql2/promise";

let connection;
try {
    connection = await mysql.createConnection({
        host: process.env.mySQL_host, user: process.env.mySQL_user,
        password: process.env.mySQL_password, database: process.env.mySQL_DB || "echonexy_db",
        multipleStatements: true,
    });
    const sql = await readFile(new URL("./update.sql", import.meta.url), "utf8");
    await connection.query(sql);
    console.log("Session credentials, post reports, projects, achievements and follow requests are ready");
} catch (error) {
    console.error("Database update failed", error.message);
    process.exitCode = 1;
} finally {
    if (connection) await connection.end();
}
