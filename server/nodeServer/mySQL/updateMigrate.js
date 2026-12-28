import { readFile } from "node:fs/promises";
import "dotenv/config";
import mysql from "mysql2/promise";

let connection;
try {
    const notifications = process.argv[2] === "--notifications";
    const twoFactor = process.argv[2] === "--two-factor";
    if (process.argv.length > (notifications || twoFactor ? 3 : 2)) throw new Error("Unsupported database update option");
    connection = await mysql.createConnection({
        ...((notifications || twoFactor) && { socketPath: "/run/mysqld/mysqld.sock" }),
        host: process.env.mySQL_host, user: process.env.mySQL_user,
        password: process.env.mySQL_password, database: process.env.mySQL_DB || "echonexy_db",
        multipleStatements: true,
    });
    const sql = await readFile(new URL(twoFactor ? "./two-factor.sql" : notifications ? "./notifications.sql" : "./update.sql", import.meta.url), "utf8");
    await connection.query(sql);
    console.log("Database update complete.");
} catch (error) {
    console.error("Database update failed", error.message);
    process.exitCode = 1;
} finally {
    if (connection) await connection.end();
}
