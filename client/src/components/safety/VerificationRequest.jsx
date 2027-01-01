import { useEffect, useState } from "react";
import { BadgeCheck } from "lucide-react";
import { safety } from "./api";
import { ReportButton } from "./Reports";

export default function VerificationRequest({ refresh }) {
    const [status, setStatus] = useState(null);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        safety("verification", {}, signal).then(
            (data) => {
                if (!signal.aborted) setStatus(data);
            },
            () => {
                if (!signal.aborted) setStatus({ error: true });
            },
        );
        function submitted() {
            setStatus({ pending: true });
        }
        window.addEventListener("verification-submitted", submitted, {
            signal,
        });
        return () => controller.abort();
    }, []);

    return (
        <section className="grid gap-2 rounded-xl border border-current/20 p-4">
            <h3 className="flex items-center gap-2 font-semibold">
                <BadgeCheck size={19} aria-hidden="true" /> Verified badge
            </h3>
            {!status ? (
                <p role="status">Checking eligibility…</p>
            ) : status.error ? (
                <p role="alert">
                    Couldn’t check eligibility.{" "}
                    <button onClick={refresh}>Retry</button>
                </p>
            ) : status.verified ? (
                <p>Your account is verified.</p>
            ) : status.pending ? (
                <p role="status">
                    Request received. Check your notices for a decision.
                </p>
            ) : (
                <>
                    <p>
                        {status.followers.toLocaleString()} followers ·{" "}
                        {status.minimum.toLocaleString()} required
                    </p>
                    <p>
                        Two-factor authentication ·{" "}
                        {status.twoFactor ? (
                            "Enabled"
                        ) : (
                            <a className="underline" href="?tab=security">
                                Enable in Security
                            </a>
                        )}
                    </p>
                    {status.eligible ? (
                        <div className="justify-self-start rounded-lg border border-current/30 px-3 py-2">
                            <ReportButton kind="verification">
                                Request verification
                            </ReportButton>
                        </div>
                    ) : (
                        <p>
                            Both requirements must be met before you can apply.
                        </p>
                    )}
                </>
            )}
        </section>
    );
}
