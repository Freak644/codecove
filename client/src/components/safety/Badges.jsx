import { useEffect, useState } from "react";
import BadgeInfo from "./BadgeInfo";
import { safety } from "./api";

const listeners = new Map();
let timer,
    interval,
    generation = 0;
function refresh() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
        const request = ++generation;
        const names = [...listeners.keys()];
        for (let i = 0; i < names.length; i += 50) {
            const batch = names.slice(i, i + 50);
            const rows = await safety("badges", { names: batch }).catch(
                () => [],
            );
            if (request !== generation) return;
            const byName = new Map();
            if (Array.isArray(rows) && rows.length <= batch.length) {
                for (const row of rows) {
                    if (typeof row?.username === "string" && typeof row.verified === "boolean")
                        byName.set(row.username, row);
                }
            }
            for (const name of batch)
                for (const notify of listeners.get(name) || [])
                    notify(byName.get(name));
        }
    }, 70);
}
export default function Badges({ username, verified }) {
    const [data, update] = useState();
    useEffect(() => {
        if (!username) return;
        if (!listeners.size) {
            interval = setInterval(refresh, 60000);
            window.addEventListener("focus", refresh);
        }
        if (!listeners.has(username)) listeners.set(username, new Set());
        const group = listeners.get(username);
        group.add(update);
        refresh();
        return () => {
            group.delete(update);
            if (!group.size) listeners.delete(username);
            if (!listeners.size) {
                clearInterval(interval);
                clearTimeout(timer);
                window.removeEventListener("focus", refresh);
            }
        };
    }, [username]);
    const row = data?.username === username ? data : null;
    return (
        <>
            {(row?.verified ?? Boolean(Number(verified))) && (
                <BadgeInfo type="verified" />
            )}
            {row?.staff === "staff" && <BadgeInfo type="staff" />}
            {row?.staff === "founder" && <BadgeInfo type="founder" />}
        </>
    );
}
