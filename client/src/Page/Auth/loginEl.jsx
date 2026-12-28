import FactorLogin from "./FactorLogin";
import { authResult } from "../../lib/authResponse.js";
import { debounceClick, debounceSubmit } from "../../utils/debounceFun.js";
import { useEffect, useRef, useState } from "react";
import FaceToggle from "../../lib/tabToggle";
import { toast } from "react-toastify";
import { Loader} from "../../lib/loader";
import { UserRound } from "lucide-react";
import { GitHubIcon, GoogleSvg } from "../../utils/SVG/SVG";
import { PasswordField, Submit } from "./AuthFields";
import { getDeviceId } from "../../utils/deviceId";

export default function LoginCon() {
    const [mode,setMode] = useState("checking");
    useEffect(()=>{
        const controller = new AbortController();
        fetch("/myServer/auth/twoFactor",{cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(6000)])})
            .then(response=>response.ok ? response.json() : null)
            .then(data=>{if(!controller.signal.aborted) setMode(data?.mode || null);})
            .catch(()=>{if(!controller.signal.aborted) setMode(null);});
        return ()=>controller.abort();
    },[]);

    const isCalled = useRef(false);
    const {setTab} = FaceToggle();
    const [mgmtPass,setType] = useState({
        pwdType:"password",
        passwordVal:"",
    });

    const {isTrue,toggleLoader} = Loader();
    const handleSubmit = async (evnt) => {
    
        if (isCalled.current) return;
        toggleLoader(true)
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
                return;
            }
            if (!rkv.ok || result.pass !== "Login") throw new Error("Sign in failed.");
            location.reload();
        } catch (error) {
            toast.error(error.message)
        } finally{
            toggleLoader(false);
            isCalled.current = false
        }
    }
    const loginWithGoogle = () => {
   
        window.location.href = `/myServer/auth/google`;
    };
    const loginWithGithub = () => {
        window.location.href = `/myServer/auth/github`;
    }
    

    if (mode === "checking") return <p role="status">Checking this browser…</p>;
    if (mode) return <FactorLogin mode={mode} onBack={()=>setMode(null)}/>;
    return <form className="auth-form" onSubmit={debounceSubmit("auth:login", handleSubmit)}>
        <header><h1>Welcome back</h1><p>Log in to EchoNexy</p></header>
        div
        <div>
            <label htmlFor="Email">Username</label>
            <div className="auth-input"><UserRound/>
                <input name="Email" id="Email" required autoComplete="username" placeholder="Enter your username"/>
            </div>
        </div>
        <PasswordField id="Paswrd" name="Password" autoComplete="current-password"
            type={mgmtPass.pwdType} value={mgmtPass.passwordVal}
            onChange={e=>setType({...mgmtPass,passwordVal:e.target.value})}
            toggle={()=>setType({...mgmtPass,pwdType:mgmtPass.pwdType==="password"?"text":"password"})}
            forgot={()=>setTab("left")}/>
        <Submit disabled={isTrue} busy={isTrue && "Logging in…"}>Log in</Submit>
        <div className="auth-divider">or continue with</div>
        <div className="auth-social">
            <button type="button" disabled={isTrue} onClick={debounceClick("auth:oauth",loginWithGithub)}><GitHubIcon/>GitHub</button>
            <button type="button" disabled={isTrue} onClick={debounceClick("auth:oauth",loginWithGoogle)}><GoogleSvg/>Google</button>
        </div>
        <p>New to EchoNexy? <button onClick={()=>setTab("right")} type="button" className="auth-link">Create an account</button></p>
    </form>;
}
