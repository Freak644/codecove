import { useState } from "react";
import { Submit } from "../AuthFields";
import { useAccountForm } from "../useAccountForm";

export default function SendLink({ profile }) {
    const { error, busy, submit } = useAccountForm();
    const [sent, finish] = useState(false);
    return (
        <form
            className="auth-form"
            onSubmit={submit(async (request) => {
                await request("email/sendMergeMail", undefined, "POST");
                finish(true);
            })}
        >
            <header>
                <h1>{sent ? "Check your email" : "Confirm your email"}</h1>
                <p>
                    {sent
                        ? "Open the link in this browser to finish linking your account."
                        : "We’ll send a confirmation link to your existing email."}
                </p>
            </header>
            <strong className="auth-summary">{profile.email}</strong>
            {error && <p role="alert">{error}</p>}
            {!sent && (
                <Submit disabled={busy} busy={busy && "Sending…"}>
                    Send confirmation link
                </Submit>
            )}
        </form>
    );
}
