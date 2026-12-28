import mysql from "mysql2/promise";
import chalk from "chalk";

async function setConnection() {
    const limit = Number(process.env.mySQL_limit || 20);
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("mySQL_limit must be a positive integer");
    const pool = mysql.createPool({
        socketPath: "/run/mysqld/mysqld.sock",
        host: process.env.mySQL_host,
        user: process.env.mySQL_user,
        password: process.env.mySQL_password,
        database: process.env.mySQL_DB,

        waitForConnections: true,
        connectionLimit: limit,
        queueLimit: 100,

        enableKeepAlive: true,
        keepAliveInitialDelay: 0,

        multipleStatements: false,
    });

    try {
        await pool.query("SELECT 1");

        console.log(
            chalk.green.bold("✅ Successfully connected to MySQL")
        );

        return pool;

    } catch (error) {
        await pool.end();

        console.log(
            chalk.red("MySQL connection failed: " + error.message)
        );

        throw error;
    }
}

const database = await setConnection();

export { database };