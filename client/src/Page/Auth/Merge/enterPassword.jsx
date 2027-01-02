import { useState } from "react";
import { Submit, PasswordField } from "../AuthFields";
import { useAccountForm } from "../useAccountForm";

export default function Password({ profile }) {
    const { error, busy, submit } = useAccountForm();
    const [show, toggle] = useState(false);
    return (
        <form
            className="auth-form"
            onSubmit={submit(async (request, values) => {
                const result = await request("auth/verifyPassword", values);
                if (result.pass || result.twoFactorRequired) window.location.replace("/");
            })}
        >
            <header>
                <h1>Confirm your password</h1>
                <p>
                    Enter your EchoNexy password to link {profile.provider} to @{profile.username}.
                </p>
            </header>
            <PasswordField
                id="pwd"
                name="password"
                autoComplete="current-password"
                type={show ? "text" : "password"}
                toggle={() => toggle(!show)}
            />
            {error && <p role="alert">{error}</p>}
            <Submit disabled={busy} busy={busy && "Verifying…"}>
                Link account
            </Submit>
        </form>
    );
}
