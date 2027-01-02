import {AgeField,GuardianRequest} from "../Eligibility";
import {ageBand,ageError} from "../../../../../server/shared/age.js";
import { isSignupEmail, signupEmailError } from "../../../../../server/shared/signupEmail.js";
import { authResult } from "../../../lib/authResponse.js";
import EmailVerification from "../../../GlobalComponent/EmailVerification/EmailVerification";
import { codeResponse } from "../../../lib/emailCode";
import { useEffect, useRef, useState } from "react";
import FaceToggle, { toggleMini } from "../../../lib/tabToggle";
import verifyZu from "../../../lib/verifyZu";
import { Loader } from "../../../lib/loader";
import { UserRound, Mail, CircleCheck, CircleAlert } from "lucide-react";
import { Step, Submit } from "../AuthFields";
export default function UserNameEl() {
    const {setTab} = FaceToggle();
    const {codeSent, pending, emailStatus, email, Tusername, fname, resetSignup, editSignup, emailVerified, delayResend} = verifyZu();
    const isLoader = Loader(state => state.isTrue);
    const [username,setUsername] = useState(Tusername);
    const [guardian,setGuardian]=useState(false);
    const [lookup,setLookup] = useState(null);
    const {toggleMiniTab} = toggleMini();
    const addressField = useRef(null);
    const invalid = username.length > 0 && !/^[a-z0-9_]+$/.test(username);
    const checking = !pending && !invalid && username.length >= 6 && !(emailStatus && username === Tusername);
    const status = invalid ? "invalid" : !checking ? "" : lookup?.status || "checking";
    const warning = status === "invalid" || status === "taken";
    const messages = {
        invalid:"Use lowercase letters, numbers, and underscores only.",
        taken:"This username is already taken.",
        available:"Username available.",
        checking:"Checking username…",
        unknown:"Couldn’t check availability. Continue to try again.",
    };

    function changeUsername(value) {
        setUsername(value);
        setLookup(null);
    }

    const needsLookup = checking && !lookup;
    useEffect(()=>{
        if (!needsLookup) return;
        const controller = new AbortController();
        const {signal} = controller;
        const handler = setTimeout(async () => {
            try {
                const response = await fetch("/myServer/user/getUsername?username="+encodeURIComponent(username),
                    {signal,cache:"no-store"});
                const result = await authResult(response);
                if (signal.aborted) return;
                if (!response.ok || result.err || typeof result.avalable !== "boolean") {
                    setLookup({status:"unknown"});
                } else {
                    setLookup(result.avalable ? {status:"available"} : {
                        status:"taken", suggestions:result.suggestion || [],
                    });
                }
            } catch {
                if (!signal.aborted) setLookup({status:"unknown"});
            }
        },500);
        return () => {
            controller.abort();
            clearTimeout(handler);
        };
    },[username,needsLookup]);
    async function postCode(path, body, signal) {
        const response = await fetch("/myServer/email/" + path, {
            method:"POST", headers:{"Content-Type":"application/json"}, signal, body:JSON.stringify(body),
        });
        const result = await codeResponse(response);
        if (!result.pass) throw new Error("Could not confirm this request.");
        return result;
    }

    async function send(signal, form) {
        const details = form ? Object.fromEntries(new FormData(form)) : pending;
        const { username, name } = details;
        const address = details.email.trim();
        if (form && !["adult","teen"].includes(ageBand(details.age))) throw new Error(ageError);
        if (username.length < 6) throw new Error("Use at least six characters for your username.");
        if (warning) throw new Error(messages[status]);
        if (!isSignupEmail(address)) throw new Error(signupEmailError);
        const result = await postCode("sendVerifyEmail", {username,email:address,age:details.age}, signal).catch(error=>{
            if (!signal.aborted && /already taken/i.test(error.message)) setLookup({status:"taken"});
            throw error;
        });
        if (signal.aborted) return;
        codeSent({name,username,email:address}, result);
        return verifyZu.getState().pending;
    }
    function verified(result) {
        if(result?.guardianRequired){editSignup();setGuardian(true);return;}
        emailVerified();
        toggleMiniTab("pass");
    }

    if(guardian) return <GuardianRequest onBack={()=>setGuardian(false)} onApproved={()=>verified()}/>;
    return (
        <div className="nameComDiv">
                <EmailVerification purpose="registration" email={email}
                    codeAlreadySent={!!pending} timing={pending} onSend={send} onResend={send}
                    onVerify={(inOTP, signal) => postCode("verifyEmail", {username:Tusername,email,inOTP},signal)}
                    onChangeEmail={editSignup} returnFocus={addressField}
                    onCooldown={delayResend} onSuccess={verified}>
                    {({ send:submit, disabled, label, sending }) => (
                    <form className="auth-form" onSubmit={submit}>
                        <Step number={1}/>
                        <div>
                            <label htmlFor="name">Display name</label>
                            <div className="auth-input"><UserRound/>
                                <input readOnly={sending} id="name" name="name" defaultValue={fname} maxLength={50} required autoComplete="nickname" placeholder="Enter your display name"/>
                            </div>
                        </div>
                        <div>
                            <label htmlFor="UserName">Username</label>
                            <div data-availability={status} className="auth-input"><UserRound/>
                                <input readOnly={sending} onChange={e=>changeUsername(e.target.value)} aria-invalid={warning} aria-describedby="username-status" id="UserName"
                                    autoComplete="username" name="username" maxLength={50} value={username} required placeholder="Choose a username"/>
                                {status === "available" && <CircleCheck aria-hidden="true"/>}
                                {warning && <CircleAlert aria-hidden="true"/>}
                            </div>
                            <small id="username-status" role="status">{messages[status]}</small>
                            {status === "taken" && lookup.suggestions?.map(value=>
                                <button type="button" className="auth-link mr-2" key={value}
                                    disabled={sending} onClick={()=>changeUsername(value)}>{value}</button>)}
                        </div>
                        <div>
                            <label htmlFor="email">Email</label>
                            <div className="auth-input"><Mail/>
                                <input ref={addressField} readOnly={sending} type="email" id="email" name="email" defaultValue={email}
                                    maxLength={100} required autoComplete="email" placeholder="you@example.com"/>
                            </div>
                        </div>
                        <AgeField readOnly={sending}/>
                        <Submit disabled={disabled || isLoader || warning} busy={label}>Continue</Submit>
                        <p className="text-center">Already have an account? <button disabled={sending} type="button"
                            className="auth-link" onClick={()=>{resetSignup();setTab("front");}}>Log in</button></p>
                    </form>)}
                </EmailVerification>
        </div>
    );
}
