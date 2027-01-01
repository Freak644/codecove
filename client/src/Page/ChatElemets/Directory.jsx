import {ReportButton} from "../../components/safety/Reports";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { chat, directory } from "./chatApi";
import { Rows } from "../../components/loading/Shapes";

export function Results({ query, filter, choose, Avatar, explore = false }) {
    const [rows, set] = useState([]);
    const [cursor, page] = useState({ users: "", groups: "" });
    const [next, more] = useState(null);
    const [attempt,retry] = useState(0);
    const [status, report] = useState("Searching…");
    const q = query.trim().replace(/^@/, "").toLowerCase();
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        async function search() {
            if (filter === "None") return report("Check Users or Groups to search.");
            if (!explore && !q) return report("Type a username to search.");
            if (!/^[a-z0-9_]{0,50}$/.test(q)) return report("Use letters, numbers or underscores.");
            try {
                const wantUsers = filter !== "Groups" && cursor.users !== null;
                const grant = wantUsers ? await directory({ q, after: cursor.users }, signal) : undefined;
                if (signal.aborted) return;
                const users = wantUsers
                    ? grant.users.map((u) => ({
                          id: u.user_id,
                          name: u.name || u.username,
                          handle: u.username,
                          avatar: u.avatar?.startsWith("/") && !u.avatar.startsWith("//") ? u.avatar : null,
                      }))
                    : [];
                set(users);
                let groups = { items: [], next: null };
                let warning = "";
                if (filter !== "Users" && cursor.groups !== null) {
                    report("Searching groups…");
                    try {
                        groups = await chat(
                            "groups?" + new URLSearchParams({ q, after: cursor.groups }),
                            undefined,
                            signal,
                            grant,
                        );
                    } catch (e) {
                        if (signal.aborted) return;
                        warning = e.status === 503 ? "Group search is unavailable." : e.message;
                    }
                }
                if (signal.aborted) return;
                const items = [
                    ...groups.items.map((g) => ({ ...g, id: g._id, group: true, name: g.title })),
                    ...users,
                ];
                items.sort(
                    (a, b) =>
                        Number(b.handle === q) - Number(a.handle === q) || a.handle.localeCompare(b.handle),
                );
                set(items);
                more(groups.next || grant?.next ? { users: grant?.next ?? null, groups: groups.next } : null);
                report(warning || (items.length ? "" : "No matching results."));
            } catch (e) {
                if (!signal.aborted) report(navigator.onLine ? e.message : "You’re offline.");
            }
        }
        const timer = setTimeout(search, explore ? 0 : 300);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [q, filter, cursor, explore, attempt]);
    return (
        <>
            {status.startsWith("Searching") ? <Rows count={explore ? 2 : 4} label={status}/> :
                status && <p role="status">{status} {explore && status !== "No matching results." &&
                    <button onClick={() => { report("Searching…"); retry(n=>n+1); }}>Retry</button>}</p>}
            {rows.slice(0, explore ? 4 : 80).map((r) =>
                explore ? (
                    <div key={r.id}><Link className="block py-2" to={"/Chat?group=" + r.handle}>
                        {r.name} · @{r.handle}
                    </Link><ReportButton kind="group" target={r.id}/></div>
                ) : (
                    <div key={(r.group ? "g" : "u") + r.id}><button className="ch-room" onClick={() => choose(r)}>
                        <Avatar item={r} />
                        <span className="ch-room-content">
                            <strong>{r.name}</strong>
                            <small>
                                @{r.handle} · {r.group ? "Group · Join" : "User · Open DM"}
                            </small>
                        </span>
                    </button>{r.group&&<ReportButton kind="group" target={r.id}/>}</div>
                ),
            )}
            {next && !explore && (
                <button
                    onClick={() => {
                        set([]);
                        more(null);
                        report("Searching…");
                        page(next);
                    }}
                >
                    Next results
                </button>
            )}
        </>
    );
}

export function Suggestions() {
    return (
        <section className="ex-panel">
            <h2>Discover groups</h2>
            <Results query="" filter="Groups" explore />
        </section>
    );
}
