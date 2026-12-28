import { useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion as Motion, useMotionTemplate, useTransform } from "framer-motion";
import { clamp, geometry, progress, smooth, interpolateEase } from "./verificationAnimations";

const slots = Array.from({ length:6 }, (_,i) => geometry(i));

function Slot({ index:i, digit, invalid, timeline }) {
    const { reveal, curve, clear, reduced } = timeline;
    const path = slots[i];
    const arrival = useTransform(reveal, [0.02+i*0.05,0.51+i*0.05], [0,1], {ease:interpolateEase});
    const opacity = useTransform(arrival, [0,.56,1],[0,.92,1]);
    const x = useTransform(curve,progress,path.x);
    const y = useTransform(curve,progress,path.y);
    const angle = useTransform(curve,progress,path.angle);
    const shiftX = useTransform([arrival,x], ([a,v]) => v*a);
    const shiftY = useTransform([arrival,y], ([a,v]) => v-(1-a)*(54+i*2));
    const tilt = useTransform([arrival,angle], ([a,v]) => v+(i-2.5)*5*(1-a));
    const scale = useTransform(arrival,[0,.89,1],[.72,1.025,1]);
    const transform = useMotionTemplate`translate(-50%,-50%) translate3d(${shiftX}cqw,${shiftY}cqw,0) rotate(${tilt}deg) scale(${scale})`;
    const width = useTransform(curve, [0,.53,1,2], ["14cqw","14cqw","12cqw","19cqw"]);
    const height = useTransform(curve,[0,.53,1,2], ["18cqw","18cqw","18cqw","19cqw"]);
    const radius = useTransform(curve,[0,.55,.86,2],["22%","25%","50%","50%"]);
    const fill = useTransform(curve, [.38+i*.012,.59+i*.012], [0,1]);
    const merged = useTransform(curve,[1,1.8],[0,1]);
    const border = useTransform(fill, v=>1-v);
    const out = useTransform(clear, v=>clamp((v-.49-(5-i)*.064)/.18));
    const error = useTransform(out, v=>1-v);
    const digitOpacity = useTransform([fill,out], ([f,c])=> (1-clamp(f*1.8))*(1-c));
    const roll = useTransform(out,[0,1],["0%","110%"]);
    return <Motion.div className="ev-slot" style={{opacity,transform,width,height,borderRadius:radius}}>
        <Motion.div className="ev-border" style={{opacity:border}} />
        {invalid && <Motion.div className="ev-invalid" style={{opacity:error}} />}
        <Motion.div className="ev-fill" style={{opacity:fill,
            backgroundColor:`color-mix(in srgb,var(--ev-highlight) ${100-i*20}%,var(--ev-accent))`}}>
            <Motion.div className="ev-merged" style={{opacity:merged}} />
        </Motion.div>
        <Motion.div className="ev-digit" style={{opacity:digitOpacity,y:roll}}>
            {invalid ? <span>{digit}</span> : <AnimatePresence initial={false}>
                {digit && <Motion.span key={digit} initial={{y:"100%",opacity:0,rotateX:-50}}
                    animate={{y:"0%",opacity:1,rotateX:0}} exit={{y:"100%",opacity:0,rotateX:-50}}
                    transition={{duration:reduced ? 0 : .18,ease:smooth}}>{digit}</Motion.span>}
            </AnimatePresence>}
        </Motion.div>
    </Motion.div>;
}

export default function AnimatedOTPInput({ state, timeline, messageId, onSubmit }) {
    const { phase, code, type, editable, expired } = state;
    const [cursor,setCursor] = useState(0);
    const [focused,setFocused] = useState(false);
    const input = useRef(null);
    const clearing = phase === "restoringOTP";
    const value = clearing ? "" : code;
    const ready = editable && !expired;
    const success = phase === "verificationSuccess" || phase === "completed";
    const pathLength = useTransform(timeline.check,[.47,.9],[0,1],{ease:interpolateEase});
    const ink = useTransform(timeline.check,[.47,.5],[0,1]);
    function select(index) {
        const field = input.current;
        const position = Math.max(0, Math.min(index,field.value.length));
        field.setSelectionRange(position,position+1);
        setCursor(position);
    }
    useLayoutEffect(() => {
        if (!ready) return;
        input.current.focus({preventScroll:true});
        select(input.current.value.length);
    }, [ready]);

    function replace(digits, position) {
        type(digits.slice(0,6));
        setCursor(position);
    }
    function paste(event) {
        event.preventDefault();
        const pasted = event.clipboardData.getData("text").replace(/\D/g,"").slice(0,6);
        if (!pasted) return;
        const {selectionStart,selectionEnd} = input.current;
        if (pasted.length===6) return replace(pasted,6);
        replace(value.slice(0,selectionStart)+pasted+value.slice(selectionEnd),selectionStart+pasted.length);
    }
    function keyDown(event) {
        if (!ready) return;
        if (event.key === "Enter") {
            event.preventDefault();
            onSubmit();
        } else if (["ArrowLeft","ArrowRight","Home","End"].includes(event.key) && !event.shiftKey) {
            event.preventDefault();
            select(event.key === "Home" ? 0 : event.key === "End" ? value.length :
                input.current.selectionStart + (event.key==="ArrowLeft" ? -1 : 1));
        }
    }
    return <div className="ev-row">
        <Motion.div aria-hidden="true" className="ev-track" style={{rotate:timeline.spin}}>
            {slots.map((_,i)=><Slot key={i} index={i} timeline={timeline} digit={code[i]}
                invalid={clearing} />)}
        </Motion.div>
        <span aria-hidden="true" className="ev-active" data-active={focused && ready && !clearing}
            style={{transform:"translateX("+(Math.min(cursor,5)*17)+"cqw)"}}/>
        <input ref={input} className="ev-input" aria-label="Six-digit email verification code"
            aria-describedby={messageId} aria-invalid={state.issue?.kind==="invalid"}
            autoComplete="one-time-code" inputMode="numeric" type="text" pattern="[0-9]{6}"
            value={value} readOnly={!ready} tabIndex={ready ? 0 : -1}
            onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
            onSelect={event=>setCursor(event.currentTarget.selectionStart)}
            onPointerDown={event=>{
                if (!ready) return;
                event.preventDefault();
                const rect = event.currentTarget.getBoundingClientRect();
                input.current.focus({preventScroll:true});
                select(Math.min(5,Math.floor(6*(event.clientX-rect.left)/rect.width)));
            }}
            onKeyDown={keyDown} onPaste={ready ? paste : undefined}
            onChange={event=>{
                const field = event.currentTarget;
                const digits = field.value.replace(/\D/g,"");
                const inserted = event.nativeEvent.data?.replace(/\D/g,"");
                if (inserted?.length === 6) replace(inserted,6);
                else if (digits !== value) replace(digits,field.selectionStart);
            }} />
        {success && <svg aria-hidden="true" className="ev-check" viewBox="0 0 48 48">
            <Motion.path d="M10 24 L20 34 L38 14" fill="none" stroke="currentColor"
                strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"
                style={{pathLength,opacity:ink}} />
        </svg>}
    </div>;
}
