import { isSignupEmail, signupEmailError } from "../../../../../server/shared/signupEmail.js";
import { authResult } from "../../../lib/authResponse.js";
import { debounceSubmit } from "../../../utils/debounceFun.js";
import { useEffect, useRef, useState } from "react";
import FaceToggle, { toggleMini } from "../../../lib/tabToggle";
import {toast} from 'react-toastify'
import verifyZu from "../../../lib/verifyZu";
import { Loader } from "../../../lib/loader";
import LogoCom from "../../../utils/logoComp";
import { UserFI } from "../../../utils/SVG/SVG";
import { AltMail, CheckSQ } from "../../../utils/SVG/menuSVG";
export default function UserNameEl({stoggle}) {
    const {setTab} = FaceToggle();
    const {codeSent, pending, emailStatus, email, Tusername, fname, resetSignup} = verifyZu();
    const {isTrue,toggleLoader} = Loader();
    const [username,setUsername] = useState(Tusername);
    // const [debounceVal,setDeVal] = useState("");
    const [takenList,setList] = useState([]);
    const [cache,setCache] = useState([]);
    const [isLoader,setLoader] = useState(isTrue);
    const {toggleMiniTab} = toggleMini();
    let divRef = useRef();
    let timeoutId; // define outside function (component scope or useRef)
    useEffect(()=>{
        setLoader(isTrue)
    },[isTrue])

    useEffect(() => {
        handleBlur();
    }, []);
    function checkAv() {
    if (!divRef.current) return;
    // remove previous classes before adding a new one
    toggleLoader(true);
    divRef.current?.classList.remove('avlbl', 'notavlbl');
    
    if (!/^[a-z0-9_]+$/.test(username)) {
        divRef.current.classList.add("notavlbl")
        toast.warning("Username can only contain lowercase letters, numbers, and underscore (_)");
    }

    if (takenList.length > 0) {
        if (takenList.includes(username)) {
        divRef.current.classList.add('notavlbl');
        } else {
        divRef.current.classList.add('avlbl');
        setCache([])
        }
    } else {
        divRef.current.classList.add('avlbl');
    }
    toggleLoader(false)
    // clear any previous timeout to avoid overlapping removals
    clearTimeout(timeoutId);

    timeoutId = setTimeout(() => {
        divRef.current?.classList.remove('avlbl', 'notavlbl');
    }, 3000);


    }

    useEffect(()=>{
        if (pending || emailStatus) return;
        const handler = setTimeout( () => {
            if (username.length>=6) {
                // setDeVal(username);
                checkUsername()
            }
        }, 800);
        return ()=> clearTimeout(handler);
    },[username, pending, emailStatus]);
    const checkUsername = async () => {
        if(cache.length>0){
            checkAv();
        }else{
            try {
                let request = await fetch(`/myServer/user/getUsername?username=${username}`)
                const result = await authResult(request);
                if (result.err) return toast.error(result.err);
                if (result.avalable === true) {
                    checkAv();
                } else {
                    setCache(result.suggestion);
                    setList(result.takenList);
                    checkAv();
                }
                //console.log(cache)
            } catch (error) {
                console.log(error.message)
            }
        }
    }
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

    const handleSubmit = async (evnt) => {
        const details = Object.fromEntries(new FormData(evnt.target));
        details.email = details.email.trim();
        if (emailStatus && details.email === email && details.username === Tusername && details.name === fname) {
            return toggleMiniTab("pass");
        }
        toggleLoader(true);
        const {username, email: address} = details;
        try {
            if (username.length<6) {
             throw new Error("username.len>6")
            }
            if (cache?.includes(username)) {
                throw new Error(username+" is Already Taken");
            }
            if (!isSignupEmail(address)) {
                throw new Error(signupEmailError);
            }
            let request = await fetch("/myServer/email/sendVerifyEmail",{
                method:"POST",
                headers:{
                    "Content-Type":"application/json"
                },
                body:JSON.stringify({username, email: address})
            })
            const result = await authResult(request);
            if (result.pass) {
                codeSent(details, result);
                toast.success("Verification code sent");
            }else{
                toast.error(result.err)
            }
        } catch (error) {
            toast.error(error.message);
        } finally{
            toggleLoader(false);
        }
    }

    return(
        <div className="underTaker">
            <div className="nameComDiv flex items-center justify-center">
                <div className="formDiv">
                    <form action="" onSubmit={debounceSubmit("auth:registerEmail", handleSubmit, 500)}>
                        <LogoCom/>
                        {/* <h1 className="flex items-center justify-center text-red-600 font-bold">Stay 
                            <span>
                                <span>Safe, Stay Anonymous</span>
                                <span>Curious, Keep Building</span>
                                <span>Connected, Without Labels</span>
                                <span>Ahead, Follow the Revolution</span>
                                <span>Hidden, Yet Heard</span>
                            </span>
                            </h1> */}
                            <div className="inputDiv">
                                <input type="text" onBlur={(evnt)=>handleBlur(evnt.target)} id="name" name="name" defaultValue={fname} maxLength={50} required autoComplete="name" />
                                <label htmlFor="name"><UserFI/> <span>FullName</span></label>
                            </div>
                            <div ref={divRef} className="inputDiv">
                                <input type="text"
                                onBlur={(evnt)=>handleBlur(evnt.target)}
                                    onChange={(evnt)=>setUsername(evnt.target.value)}
                                id="UserName" autoComplete="off" name="username" maxLength={50} value={username} required/>
                                <label htmlFor="UserName"><UserFI/> <span>Username</span> </label>
                                <CheckSQ id="checkbox" className="absolute right-0 top-2 transition-all duration-700 text-green-500"></CheckSQ>
                             <div className="suggestionDiv absolute flex items-center justify-center -bottom-3.5 gap-1.5">
                                {cache?.map((value,index)=>(
                                    <p onClick={()=>{setUsername(value),setCache([])}} className=" rounded-2xl md:text-[11px] " key={index}>{value}</p>
                                ))}
                            </div>
                            </div>
                            
                        <div className="inputDiv">
                            <input type="text" onBlur={(evnt)=>handleBlur(evnt.target)} id="email" name="email" defaultValue={email} maxLength={100} required autoComplete="email" />
                            <label htmlFor="email"><AltMail/> <span>Email</span></label>
                        </div>
                        <div className="inputDiv">
                            <button type="button" className="text-btn" onClick={()=>{resetSignup(); setTab("front")}} >Already have Account?</button>
                            <button type="submit" disabled={isLoader || !!pending} className="btn">{isLoader ? <div className="miniLoader"></div> :"Next"}</button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    )
}