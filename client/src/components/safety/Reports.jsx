import { useEffect, useRef, useState } from "react";
import { report, safety } from "./api";
import { UnivuUserInfo } from "../../lib/basicUserinfo";

const reasons = [
    "spam",
    "harassment",
    "hate",
    "violence",
    "sexual_content",
    "privacy",
    "other",
];
export function ReportButton({ kind, target, children }) {
    return (
        <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => report(kind, target)}
        >
            {children || "Report " + kind}
        </button>
    );
}
export default function Reports() {
    const [item, open] = useState();
    useEffect(() => {
        function show({ detail }) {
            open((current) => current || detail);
        }
        window.addEventListener("open-report", show);
        return () => window.removeEventListener("open-report", show);
    }, []);
    return item && <Form {...item} close={() => open(null)} />;
}
function Form({ kind, target, close }) {
    const dialog = useRef(null),
        pending = useRef(false),
        retry = useRef();
    const uid = UnivuUserInfo((s) => s.userInfo.user_id);
    const [reason, choose] = useState("other"),
        [details, set] = useState(""),
        [busy, wait] = useState(false),
        [error, fail] = useState(""),
        [receipt, done] = useState(null);
    const issue = kind === "site",
        verification = kind === "verification";
    useEffect(() => {
        const el = dialog.current;
        el.showModal();
        return () => el.close();
    }, []);
    async function submit(e) {
        e.preventDefault();
        if (pending.current) return;
        pending.current = true;
        wait(true);
        fail("");
        try {
            if (receipt) {
                done({
                    ...receipt,
                    ...(await safety("status", { ref: receipt.ref })),
                });
                return;
            }
            const payload = {
                kind: issue && reason === "security" ? "security" : kind,
                target: verification ? undefined : target || uid,
                reason: issue ? "other" : reason,
                details: details.trim(),
            };
            const key = JSON.stringify(payload);
            if (retry.current?.key !== key)
                retry.current = { key, requestId: crypto.randomUUID() };
            if (kind === "group") {
                const { chat } = await import("../../Page/ChatElemets/chatApi");
                await chat("rooms/" + target + "/report");
            }
            const result = await safety("submit", {
                ...payload,
                requestId: retry.current.requestId,
            });
            done(result);
            if (verification)
                window.dispatchEvent(new Event("verification-submitted"));
        } catch (err) {
            fail(
                (verification &&
                    err.response?.status === 403 &&
                    err.response.data?.err) ||
                    {
                        403: "You cannot report this item.",
                        404: "This item is no longer available.",
                        429: "Too many reports. Try again later.",
                        400: "Please check your report details.",
                    }[err.response?.status] ||
                    "Could not confirm submission. Please retry.",
            );
        } finally {
            pending.current = false;
            wait(false);
        }
    }
    return (
        <dialog
            ref={dialog}
            aria-labelledby="report-title"
            onCancel={close}
            className="my-scroll-visible m-auto w-[min(92vw,28rem)] rounded-xl border border-current/30 bg-skin-bg p-5 text-skin-text backdrop:bg-black/60"
        >
            <form onSubmit={submit} className="grid gap-4" aria-busy={busy}>
                <h2 className="text-xl font-semibold" id="report-title">
                    {verification
                        ? "Request verification"
                        : issue
                          ? "Report a site issue"
                          : "Report " + kind}
                </h2>
                {receipt ? (
                    <div role="status" className="break-all">
                        <p>
                            {receipt.duplicate
                                ? "Already received"
                                : "Submission received"}
                        </p>
                        <p>Reference {receipt.ref}</p>
                        <p>{receipt.status?.replaceAll("_", " ")}</p>
                    </div>
                ) : (
                    <>
                        {verification && (
                            <p>
                                A reviewer will see your profile, follower
                                count, 2FA status and excerpts from up to five
                                recent public comments, three posts and three
                                projects. Approval is manual. Misconduct can
                                lead to removal of the badge.
                            </p>
                        )}
                        {!verification && (
                            <label>
                                Category
                                <select
                                    className="block w-full rounded border bg-skin-bg p-2"
                                    value={reason}
                                    onChange={(e) => choose(e.target.value)}
                                    disabled={busy}
                                >
                                    {(issue
                                        ? ["other", "security"]
                                        : reasons
                                    ).map((v) => (
                                        <option key={v} value={v}>
                                            {v === "security"
                                                ? "Confidential security issue"
                                                : v.replaceAll("_", " ")}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}
                        <label>
                            {verification
                                ? "Why should this account be verified?"
                                : issue
                                  ? "Describe the issue"
                                  : "Additional details (optional)"}
                            <textarea
                                className="block min-h-28 w-full rounded border p-2"
                                value={details}
                                disabled={busy}
                                onChange={(e) => set(e.target.value)}
                                maxLength={500}
                                required={issue || verification}
                            />
                        </label>
                        <small>
                            Text only. Leave out passwords, private messages and
                            sensitive documents.
                        </small>
                    </>
                )}
                {error && <p role="alert">{error}</p>}
                <div className="flex justify-between gap-2">
                    <button type="button" onClick={close}>
                        {receipt ? "Close" : "Cancel"}
                    </button>
                    <button
                        className="rounded border px-3 py-2"
                        disabled={
                            busy ||
                            (verification && !receipt && !details.trim())
                        }
                    >
                        {busy
                            ? "Please wait…"
                            : receipt
                              ? "Check status"
                              : verification
                                ? "Submit request"
                                : "Submit report"}
                    </button>
                </div>
            </form>
        </dialog>
    );
}
