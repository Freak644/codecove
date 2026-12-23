import { useEffect, useRef, useState } from "react";
import { KeyRound, LockKeyhole, Mail, X } from "lucide-react";
import { save } from "../userProfile/profileData";
import { isSignupEmail, signupEmailError } from "../../../../server/shared/signupEmail";

export default function VerifyDialog({user, action, close, done}) {
    const dialog = useRef();
    const [method, setMethod] = useState(user.hasPassword ? "password" : "otp");
    const [email,setEmail] = useState("");
    const [sent,setSent] = useState({});
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState("");
    const changing = action.path === "email";
    useEffect(() => {
        const el = dialog.current;
        el.showModal();
        return () => el.close();
    }, []);
    async function send(field) {
        if (field === "newCode" && !isSignupEmail(email)) return setError(signupEmailError);
        setBusy(true);
        setError("");
        try {
            await save("settingsCode","POST",field === "newCode" ? {newEmail:email} : {});
            setSent(prev=>({...prev,[field]:true}));
        } catch (err) { setError(err.message); }
        finally { setBusy(false); }
    }
    async function submit(event) {
        event.preventDefault();
        if (busy) return;
        const fields=Object.fromEntries(new FormData(event.currentTarget));
        setBusy(true);
        setError("");
        try {
            const result = await save(action.path,action.method || "PATCH",{...action.body,...fields});
            done(result);
        } catch (err) { setError(err.message); setBusy(false); }
    }
    function code(field,label) {
        return <label>{label}
            <span className="cc-line">
                <input required name={field} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6-digit code" autoComplete="one-time-code"/>
                <button type="button" disabled={busy} onClick={()=>send(field)}>{sent[field] ? "Resend" : "Send code"}</button>
            </span>
            {sent[field] && <small role="status">Code sent. It expires in five minutes.</small>}
        </label>;
    }
    return <dialog ref={dialog} className="cc-dialog" aria-labelledby="cc-confirm" onCancel={e=>{e.preventDefault(); if(!busy) close();}}>
        <form onSubmit={submit}>
            <div className="cc-line"><LockKeyhole className="cc-accent"/><h2 id="cc-confirm">{action.title}</h2>
                <button type="button" className="cc-plain" aria-label="Cancel" disabled={busy} onClick={close}><X/></button></div>
            {changing && <>
                <label>New email address<input type="email" required maxLength={100} name="newEmail" value={email}
                    onChange={e=>{setEmail(e.target.value.trim()); setSent({...sent,newCode:false});}} placeholder="you@outlook.com"/></label>
                {code("newCode","Code from your new inbox")}
            </>}
            <p>Confirm your identity to apply this change.</p>
            {!!user.hasPassword && <div className="cc-pills">
                <button type="button" aria-pressed={method==="password"} onClick={()=>setMethod("password")}><KeyRound/> Password</button>
                <button type="button" aria-pressed={method==="otp"} onClick={()=>setMethod("otp")}><Mail/> Email code</button>
            </div>}
            {method==="password" ? <label>Current password<input required name="password" type="password" autoComplete="current-password"/></label>
                : code("otp","Current inbox · " + user.email)}
            {error && <p role="alert">{error}</p>}
            <button disabled={busy} className="cc-primary">{busy ? "Please wait…" : "Verify and confirm"}</button>
        </form>
    </dialog>;
}
