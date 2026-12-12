import fs from "node:fs/promises";
import chalk from "chalk";
import mysql from "mysql2/promise";
import "dotenv/config";
async function migrate() {
    const exploreOnly = process.argv.includes("--explore");
    let connection;

    try {
        connection = await mysql.createConnection({
            host: process.env.mySQL_host,
            user: process.env.mySQL_user,
            password: process.env.mySQL_password,
            database: exploreOnly ? process.env.mySQL_DB : undefined,
            multipleStatements: true
        });

        console.log(
            chalk.green.bold("✅ Successfully connected to MySQL")
        );

        let sqlFile = exploreOnly ? "./explore.sql" : "./init.sql";
        if (exploreOnly) {
            const [[column]] = await connection.execute(
                `SELECT GENERATION_EXPRESSION AS generationExpression FROM information_schema.columns
                 WHERE table_schema = DATABASE() AND table_name = 'posts' AND column_name = 'explore_public'`
            );
            if (column) {
                const definition = column.generationExpression.replaceAll("\\", "");
                if (definition.includes("'published'") && definition.includes("'publiced'")) {
                    sqlFile = null;
                } else {
                    sqlFile = "./explorePublishedStatus.sql";
                }
            }
        }
        if (sqlFile) {
            const sql = await fs.readFile(new URL(sqlFile, import.meta.url), "utf-8");
            await connection.query(sql.replace(/^\uFEFF/, ""));
        }
        if (exploreOnly) {
            const [[source]] = await connection.execute(
                `SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
                 AND table_name = 'post_views' AND column_name = 'watch_source'`
            );
            if (!source) {
                await connection.query("ALTER TABLE post_views ADD watch_source ENUM('feed','detail') NOT NULL DEFAULT 'detail'");
            }
        }

        console.log(
            chalk.green.bold(exploreOnly ? "Explore migration complete" : "✅ Successfully initialized database")
        );

    } catch (error) {
        console.error(
            chalk.red("❌ Migration failed:"),
            error.message
        );

        process.exitCode = 1;

    } finally {
        if (connection) {
            await connection.end();
            console.log(chalk.gray("MySQL connection closed."));
        }
    }
}

await migrate();
