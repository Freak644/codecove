import { useState } from "react";
import { useParams } from "react-router-dom";
import { passwordError, passwordLengthHint } from "../../../../../server/shared/passwordPolicy.js";
import { PasswordField, Submit } from "../AuthFields";
import { useAccountForm } from "../useAccountForm";

export default function ChangePassword() {
    const { token } = useParams();
    const { busy, error, submit } = useAccountForm();
    const [show, toggle] = useState({});
    const [done, set] = useState(false);
    if (done)
        return (
            <div className="auth-form">
                <h1>Password updated</h1>
                <a href="/" className="btn auth-primary">
                    Log in
                </a>
            </div>
        );
    return (
        <form
            className="auth-form"
            onSubmit={submit(async (request, { pass, conPass }) => {
                const problem = passwordError(pass);
                if (problem) throw Error(problem);
                if (pass !== conPass) throw Error("The passwords don’t match.");
                await request("user/ForgotPassword/reset", { pass, conPass, token }, "PATCH");
                set(true);
            })}
        >
            <header>
                <h1>Reset password</h1>
                <p>{passwordLengthHint}</p>
            </header>
            {["pass", "conPass"].map((id, i) => (
                <PasswordField
                    key={id}
                    id={id}
                    name={id}
                    autoComplete="new-password"
                    label={i ? "Confirm password" : "New password"}
                    placeholder={i ? "Repeat your password" : "Choose a password"}
                    type={show[id] ? "text" : "password"}
                    toggle={() => toggle({ ...show, [id]: !show[id] })}
                />
            ))}
            {error && <p role="alert">{error}</p>}
            <Submit disabled={busy} busy={busy && "Updating…"}>
                Update password
            </Submit>
        </form>
    );
}
