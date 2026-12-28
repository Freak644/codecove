import { isSignupEmail, signupEmailError } from "../../../../../server/shared/signupEmail.js";
import { authResult } from "../../../lib/authResponse.js";
import EmailVerification from "../../../GlobalComponent/EmailVerification/EmailVerification";
import { codeResponse } from "../../../lib/emailCode";
import { useEffect, useRef, useState } from "react";
import FaceToggle, { toggleMini } from "../../../lib/tabToggle";
import {toast} from 'react-toastify'
import verifyZu from "../../../lib/verifyZu";
import { Loader } from "../../../lib/loader";
import LogoCom from "../../../utils/logoComp";
import { UserFI } from "../../../utils/SVG/SVG";
import { AltMail, CheckSQ } from "../../../utils/SVG/menuSVG";
export default function UserNameEl() {
    const {setTab} = FaceToggle();
    const {codeSent, pending, emailStatus, email, Tusername, fname, resetSignup, editSignup, emailVerified, delayResend} = verifyZu();
    const isLoader = Loader(state => state.isTrue);
    const [username,setUsername] = useState(Tusername);
    const [takenList,setList] = useState([]);
    const [cache,setCache] = useState([]);
    const {toggleMiniTab} = toggleMini();
    const divRef = useRef();
    const addressField = useRef(null);
    useEffect(() => { handleBlur(); }, []);
    useEffect(()=>{
        if (pending || emailStatus || username.length < 6) return;
        const controller = new AbortController();
        const field = divRef.current;
        let clear;
        const handler = setTimeout(async () => {
            try {
                const request = await fetch("/myServer/user/getUsername?username="+encodeURIComponent(username),
                    {signal:controller.signal});
                const result = await authResult(request);
                if (controller.signal.aborted) return;
                if (result.err) return toast.error(result.err);
                const valid = /^[a-z0-9_]+$/.test(username);
                if (!valid) toast.warning("Username can only contain lowercase letters, numbers, and underscore (_)");
                setCache(result.avalable ? [] : result.suggestion || []);
                setList(result.avalable ? [] : result.takenList || []);
                field.classList.add(valid && result.avalable ? "avlbl" : "notavlbl");
                clear = setTimeout(()=>field.classList.remove("avlbl","notavlbl"),3000);
            } catch {
                // The send endpoint also checks availability.
            }
        },800);
        return () => {
            controller.abort();
            clearTimeout(handler);
            clearTimeout(clear);
            field.classList.remove("avlbl","notavlbl");
        };
    },[username,pending,emailStatus]);
    const handleBlur = (inp)=>{
        if (inp && inp.value) {
            let labl = inp.nextElementSibling;
            labl.classList.add('activeLabl');
        } else if(inp && !inp.value) {
            let lbl = inp.nextElementSibling;
            lbl.classList.remove('activeLabl');
        }else{
            let divs = document.querySelectorAll('.inputDiv');
            divs.forEach(inpDiv=>{
                let input = inpDiv.querySelector('input');
                let lbal = inpDiv.querySelector('label');
                if (input && !input.value) {
                    lbal.classList.remove('activeLabl');
                } else if(input && input.value){
                    lbal.classList.add('activeLabl')
                }
            })
        }
    }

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
        if (emailStatus && address === email && username === Tusername && name === fname) {
            toggleMiniTab("pass");
            return;
        }
        if (username.length < 6) throw new Error("Use at least six characters for your username.");
        if (takenList.includes(username)) throw new Error("This username is already taken.");
        if (!isSignupEmail(address)) throw new Error(signupEmailError);
        const result = await postCode("sendVerifyEmail", {username,email:address}, signal);
        if (signal.aborted) return;
        codeSent({name,username,email:address}, result);
        return verifyZu.getState().pending;
    }
    function verified() {
        emailVerified();
        toggleMiniTab("pass");
    }

    return (
        <div className="underTaker">
            <div className="nameComDiv flex items-center justify-center">
                <EmailVerification className="formDiv" purpose="registration" email={email}
                    codeAlreadySent={!!pending} timing={pending} onSend={send} onResend={send}
                    onVerify={(inOTP, signal) => postCode("verifyEmail", {username:Tusername,email,inOTP},signal)}
                    onChangeEmail={editSignup} returnFocus={addressField}
                    onCooldown={delayResend} onSuccess={verified}>
                    {({ send:submit, disabled, label, sending }) => (
                    <form onSubmit={submit}>
                        <LogoCom/>
                            <div className="inputDiv">
                                <input readOnly={sending} type="text" onBlur={(evnt)=>handleBlur(evnt.target)} id="name" name="name" defaultValue={fname} maxLength={50} required autoComplete="name" />
                                <label htmlFor="name"><UserFI/> <span>FullName</span></label>
                            </div>
                            <div ref={divRef} className="inputDiv">
                                <input readOnly={sending} type="text"
                                onBlur={(evnt)=>handleBlur(evnt.target)}
                                    onChange={(evnt)=>setUsername(evnt.target.value)}
                                id="UserName" autoComplete="off" name="username" maxLength={50} value={username} required/>
                                <label htmlFor="UserName"><UserFI/> <span>Username</span> </label>
                                <CheckSQ id="checkbox" className="absolute right-0 top-2 transition-all duration-700 text-green-500"></CheckSQ>
                             <div className="suggestionDiv absolute flex items-center justify-center -bottom-3.5 gap-1.5">
                                {cache?.map((value,index)=>(
                                    <p onClick={()=>{if (!sending) {setUsername(value);setCache([]);}}} className=" rounded-2xl md:text-[11px] " key={index}>{value}</p>
                                ))}
                            </div>
                            </div>
                            
                        <div className="inputDiv">
                            <input ref={addressField} readOnly={sending} type="text" onBlur={(evnt)=>handleBlur(evnt.target)} id="email" name="email" defaultValue={email} maxLength={100} required autoComplete="email" />
                            <label htmlFor="email"><AltMail/> <span>Email</span></label>
                        </div>
                        <div className="inputDiv">
                            <button disabled={sending} type="button" className="text-btn" onClick={()=>{resetSignup(); setTab("front")}} >Already have Account?</button>
                            <button type="submit" disabled={disabled || isLoader} className="btn">
                                <span style={{visibility:label ? "hidden" : "visible"}}>Next</span>
                                {label && <span className="ev-next-label">{label}</span>}
                            </button>
                        </div>
                    </form>)}
                </EmailVerification>
            </div>
        </div>
    )
}
