import { session } from "../../lib/session";
import { useState } from "react";
import { Submit } from "./AuthFields";
import { motion as Motion, useReducedMotion } from "framer-motion";
import { ShieldCheck, ArrowLeft } from "lucide-react";
import AuthenticatorCode from "../../GlobalComponent/AuthenticatorCode";
import { authResult } from "../../lib/authResponse";

export default function FactorLogin({mode,onBack}) {
    const [code,setCode] = useState("");
    const [recovery,setRecovery] = useState(false);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState("");
    const returning = mode === "return";

    async function submit(event) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            const response = await fetch("/myServer/auth/twoFactor",{
                method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code,mode})
            });
            const result = await authResult(response);
            if (!response.ok || result.pass !== "Login") throw new Error(result.err || "Sign in again.");
            await session.signedIn();
        } catch (err) {
            setError(err.message);
            setCode("");
            setBusy(false);
        }
    }
    async function back() {
        setBusy(true);
        try {
            if (!returning) await fetch("/myServer/auth/twoFactor/cancel",{method:"POST"});
        } catch {
            setError("Could not cancel sign-in. Try again.");
            setBusy(false);
            return;
        }
        onBack();
    }
    const reduced = useReducedMotion();
    return <Motion.form className="auth-form auth-factor" onSubmit={submit}
        initial={reduced ? false : {opacity:0,y:16}} animate={{opacity:1,y:0}}>

            <header><ShieldCheck/>
            <h1>{returning ? "Welcome back" : "Two-factor authentication"}</h1>
            <p>{recovery ? "Enter one of your unused recovery codes." :
                (returning ? "We recognize this browser. " : "")+"Enter the 6-digit code from your authenticator app."}</p></header>
            <AuthenticatorCode key={String(recovery)} value={code} onChange={setCode} disabled={busy} recovery={recovery}/>
            {error && <p role="alert">{error}</p>}
            <Submit disabled={busy || code.length !== (recovery?24:6)} busy={busy && "Please wait…"}>Verify and sign in</Submit>
            {!returning && <button type="button" className="auth-link" disabled={busy}
                onClick={()=>{setRecovery(!recovery);setCode("");setError("");}}>
                {recovery ? "Use authenticator app" : "Use a recovery code"}
            </button>}
            <button type="button" className="auth-link" onClick={back} disabled={busy}>
                {returning ? "Sign in with a password or another account" : "Back to login"}
            </button>
    </Motion.form>;
}
