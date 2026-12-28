import { passwordError, passwordLengthHint, passwordProgress } from "../../../../../server/shared/passwordPolicy.js";
import { authResult } from "../../../lib/authResponse.js";
import { debounceSubmit } from "../../../utils/debounceFun.js";
import { useEffect, useState } from "react"
import { mngCrop } from "../../../lib/toggleTheme";
import FaceToggle, { toggleMini } from "../../../lib/tabToggle";
import { Loader } from "../../../lib/loader";
import verifyZu from "../../../lib/verifyZu";
import { toast } from "react-toastify";
import { Camera, ArrowLeft, UserRound } from "lucide-react";
import { Step, PasswordField, Submit } from "../AuthFields";
export default function CpassEL() {
    const [preview, setPreview] = useState("");
    const {setTab} = FaceToggle();
    const {finalIMG, setIMG, fileURL, setURL} = mngCrop();
    const {toggleMiniTab} = toggleMini();
    const {isTrue,toggleLoader} = Loader();
    const {Tusername,email,emailStatus,editSignup,resetSignup, fname} = verifyZu();
    const [password,setPassword] = useState({
        password:"",
        strength:0,
        type:"password"
    });
    useEffect(()=>{
        if (!emailStatus) {
            toggleMiniTab("user")
        }
    },[emailStatus,toggleMiniTab])
    const handleImg = event => {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;
        if (file.size > 3 * 1024 * 1024) return toast.warning("Choose a photo up to 3 MB.");
        setURL(URL.createObjectURL(file));
    };

    useEffect(() => {
        if (!finalIMG) {
            setPreview("");
            return;
        }
        const url = URL.createObjectURL(finalIMG);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [finalIMG]);

    const handleChange = evnt=>{
        const val = evnt.target.value;
        setPassword(prev=>({
            ...prev,
            strength:passwordProgress(val),
            password:val
        }))
    }

    const handleSubmit = async (evnt,imgHere) => {
        if (fileURL) return;
        if (!email?.trim() || !Tusername?.trim()) {
            return toast.info("Please provide proper information");
        }
        if (!/^[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
            return toast.info("Check your email address.")
        }
        
        let formData = new FormData(evnt.target)
        let {password} = Object.fromEntries(formData);
        const problem = passwordError(password);
        if (problem) return toast.warning(problem);
        formData.delete("files")
        formData.append("email", email);
        formData.append("username", Tusername);
        if (imgHere) formData.append("avatar", imgHere);
        formData.append("name",fname);

        toggleLoader(true);
        try {
            let rkv = await fetch("/myServer/user/CreateUser",{
                method:"POST",
                body:formData
            })
            const result = await authResult(rkv);
            if (rkv.status === 401 || rkv.status === 403) {
                editSignup();
                toggleMiniTab("user");
            }
            if (result.err) {
                throw new Error(result.err)
            }
            toast.success(result.pass)
            resetSignup()
            setIMG(null);
            toggleMiniTab("user")
            setTab("front")
        } catch (error) {
            toast.error(error.message)
        } finally {
            toggleLoader(false);
        }
    }

    return <form className="auth-form" onSubmit={debounceSubmit("auth:register",event=>handleSubmit(event,finalIMG),500)}>
        <Step number={2}/>
        <div className="auth-photo">
            <input hidden type="file" onChange={handleImg} id="files" name="files" accept="image/*"/>
            <button type="button" onClick={()=>document.getElementById("files").click()}>
                <span>{preview ? <img src={preview} alt=""/> : <UserRound/>}<Camera/></span>
                <strong>Change photo</strong>
            </button>
        </div>
        <div>
            <PasswordField id="password" name="password" type={password.type} value={password.password}
                autoComplete="new-password" onChange={handleChange} aria-describedby="lengthHint"
                toggle={()=>setPassword({...password,type:password.type==="password"?"text":"password"})}/>
            <div className="auth-bars">{[1,2,3].map(n=><i key={n} className={password.strength>=n?"filled":""}/>)}</div>
            <small id="lengthHint">{passwordLengthHint}</small>
        </div>
        <Submit disabled={isTrue || !!fileURL} busy={isTrue && "Signing up…"}>Create account</Submit>
        <button className="auth-link" type="button" onClick={()=>toggleMiniTab("user")}><ArrowLeft/>Back</button>
    </form>;
}
