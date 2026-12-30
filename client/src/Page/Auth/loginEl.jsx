import FactorLogin from "./FactorLogin";
import { authResult } from "../../lib/authResponse.js";
import { debounceClick, debounceSubmit } from "../../utils/debounceFun.js";
import { useEffect, useRef, useState } from "react";
import FaceToggle from "../../lib/tabToggle";
import { toast } from "react-toastify";
import { session } from "../../lib/session";
import { checkBrowser, releaseBrowserCheck } from "../../lib/browserMode";
import { UserRound } from "lucide-react";
import { GitHubIcon, GoogleSvg } from "../../utils/SVG/SVG";
import { PasswordField, Submit } from "./AuthFields";
import { getDeviceId } from "../../utils/deviceId";

export default function LoginCon() {
    const [mode,setMode] = useState("checking");
    const [attempt, retry] = useState(0);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        let active = true;
        const task = checkBrowser();
        task.then(value => { if (active) setMode(value); },
            () => { if (active) setMode("failed"); })
            .finally(() => releaseBrowserCheck(task));
        return () => { active = false; };
    }, [attempt]);

    const isCalled = useRef(false);
    const {setTab} = FaceToggle();
    const [mgmtPass,setType] = useState({
        pwdType:"password",
        passwordVal:"",
    });

    const isTrue = busy || mode === "checking" || mode === "failed";
    const handleSubmit = async (evnt) => {
    
        if (isTrue || isCalled.current) return;
        setBusy(true)
        isCalled.current = true
        let formData = new FormData(evnt.target);
        let {Email,Password} = Object.fromEntries(formData);
        let clientInfo = {
            userAgent: navigator.userAgent,
            timeZone : Intl.DateTimeFormat().resolvedOptions().timeZone || "Unknown",
        }
        
        try {
            if(!Email?.trim() || !Password?.trim()) throw new Error("Fields are required");
            let rkv = await fetch("/myServer/auth/login",{
                headers:{
                    "Content-Type":"application/json"
                },
                method:"POST",
                body:JSON.stringify({Email,Password,clientInfo,"device_id":getDeviceId()})
            })
            const result = await authResult(rkv);
            if (result.err) {
                throw new Error(result.err)
            }
      
            if (result.twoFactorRequired) {
                setType({passwordVal:"",pwdType:"password"});
                setMode("challenge");
                setBusy(false);
                isCalled.current = false;
                return;
            }
            if (!rkv.ok || result.pass !== "Login") throw new Error("Sign in failed.");
            await session.signedIn();
        } catch (error) {
            toast.error(error.message)
            setBusy(false);
            isCalled.current = false
        }
    }
    const loginWithGoogle = () => {
   
        window.location.href = `/myServer/auth/google`;
    };
    const loginWithGithub = () => {
        window.location.href = `/myServer/auth/github`;
    }
    

    if (mode && !isTrue) return <FactorLogin mode={mode} onBack={()=>setMode(null)}/>;
    return <form className="auth-form" aria-busy={isTrue} onSubmit={debounceSubmit("auth:login", handleSubmit)}>
        <header><h1>Welcome back</h1><p>Log in to EchoNexy</p></header>
        <div>
            <label htmlFor="Email">Username</label>
            <div className="auth-input"><UserRound/>
                <input name="Email" id="Email" disabled={isTrue} required autoComplete="username" placeholder="Enter your username"/>
            </div>
        </div>
        <PasswordField id="Paswrd" disabled={isTrue} name="Password" autoComplete="current-password"
            type={mgmtPass.pwdType} value={mgmtPass.passwordVal}
            onChange={e=>setType({...mgmtPass,passwordVal:e.target.value})}
            toggle={()=>setType({...mgmtPass,pwdType:mgmtPass.pwdType==="password"?"text":"password"})}
            forgot={()=>{ if (!isTrue) setTab("left"); }}/>
        {mode === "failed" ? <button type="button" className="btn auth-primary"
            onClick={() => {setMode("checking"); retry(n => n+1);}}>Browser check failed · Retry</button> :
            <Submit disabled={isTrue} busy={isTrue && <span role="status">{busy ? "Logging in…" : "Checking this browser…"}</span>}>Log in</Submit>}
        <div className="auth-divider">or continue with</div>
        <div className="auth-social">
            <button type="button" disabled={isTrue} onClick={debounceClick("auth:oauth",loginWithGithub)}><GitHubIcon/>GitHub</button>
            <button type="button" disabled={isTrue} onClick={debounceClick("auth:oauth",loginWithGoogle)}><GoogleSvg/>Google</button>
        </div>
        <p>New to EchoNexy? <button disabled={isTrue} onClick={()=>setTab("right")} type="button" className="auth-link">Create an account</button></p>
    </form>;
}
