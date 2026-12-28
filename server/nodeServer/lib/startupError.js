// Only explicitly safe configuration messages may reach the startup log.
// Driver messages and JSON parse errors can contain connection strings or secrets.
export class StartupError extends Error {}

export function startupFailure(stage, error) {
    console.log(stage, error);
    const prefix = `Server startup failed during ${stage}.`;
    if (error instanceof StartupError) return prefix + " " + error.message;
    if (stage === "account block recovery" && error.code === "ER_NO_SUCH_TABLE") {
        return prefix + " Apply nodeServer/mySQL/rate-limits.sql to the configured MySQL database.";
    }
    if (error.code === "EADDRINUSE") return prefix + " SERVER_PORT is already in use.";
    if (error.code === "ERR_INVALID_URL") return prefix + " Check the configured URL values.";
    const code = error.code || error.cause?.code;
    if (typeof code === "string" && /^[A-Z][A-Z0-9_]+$/.test(code)) return prefix + " " + code;
    const location = error.stack?.match(/\/nodeServer\/([\w./-]+:\d+:\d+)/)?.[1];
    return prefix + (location ? " Check nodeServer/" + location : " Check the service configuration.");
}
