import { motion as Motion, useReducedMotion } from "framer-motion";
import UserNameEl from "./Nameuser";
import CpassEL from "./picPassEl";
import { toggleMini } from "../../../lib/tabToggle";

export default function SginUp() {
    const finish = toggleMini(state => state.isMiniTab.passDiv);
    const reduced = useReducedMotion();
    return <Motion.div key={String(finish)} initial={reduced ? false : {opacity:0,x:finish ? 28 : -28}}
        animate={{opacity:1,x:0}} transition={{duration:.35}}>
        {finish ? <CpassEL/> : <UserNameEl/>}
    </Motion.div>;
}
