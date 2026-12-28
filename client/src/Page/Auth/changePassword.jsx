import { passwordError } from "../../../../server/shared/passwordPolicy.js";
import { authResult } from "../../lib/authResponse.js";
import { debounceSubmit } from "../../utils/debounceFun.js";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { EyeOpn } from "../../utils/SVG/menuSVG";
import FaceToggle from "../../lib/tabToggle";
import LogoCom from "../../utils/logoComp";

export default function ChangePassword({toggle}) {
    let {token}= useParams();
    let {setTab} = FaceToggle();
    const navi = useNavigate()
    const [mgmtPassword,setPassword] = useState({
        basePass:"",
        confPass:"",
        basePassType:"password",
        ConfpassType:"password"
    })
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
                    lbal.classList.add('activeLabl');
                }
            })
        }
    }
    const handleSubmit = async () => {
        let {basePass,confPass} = mgmtPassword;
        const problem = passwordError(basePass);
        if (problem) return toast.error(problem);
        if(basePass !== confPass) return toast.error("Passwords do not match.")
        try {
            let rqst = await fetch("/myServer/user/upDatePass",{
                headers:{
                    "Content-Type":"application/json"
                },
                method:"PATCH",
                body:JSON.stringify({basePass,token})
            })
            const result = await authResult(rqst);
            if (result.err) {
                console.log(result.err)
                throw new Error(result.details || result.err);
            }
            toast.success(result.pass);
            navi('/')
            if (toggle) {
                toggle(prev=>!prev)
            }
            setTab("front")
        } catch (error) {
            toast.error(error.message);
        }
    }
    const togglePassword = elemnt=>{
        let pwd = elemnt.nextElementSibling;
        if (pwd.type === "password") {
            setPassword(prev=>({
                ...prev,
                [pwd.id]:"text"
            }))
        }else{
            setPassword(prev=>({
                ...prev,
                [pwd.id]:"password"
            }))
    }
}

    return(
        <div className="flex thornPrincess items-center flex-col absolute z-50 top-0
                        bg-linear-to-br from-white/10 via-white/5 to-transparent
                        border border-cyan-500/20 shadow-[0_0_30px_rgba(0,255,255,0.15)]
                        backdrop-blur-lg bg-skin-bg">
                <div className="formDiv relative mt-1/10!">
                    <form action="" onSubmit={debounceSubmit("auth:changePassword", handleSubmit, 500)} className="bg-skin-bg p-10! rounded-lg shadow-[0_0_30px_rgba(0,255,255,0.15)]">
                        <LogoCom/>
                        <button className="text-2xl text-red-600 absolute top-0 right-0 font-bold cursor-pointer" onClick={()=>toggle(false)} type="button">X</button>
                        <div className="inputDiv">
                            <EyeOpn onClick={(evnt)=>togglePassword(evnt.currentTarget)} className="absolute text-gray-500 right-3 top-3 transition-all duration-300 cursor-pointer"></EyeOpn>
                            <input value={mgmtPassword.basePass} onChange={(evnt)=>setPassword(prev=>({
                                ...prev,
                                basePass:evnt.target.value
                            }))} onBlur={(evnt)=>handleBlur(evnt.target)} type={mgmtPassword.basePassType} name="password" id="basePassType"/>
                            <label htmlFor="basePassType">Password</label>
                        </div>
                        <div className="inputDiv">
                            <EyeOpn onClick={(evnt)=>togglePassword(evnt.currentTarget)} className="absolute text-gray-500 right-3 top-3 transition-all duration-300 cursor-pointer"></EyeOpn>
                            <input value={mgmtPassword.confPass} onChange={(evnt)=>setPassword(prev=>({
                                ...prev,
                                confPass:evnt.target.value
                            
                            }))} onBlur={(evnt)=>handleBlur(evnt.target)} type={mgmtPassword.ConfpassType} name="password" id="ConfpassType"/>
                            <label htmlFor="ConfpassType">Confirm Password</label>
                        </div>
                        <div className="inputDiv">
                            <button type="submit" className="btn w-full flex items-center justify-center ">Change</button>
                        </div>
                    </form>
                </div>
        </div>
    )
}