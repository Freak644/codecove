import { useState } from "react";
import { ArrowLeft, Mail, UserRound } from "lucide-react";
import FaceToggle from "../../lib/tabToggle";
import { Field, Submit } from "./AuthFields";
import { useAccountForm } from "./useAccountForm";

export default function ForgotEl() {
    const setTab = FaceToggle((state) => state.setTab);
    const { busy, error, submit } = useAccountForm();
    const [account, setAccount] = useState(null);
    const [sent, finish] = useState(false);
    const login = () => {
        setAccount(null);
        finish(false);
        setTab("front");
    };
    return (
        <form
            className="auth-form"
            onSubmit={submit(async (request, fields) => {
                if (sent) return login();
                const Email = account?.Email || fields.Email.trim();
                const result = await request("email/ForgotPassword", {
                    Email,
                    e_mail: fields.e_mail?.trim(),
                });
                if (result.find) setAccount({ ...result, Email });
                else if (result.pass) finish(true);
            })}
        >
            <header>
                <h1>{sent ? "Check your email" : account ? "Confirm your account" : "Forgot password?"}</h1>
                <p>
                    {sent
                        ? "Open the reset link sent to " + account.mail + ". It expires in 10 minutes."
                        : account
                          ? "Confirm your " +
                            account.find.toLowerCase() +
                            " to send a reset link to " +
                            account.mail +
                            "."
                          : "Enter your email or username to find your account."}
                </p>
            </header>
            {!sent &&
                (account ? (
                    <Field
                        key="confirm"
                        id="e_mail"
                        autoFocus
                        label={account.find}
                        icon={account.find === "Email" ? Mail : UserRound}
                        type={account.find === "Email" ? "email" : "text"}
                        placeholder={"Enter your " + account.find.toLowerCase()}
                    />
                ) : (
                    <Field
                        key="find"
                        id="USEmail"
                        name="Email"
                        label="Email or username"
                        icon={UserRound}
                        autoComplete="username"
                        placeholder="Email or username"
                    />
                ))}
            {error && <p role="alert">{error}</p>}
            <Submit disabled={busy} busy={busy && "Please wait…"}>
                {sent ? "Back to login" : account ? "Send reset link" : "Find account"}
            </Submit>
            {!sent && (
                <button
                    type="button"
                    className="auth-link"
                    disabled={busy}
                    onClick={account ? () => setAccount(null) : login}
                >
                    <ArrowLeft />
                    {account ? "Try another account" : "Back to login"}
                </button>
            )}
        </form>
    );
}
