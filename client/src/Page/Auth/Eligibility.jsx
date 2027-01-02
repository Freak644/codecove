import { useEffect, useState } from "react";
import { CalendarDays, Mail } from "lucide-react";
import { ageBand, ageError } from "../../../../server/shared/age.js";
import { Field, Submit } from "./AuthFields";
import { useAccountForm } from "./useAccountForm";
import AccountPanel from "./AccountPanel";

export function AgeField({ readOnly }) {
    const [band, set] = useState(null);
    return (
        <div>
            <Field
                label="Age"
                id="age"
                icon={CalendarDays}
                inputMode="numeric"
                autoComplete="off"
                maxLength={3}
                pattern="[0-9]{1,3}"
                readOnly={readOnly}
                placeholder="Age in years"
                aria-describedby="age-hint"
                onChange={(e) => {
                    const next = ageBand(e.target.value);
                    e.target.setCustomValidity(next === "adult" || next === "teen" ? "" : ageError);
                    set(next);
                }}
            />
            <small id="age-hint" aria-live="polite">
                {band === "ineligible"
                    ? ageError
                    : band === "teen"
                      ? "You’ll need your parent or guardian’s email approval."
                      : "Private · Ages 16–17 need parent or guardian approval."}
            </small>
            <details className="age-notice">
                <summary>How we use your age</summary>
                We keep your age group private for eligibility, safety filters and recommendations. We don’t
                sell it to advertisers. Anyone can explore topics. Teen accounts have extra filters and are
                excluded from behavioural recommendations and training on activity or chat. Adults must opt in
                before these uses. Sexual content is prohibited for everyone.
            </details>
        </div>
    );
}

export function GuardianRequest({ onApproved, onBack }) {
    const { error, busy, submit } = useAccountForm();
    const [sent, set] = useState(false);
    return (
        <form
            className="auth-form"
            onSubmit={submit(async (request, fields) => {
                if (!sent) {
                    await request("email/guardian", fields);
                    set(true);
                    return;
                }
                const result = await request("email/guardianStatus");
                if (!result.approved)
                    throw Error("Still waiting for approval. Check again after they respond.");
                await onApproved(request);
            })}
        >
            <header>
                <h1>Guardian approval</h1>
                <p>
                    {sent
                        ? "Ask your parent or legal guardian to review the email now. Keep this page open and check back within 15 minutes."
                        : "At 16 or 17, you need a parent or legal guardian to approve your account. We’ll send them your username and a private review link."}
                </p>
            </header>
            {!sent && (
                <Field
                    label="Parent or guardian email"
                    icon={Mail}
                    type="email"
                    id="guardian"
                    maxLength={254}
                    autoComplete="off"
                    placeholder="Their email address"
                />
            )}
            {error && <p role="alert">{error}</p>}
            <Submit disabled={busy} busy={busy && "Please wait…"}>
                {sent ? "Check approval" : "Request approval"}
            </Submit>
            <button type="button" disabled={busy} className="auth-link" onClick={onBack}>
                Start over
            </button>
        </form>
    );
}

export function ProviderSignup() {
    const { error, busy, submit } = useAccountForm();
    const [guardian, set] = useState(false);
    const finish = async (request) => {
        await request("auth/finishProvider", undefined, "POST");
        window.location.replace("/");
    };
    return (
        <AccountPanel stage="signup" step={String(guardian)}>
            {guardian ? (
                <GuardianRequest onApproved={finish} onBack={() => window.location.replace("/")} />
            ) : (
                <form
                    className="auth-form"
                    onSubmit={submit(async (request, { age }) => {
                        if (!["adult", "teen"].includes(ageBand(age))) throw Error(ageError);
                        const result = await request("auth/providerAge", { age });
                        if (result.guardianRequired) set(true);
                        else await finish(request);
                    })}
                >
                    <h1>Complete signup</h1>
                    <AgeField readOnly={busy} />
                    {error && <p role="alert">{error}</p>}
                    <Submit disabled={busy} busy={busy && "Checking…"}>
                        Continue
                    </Submit>
                    <a className="auth-link" href="/">
                        Back to login
                    </a>
                </form>
            )}
        </AccountPanel>
    );
}

export function GuardianDecision() {
    const [token] = useState(() => location.hash.slice(1));
    useEffect(() => {
        window.history.replaceState(window.history.state, "", location.pathname);
    }, []);
    const [done, set] = useState("");
    const { error, busy, run } = useAccountForm();
    const decide = (decision) =>
        run(async (request) => {
            await request("email/guardianDecision", { token, decision });
            set(decision === "approve" ? "approved" : "declined");
        });
    return (
        <AccountPanel stage="guardian" step={done}>
            {done ? (
                <div className="auth-form" role="status">
                    <h1>Request {done}</h1>
                    <p>You can close this page.</p>
                </div>
            ) : (
                <form
                    className="auth-form"
                    onSubmit={(event) => {
                        event.preventDefault();
                        decide("approve");
                    }}
                >
                    <header>
                        <h1>Review signup</h1>
                        <p>
                            Only approve the username in your email if you recognise this request. EchoNexy
                            lets teens publish work, comment and message others.
                        </p>
                    </header>
                    <p>
                        We store the teen age group and approval time privately. Teen accounts have additional
                        filters, with no behavioural recommendations or training on activity or chat. Sexual
                        content is prohibited.
                    </p>
                    <label>
                        <input type="checkbox" required /> I am this teen’s parent or legal guardian and
                        consent to their registration.
                    </label>
                    {error && <p role="alert">{error}</p>}
                    <Submit disabled={busy || !token} busy={busy && "Saving…"}>
                        Approve registration
                    </Submit>
                    <button
                        type="button"
                        className="auth-link"
                        disabled={busy || !token}
                        onClick={() => decide("decline")}
                    >
                        Decline
                    </button>
                    {!token && <p role="alert">Open the link in the approval email to respond.</p>}
                </form>
            )}
        </AccountPanel>
    );
}
