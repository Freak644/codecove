import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Copy, Eye, EyeOff, KeyRound, Mail, ShieldCheck } from "lucide-react";
import EmailVerification from "../../GlobalComponent/EmailVerification/EmailVerification";
import AuthenticatorCode from "../../GlobalComponent/AuthenticatorCode";
import { sessionFetch } from "../../lib/session";
import { codeResponse } from "../../lib/emailCode";
import "./twoFactor.css";

async function post(path, body, signal) {
    return codeResponse(await sessionFetch("/myServer/writeUser/"+path,{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal
    }));
}

function Identity({user,disable,next,cancel}) {
    const [method,setMethod] = useState(user.hasPassword ? "password" : "email");
    const [visible,setVisible] = useState(false);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState("");
    const password = useRef();
    const mail = user.email.replace(/^(.).*@/,"$1•••@");
    const start = (proof,signal) => post("twoFactor/start",{...proof,action:disable?"disable":"enable"},signal);
    const send = signal => post("settingsCode",{},signal);
    async function submit(event) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        try { next(await start({password:password.current.value})); }
        catch (err) { setError(err.message); setBusy(false); }
    }
    function form({send:sendEmail,disabled,label,sending}={}) {
        const locked = busy || disabled;
        return <form className="tf-form" onSubmit={method==="email"?sendEmail:submit}>
            <div className="tf-title"><ShieldCheck/><div>
                <h2>Verify your identity</h2>
                <p>Confirm it’s you before {disable?"turning off":"setting up"} two-factor authentication.</p>
            </div></div>
            <div className="tf-methods" role="group" aria-label="Verification method">
                {[["password",KeyRound,"Password","Use your current password"],["email",Mail,"Email OTP","Send a code to "+mail]]
                    .map(([id,Icon,title,description])=>id==="password" && !user.hasPassword ? null :
                        <button key={id} type="button" disabled={busy || sending}
                            aria-pressed={method===id} onClick={()=>{setError("");setVisible(false);setMethod(id);}}>
                            <Icon/><span><strong>{title}</strong><small>{description}</small></span><i/>
                        </button>)}
            </div>
            {method==="password" && <div>
                <label>Current password
                    <input ref={password} type={visible?"text":"password"} required maxLength={256} autoComplete="current-password"/>
                    <button type="button" aria-label={visible?"Hide password":"Show password"} className="tf-eye"
                        onClick={()=>setVisible(!visible)}>{visible?<EyeOff/>:<Eye/>}</button>
                </label>
                <button className="tf-link" type="button" onClick={()=>{setMethod("email");setError("");}}>Forgot password? Use email OTP</button>
            </div>}
            {error && <p role="alert">{error}</p>}
            <div className="tf-buttons">
                <button type="button" disabled={busy} onClick={cancel}>Cancel</button>
                <button type="submit" className="cc-primary" disabled={locked}>
                    {busy?"Verifying…":label || (method==="email"?"Send code":"Verify and continue")} <ArrowRight/>
                </button>
            </div>
        </form>;
    }
    return <section className="cc-card">{method==="password"?form():
        <EmailVerification purpose="two-factor" email={mail} onSend={send} onResend={send}
            onVerify={(otp,signal)=>start({otp},signal)} onSuccess={next} onChangeEmail={()=>setMethod(user.hasPassword?"password":"email")}
            onCancel={cancel} changeLabel="Back" buttonClass="cc-primary">{form}</EmailVerification>}
    </section>;
}

function CopyButton({text}) {
    const [status,setStatus] = useState("Copy");
    return <button type="button" className="cc-primary" onClick={async ()=>{
        try { await navigator.clipboard.writeText(text); setStatus("Copied"); }
        catch { setStatus("Select manually"); }
    }}><Copy/><span aria-live="polite">{status}</span></button>;
}

function Confirm({pending,back,done}) {
    const [code,setCode] = useState("");
    const [recovery,setRecovery] = useState(false);
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState("");
    const {id,secret,qr,disable} = pending;
    async function finish(event) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            const result = await post("twoFactor/finish",{id,code});
            if (result.enabled !== !disable) throw new Error("Could not confirm the change.");
            done(result);
        } catch (err) { setError(err.message); setCode(""); setBusy(false); }
    }
    return <form className="cc-card" onSubmit={finish}>
        <h2>{disable?"Turn off two-factor authentication":"Set up your authenticator"}</h2>
        {!disable && <div className="tf-pair">
            <img src={qr} alt="Scan in your authenticator app" width="220" height="220"/>
            <div><h3>Scan the QR code</h3>
                <p>Open your authenticator app and scan the code.</p>
                <h3>Or enter this setup key</h3>
                <div className="tf-key"><code>{secret.match(/.{1,4}/g).join(" ")}</code><CopyButton text={secret}/></div>
                <p>Choose Time based if prompted.</p>
            </div>
        </div>}
        <div className="tf-confirm">
            <h3>{recovery?"Enter a recovery code":"Enter the 6-digit code"}</h3>
            <p>{recovery?"Use an unused code you saved during setup.":"Use the current code from your authenticator app."}</p>
            <AuthenticatorCode key={String(recovery)} value={code} onChange={setCode} disabled={busy} recovery={recovery}/>
            {disable && <button type="button" disabled={busy} className="tf-link"
                onClick={()=>{setRecovery(!recovery);setCode("");setError("");}}>
                {recovery?"Use authenticator app":"Use a recovery code"}
            </button>}
        </div>
        <p>Other sessions will be signed out. {disable?"Remembered browsers will be cleared.":pending.canRemember && "This browser can sign in with an app code after session expiry for up to 30 days."}</p>
        {error && <p role="alert">{error}</p>}
        <div className="tf-buttons tf-between">
            <button type="button" disabled={busy} onClick={back}>Back</button>
            <button type="submit" className="cc-primary" disabled={busy || code.length!==(recovery?24:6)}>
                {busy?"Verifying…":disable?"Verify and disable 2FA":"Verify and enable 2FA"}
            </button>
        </div>
    </form>;
}

export default function TwoFactor({user,onChange}) {
    const navigate = useNavigate();
    const [pending,setPending] = useState(null);
    const [codes,setCodes] = useState(null);
    const [notice,setNotice] = useState("");
    const [editing,setEditing] = useState(!user.twoFactorEnabled);
    const enabled = Boolean(user.twoFactorEnabled);
    useEffect(()=>{
        if (!pending) return;
        const timer = setTimeout(()=>{
            setPending(null);
            setNotice("Setup expired. Verify your identity again.");
        },pending.expiresIn*1000);
        return ()=>clearTimeout(timer);
    },[pending]);
    function done({enabled,recoveryCodes}) {
        setPending(null);
        setEditing(false);
        setNotice(enabled?"Two-factor authentication is on.":"Two-factor authentication is off.");
        setCodes(enabled ? recoveryCodes : null);
        onChange(enabled);
    }
    return <div className="tf-security">
        <h2 className="tf-heading">Two-factor authentication</h2>
        {notice && <p role="status">{notice}</p>}
        {editing ? <>
            <ol className="tf-steps" aria-label="Two-factor setup">
                <li aria-current={!pending?"step":undefined}><b>{pending?<Check/>:1}</b>Verify identity</li>
                <li aria-current={pending?"step":undefined}><b>2</b>{enabled?"Disable authenticator":"Set up authenticator"}</li>
            </ol>
            {pending ? <Confirm pending={pending} done={done} back={()=>{
                setPending(null);
                post("twoFactor/cancel",{id:pending.id}).catch(()=>{});
            }}/> : <Identity user={user} disable={enabled} next={data=>{setPending(data);setNotice("");}}
                cancel={()=>enabled?setEditing(false):navigate("?tab=profile")}/>}
        </> : codes ? <section className="cc-card">
            <h2><ShieldCheck/>Save your recovery codes</h2>
            <p>Store these somewhere safe, separate from your phone. Each works once after your password or social sign-in. These codes won’t be shown again.</p>
            <div className="tf-codes">{codes.map((code,i)=><code key={i}>{code}</code>)}</div>
            <div className="tf-buttons"><CopyButton text={codes.join("\n")}/><button onClick={()=>setCodes(null)}>I’ve saved my codes</button></div>
        </section> : <section className="cc-card">
            <h2><ShieldCheck/>Authenticator app · {enabled?"Enabled":"Disabled"}</h2>
            <p>{enabled?"Use your app to confirm sign-ins. Manage remembered browsers in Sessions.":"Add a second verification step to sign-in."}</p>
            <div className="tf-buttons"><Link to="?tab=sessions">Sessions</Link>
                <button onClick={()=>{setEditing(true);setNotice("");}}>{enabled?"Disable 2FA":"Set up 2FA"}</button>
            </div>
        </section>}
    </div>;
}
