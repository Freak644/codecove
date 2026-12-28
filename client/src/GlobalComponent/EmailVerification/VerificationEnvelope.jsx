import { motion as Motion, useTransform } from "framer-motion";
import { useId } from "react";
import { CodeBlockI } from "../../utils/SVG/menuSVG";
import { interpolateEase } from "./verificationAnimations";

// One sheet with four creases. The top lid passes through its horizontal
// hinge line before covering the side seams and meeting the logo seal.
export default function VerificationEnvelope({ fold, reveal }) {
    const gradient = useId();
    const t = [0,.29,.53,.72,1];
    const sheet = useTransform(fold,t,[
        "0,0 300,0 300,300 0,300","0,0 300,0 300,300 0,300",
        "26,42 274,42 274,258 26,258","36,72 264,72 264,228 36,228","36,72 264,72 264,228 36,228"
    ]);
    const left = useTransform(fold,t,["0,0 0,150 0,300","0,0 0,150 0,300","26,42 103,152 26,258","36,72 155,157 36,228","36,72 155,157 36,228"]);
    const lower = useTransform(fold,t,["0,300 150,300 300,300","0,300 150,300 300,300","26,258 150,231 274,258","36,228 150,138 264,228","36,228 150,138 264,228"]);
    const lid = useTransform(fold,[0,.29,.53,.65,.82,.91,1],[
        "0,0 150,0 300,0","0,0 150,0 300,0","26,42 150,-44 274,42","36,72 150,72 264,72",
        "36,72 150,171 264,72","36,72 150,159 264,72","36,72 150,164 264,72"
    ]);
    const opacity = useTransform(fold,[0,.12,.34],[0,0,1]);
    const seal = useTransform(fold,[0,.15,.52,.86,1],[0,0,1,1,1]);
    const sealY = useTransform(fold,[0,.2,.79,1],["-45%","-45%","4%","2%"]);
    const top = useTransform([fold,reveal], ([f,r]) => {
        const center = 50 - 20*Math.min(1,Math.max(0,(f-.32)/.52));
        return (center+(12-center)*Math.min(1,r*1.92))+"%";
    });
    const scale = useTransform(reveal,[0,.54,1],[1,.39,.39],{ease:interpolateEase});
    return <Motion.div className="ev-envelope" aria-hidden="true" style={{opacity,top,scale}}>
        <svg className="ev-paper" viewBox="0 0 300 300">
            <defs>
                <linearGradient id={gradient} x1="0%" y1="0%" x2="15%" y2="100%">
                    <stop stopColor="var(--ev-highlight)" />
                    <stop offset="1" stopColor="var(--ev-accent)" />
                </linearGradient>
            </defs>
            <Motion.polygon points={sheet} fill="var(--ev-shadow)" />
            <g fill="var(--ev-accent)">
                <Motion.polygon points={left} />
                <Motion.polygon points={left} transform="translate(300 0) scale(-1 1)" />
            </g>
            <Motion.polygon points={lower} fill="var(--ev-edge)" />
            <Motion.polygon points={lid} fill={`url(#${gradient})`} />
        </svg>
        <Motion.div className="ev-seal" style={{opacity:seal,y:sealY}}>
            <CodeBlockI />
        </Motion.div>
    </Motion.div>;
}
