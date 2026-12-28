import { lazy, Suspense, useEffect, useState } from "react"
import FaceToggle, { toggleMini } from "../../lib/tabToggle";
import verifyZu from "../../lib/verifyZu";
const SginUp = lazy(() => import("./SginUP/sginUp"));
const LoginCon = lazy(() => import("./loginEl"));
const ForgotEl = lazy(() => import("./forgotPass"));
import { motion as Motion, useReducedMotion } from "framer-motion";
import Tagline from "./Tagline";
import "@fontsource-variable/outfit";
import "./auth.css";
import { useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import LoginSkeleton from "./loginSkel";
export default function LoginEL() {
    let [searchParams] = useSearchParams();
    const [err] = useState(decodeURIComponent(searchParams.get("err")))
    const {currentTab: face, setTab} = FaceToggle();
    const isVerifying = verifyZu(state => Boolean(state.pending));
    useEffect(()=>{
        if (err.length > 5) {
            toast.warning(err)
        }
    },[err])

    useEffect(() => {
        if (isVerifying) setTab("right");
    }, [isVerifying, setTab]);

    const finish = toggleMini(state => state.isMiniTab.passDiv);
    const reduced = useReducedMotion();
    const angles = { front:0, right:90, left:-90 };
    return <main className="auth-shell text-skin-text bg-skin-bg">
        <Tagline stage={face !== "right" ? "login" : finish ? "finish" : "signup"}/>
        <section className="auth-stage">
            <div className="auth-scene">
                <Motion.div className="auth-cube" initial={false}
                    animate={{rotateY:-angles[face]}}
                    transition={{duration:reduced ? 0 : .65, ease:[.22,.72,.21,1]}}>
                    {Object.entries({front:<LoginCon/>,right:<SginUp/>,left:<ForgotEl/>}).map(([side,panel]) =>
                        <div key={side} aria-hidden={face !== side} inert={face !== side} className={`face ${side}`}
                            style={{transform:`rotateY(${angles[side]}deg) translateZ(50cqw)`}}>
                            <Suspense fallback={<LoginSkeleton/>}>{panel}</Suspense>
                        </div>
                    )}
                </Motion.div>
            </div>
        </section>
    </main>;
}
