import {lazy, Suspense, useState} from "react";
import {Ban, ShieldCheck, ChevronRight} from "lucide-react";
import {request} from "../userProfile/profileData";

const VerifyDialog = lazy(async()=>{
    await import("../Settings/settings.css");
    return import("../Settings/VerifyDialog");
});

export default function BlockUser({handle, blocked=false, refresh}) {
    const [user,setUser]=useState();
    const [busy,setBusy]=useState(false);
    const [error,fail]=useState("");
    const label=blocked?"Unblock":"Block";
    async function open(){
        setBusy(true);
        fail("");
        try {
            const result=await request("readUser/settings");
            setUser(result.user);
        } catch(e){fail(e.message);}
        finally{setBusy(false);}
    }
    return <>
        <button type="button" className="ch-action" onClick={open} disabled={busy}>
            {blocked?<ShieldCheck/>:<Ban/>} {label} <ChevronRight/>
        </button>
        {error && <p role="alert">{error}</p>}
        {user && <Suspense fallback="Opening verification…">
            <VerifyDialog user={user} close={()=>setUser(null)} done={()=>{setUser(null);refresh();}}
                action={{title:label+" @"+handle,method:"POST",path:"chatBlock",body:{username:handle,blocked:!blocked}}}/>
        </Suspense>}
    </>;
}
