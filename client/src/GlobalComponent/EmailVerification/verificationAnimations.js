import { useLayoutEffect } from "react";
import { animate, cubicBezier, useMotionValue, useReducedMotion } from "framer-motion";

export const smooth = [0.32, 0, 0.2, 1];
export const interpolateEase = cubicBezier(...smooth);
export const clamp = n => Math.max(0, Math.min(n));

// A single timeline drives both directions of the six-slot morph. The network
// runs independently. Only a pending request can enter the rotation loop.
export function useVerificationMotion(phase, finish) {
    const reduced = useReducedMotion();
    const fold = useMotionValue(phase === "revealingOTP" ? 1 : 0);
    const reveal = useMotionValue(0);
    const curve = useMotionValue(0);
    const spin = useMotionValue(0);
    const clear = useMotionValue(0);
    const check = useMotionValue(0);
    useLayoutEffect(() => {
        const running = [];
        function play(value, target, duration, last = false, ease = "linear") {
            if (reduced) {
                value.set(target);
                if (last) finish(phase);
                return;
            }
            running.push(animate(value, target, { duration, ease,
                onComplete:last ? () => finish(phase) : undefined }));
        }
        switch (phase) {
            case "idle":
                for (const value of [fold,reveal,curve,spin,clear,check]) value.set(0);
                break;
            case "foldingEnvelope": play(fold,1,0.94,true); break;
            case "revealingOTP":
                fold.set(1);
                play(reveal,1,1.08,true);
                break;
            case "morphingToLoader":
                clear.set(0);
                spin.set(0);
                play(curve,1,1.31,true);
                break;
            case "verifying":
                if (!reduced) running.push(animate(spin,360,{duration:1.72,ease:"linear",repeat:Infinity}));
                break;
            case "verificationFailed":
                play(spin, Math.round(spin.get()/360)*360, 0.36, false, "easeOut");
                play(curve,0,0.90,true,[0.56,0.10,0.7,0.83]);
                break;
            case "restoringOTP":
                play(clear,1,1.18,true);
                break;
            case "enteringOTP":
                clear.set(0);
                break;
            case "verificationSuccess":
                play(spin, spin.get()+55, 0.72, false, "easeOut");
                play(curve,2,0.74,false,"easeInOut");
                play(check,1,1.67,true);
                break;
        }
        return () => running.forEach(control => control.stop());
    }, [phase, finish, fold, reveal, curve, spin, clear, check, reduced]);
    return { fold, reveal, curve, spin, clear, check, reduced };
}

// Coordinates are percentages of the row width. Each point follows the
// shallow arch, the open curl, then a 60-degree step around the shared center.
export function geometry(i) {
    const x = (i-2.5)*17;
    const angle = (i-1)*60;
    const radians = angle*Math.PI/180;
    const dx = Math.sin(radians), dy = -Math.cos(radians);
    return {
        x:[x,x,x*0.97,[-39,-25,-8,10,26,38][i],[-29,-14,4,21,28,20][i],dx*19,dx*7],
        y:[0,0,(i-2.5)**2*1.12-2,[11,3,-1,1,9,23][i],[2,-1,0,8,24,39][i],21+dy*19,21+dy*7],
        angle:[0,0,(i-2.5)*8,[-42,-25,-10,9,30,53][i],[-60,-28,0,39,80,126][i],angle-23,angle],
    };
}

export const progress = [0,0.39,0.57,0.71,0.84,1,2];
