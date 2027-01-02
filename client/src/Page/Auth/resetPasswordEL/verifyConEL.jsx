import { useParams } from "react-router-dom";
import { Mail, UserRound } from "lucide-react";
import { Field, Submit } from "../AuthFields";
import { useAccountForm } from "../useAccountForm";

export default function VerifyCon({ toggle }) {
    const { token } = useParams();
    const { submit, busy, error } = useAccountForm();
    return (
        <form
            className="auth-form"
            onSubmit={submit(async (request, values) => {
                await request("user/ForgotPassword/verify", { ...values, token });
                toggle("pass");
            })}
        >
            <header>
                <h1>Verify your account</h1>
                <p>Confirm the username and email linked to this reset request.</p>
            </header>
            <Field
                id="Username"
                label="Username"
                icon={UserRound}
                autoComplete="username"
                placeholder="Enter your username"
            />
            <Field
                id="Email"
                label="Email"
                icon={Mail}
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
            />
            {error && <p role="alert">{error}</p>}
            <Submit disabled={busy} busy={busy && "Verifying…"}>
                Continue
            </Submit>
            <a className="auth-link" href="/">
                Back to login
            </a>
        </form>
    );
}
