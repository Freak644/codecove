import { useEffect, useRef, useState } from "react";
import { KeyRound, LockKeyhole, Mail, X } from "lucide-react";
import { save } from "../userProfile/profileData";
import { isSignupEmail, signupEmailError } from "../../../../server/shared/signupEmail";
import { sessionFetch } from "../../lib/session";
import { codeResponse } from "../../lib/emailCode";
import EmailVerification from "../../GlobalComponent/EmailVerification/EmailVerification";

async function write(path, method, body, signal) {
    const response = await sessionFetch("/myServer/writeUser/"+path, {
        method, signal, headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
    });
    return codeResponse(response);
}

export default function VerifyDialog({user, action, close, done}) {
    const dialog = useRef();
    const password = useRef();
    const [method, setMethod] = useState(user.hasPassword ? "password" : "otp");
    const [email,setEmail] = useState("");
    const [currentCode,setCurrentCode] = useState("");
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState("");
    const changing = action.path === "email";
    const passwordOnly = !changing && method === "password";
    const collectCurrent = changing && method === "otp" && !currentCode;
    const newInbox = changing && !collectCurrent;
    useEffect(() => {
        const el = dialog.current;
        el.showModal();
        return () => el.close();
    }, []);

    async function send(signal) {
        if (changing && !isSignupEmail(email)) throw new Error(signupEmailError);
        const result = await write("settingsCode","POST",newInbox ? {newEmail:email} : {},signal);
        if (result.sent !== true) throw new Error("Could not send the code.");
        return result;
    }
    // The API consumes both proofs in one mutation. Collecting a code alone
    // must never submit an action or display a verified badge.
    async function verify(code, signal) {
        const proof = method === "password" ? {password:password.current.value} : {otp:currentCode || code};
        const replacement = changing ? {newEmail:email,newCode:code} : {};
        const result = await write(action.path,action.method || "PATCH",
            {...action.body,...proof,...replacement}, signal);
        const confirmed = changing ? result.email === email :
            action.path === "endSession" ? result.ended === true :
            action.path === "profileDetails" ? ["bio","location","website"].every(key => key in result) :
            result.saved === true;
        if (!confirmed) throw new Error("The change was not confirmed.");
        return result;
    }
    async function submitPassword(event) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            done(await save(action.path,action.method || "PATCH",{...action.body,password:password.current.value}));
        } catch (err) { setError(err.message); setBusy(false); }
    }
    function form({send:submit,disabled=false,label,sending=false}={}) {
        const locked = busy || sending;
        return <form onSubmit={passwordOnly ? submitPassword : submit}>
            {changing && <label>New email address<input type="email" required maxLength={100}
                readOnly={locked || !!currentCode} name="newEmail" value={email}
                onChange={e=>setEmail(e.target.value.trim())} placeholder="you@outlook.com"/></label>}
            {!currentCode && <>
                <p>Confirm your identity to apply this change.</p>
                {!!user.hasPassword && <div className="cc-pills">
                    <button type="button" disabled={locked} aria-pressed={method==="password"}
                        onClick={()=>{setError("");setMethod("password");}}><KeyRound/> Password</button>
                    <button type="button" disabled={locked} aria-pressed={method==="otp"}
                        onClick={()=>{setError("");setMethod("otp");}}><Mail/> Email code</button>
                </div>}
                {method==="password" && <label>Current password<input required name="password" ref={password}
                    type="password" readOnly={locked} autoComplete="current-password"/></label>}
            </>}
            {!passwordOnly && <p>{newInbox ? "Send a code to your new inbox." :
                "Current inbox · "+user.email}{collectCurrent && " You’ll also need a code from the new address."}</p>}
            {error && <p role="alert">{error}</p>}
            <button disabled={busy || disabled} className="cc-primary">
                {passwordOnly ? busy ? "Please wait…" : "Verify and confirm" : label || "Send code"}
            </button>
            {currentCode && <button type="button" disabled={locked} onClick={()=>setCurrentCode("")}>Start over</button>}
        </form>;
    }
    return <dialog ref={dialog} className="cc-dialog my-scroll-visible" aria-labelledby="cc-confirm"
        onCancel={event=>{event.preventDefault(); if(!busy) close();}}>
        <div className="cc-line mb-4"><LockKeyhole className="cc-accent"/><h2 id="cc-confirm">{action.title}</h2>
            <button type="button" className="cc-plain" aria-label="Cancel" disabled={busy} onClick={close}><X/></button>
        </div>
        {passwordOnly ? form() : <EmailVerification key={method+(newInbox ? "-new" : "-current")}
            purpose={newInbox ? "change-email" : "confirm-identity"} email={newInbox ? email : user.email}
            onSend={send} onResend={send} onVerify={verify} onSuccess={done} autoVerify={false}
            buttonClass="cc-primary" submitLabel={collectCurrent ? "Continue" : "Verify and confirm"}
            onCollect={collectCurrent ? setCurrentCode : undefined}
            onChangeEmail={()=>setCurrentCode("")} changeLabel={currentCode ? "Start over" : "Back"}>
            {form}
        </EmailVerification>}
    </dialog>;
}
