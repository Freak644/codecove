import { useEffect, useRef, useState } from "react";
import { safety } from "./api";
import { ReportButton } from "./Reports";
import VerificationRequest from "./VerificationRequest";
const wording = {
    open: "Eligible for appeal",
    final: "Final decision",
    upheld: "Decision upheld",
    overturned: "Decision reversed",
    in_review: "Submitted for independent review",
    escalated: "Escalated for final review",
    clarification_requested: "Additional evidence requested",
};
const local = (date) => new Date(date).toLocaleString();
function Notice({ item: n, refresh, now }) {
    const [error, setError] = useState(""),
        [busy, setBusy] = useState(false);
    const retry = useRef(),
        pending = useRef(false);
    const append = n.outcome === "clarification_requested";
    const left = Date.parse(n.appeal_until) - now;
    async function submit(e) {
        e.preventDefault();
        if (pending.current) return;
        const evidence = new FormData(e.currentTarget)
            .get("explanation")
            .trim();
        if (!evidence) return setError("Enter an explanation.");
        if (retry.current?.evidence !== evidence)
            retry.current = { action: n.id, op: crypto.randomUUID(), evidence };
        pending.current = true;
        setBusy(true);
        setError("");
        try {
            await safety(append ? "evidence" : "appeal", retry.current);
            refresh();
        } catch (err) {
            setError(
                err.response?.data?.err ||
                    "Could not confirm. Retry with the same text.",
            );
            pending.current = false;
            setBusy(false);
        }
    }
    return (
        <article className="grid gap-2 border-t border-current/20 py-4 break-words">
            <h3 className="font-bold capitalize">
                {n.operation} · {n.scope}
            </h3>
            <small>
                Action {n.id} · Reference {n.target}
            </small>
            <p>
                {n.policy} · {n.reason} · {n.explanation}
            </p>
            <p>
                Effective {local(n.effective || n.created)}{" "}
                {n.ends && "until " + local(n.ends)}
            </p>
            <p>
                {n.outcome === "open" && left <= 0
                    ? "Appeal window closed"
                    : wording[n.outcome]}
            </p>
            {n.appeal_until && (
                <p>
                    Appeal deadline {local(n.appeal_until)}{" "}
                    {left > 0 &&
                        n.appeal &&
                        " · " +
                            Math.ceil(left / 60000).toLocaleString() +
                            " minutes remaining"}
                </p>
            )}
            {(append || (n.appeal && left > 0)) && (
                <details>
                    <summary>
                        {append ? "Add evidence" : "Appeal this action"}
                    </summary>
                    <form onSubmit={submit} className="grid gap-3 py-3">
                        <label>
                            {append
                                ? "Additional evidence"
                                : "Explanation and optional evidence"}{" "}
                            (up to 2,000 characters)
                            <textarea
                                name="explanation"
                                required
                                maxLength={2000}
                                disabled={busy}
                                className="block w-full min-h-28 rounded border p-2"
                            />
                        </label>
                        <label>
                            <input type="checkbox" required />{" "}
                            {append
                                ? "I confirm this additional evidence."
                                : "I understand I can submit only one appeal for this action."}
                        </label>
                        {error && <p role="alert">{error}</p>}
                        <button disabled={busy} className="rounded border p-2">
                            {busy
                                ? "Submitting…"
                                : append
                                  ? "Send evidence"
                                  : "Confirm appeal"}
                        </button>
                    </form>
                </details>
            )}
        </article>
    );
}
export default function Status({ limited }) {
    const [rows, set] = useState(null),
        [page, go] = useState([]),
        [error, fail] = useState(false),
        [tick, reload] = useState(0),
        [now, time] = useState(Date.now);
    const refresh = () => reload((t) => t + 1);
    useEffect(() => {
        const timer = setInterval(() => time(Date.now()), 15000);
        return () => clearInterval(timer);
    }, []);
    useEffect(() => {
        const ctrl = new AbortController();
        safety("notices", { before: page.at(-1) }, ctrl.signal)
            .then((data) => {
                if (!ctrl.signal.aborted) {
                    set(data);
                    fail(false);
                }
            })
            .catch(() => {
                if (!ctrl.signal.aborted) fail(true);
            });
        return () => ctrl.abort();
    }, [page, tick]);
    return (
        <section className="cc-card grid gap-3 text-skin-text">
            <h2 className="text-xl font-bold">Account status</h2>
            {limited ? (
                <p>
                    Your account is restricted. You can still review notices,
                    appeal and manage privacy and sessions.
                </p>
            ) : (
                <>
                    <VerificationRequest key={tick} refresh={refresh} />
                    <div>
                        <ReportButton kind="site" />
                    </div>
                </>
            )}
            <button className="justify-self-start underline" onClick={refresh}>
                Refresh notices
            </button>
            {error ? (
                <p role="alert">Notices unavailable. Please retry.</p>
            ) : !rows ? (
                <p role="status">Loading notices…</p>
            ) : rows.length ? (
                rows.map((n) => (
                    <Notice
                        key={n.id + n.outcome}
                        item={n}
                        now={now}
                        refresh={refresh}
                    />
                ))
            ) : (
                <p>No notices.</p>
            )}
            {page.length > 0 && (
                <button onClick={() => go(page.slice(0, -1))}>Newer</button>
            )}
            {rows?.length === 40 && (
                <button onClick={() => go([...page, rows.at(-1).seq])}>
                    Older
                </button>
            )}
        </section>
    );
}
