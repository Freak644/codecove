import { useEffect, useRef, useState } from "react";
import "./authenticator.css";

// One native field for keyboard entry, paste, assistive technology and mobile autofill.
export default function AuthenticatorCode({value, onChange, disabled, recovery = false}) {
    const input = useRef(null);
    const [position,setPosition] = useState(0);
    useEffect(()=>{
        if (!disabled) input.current?.focus({preventScroll:true});
    },[disabled]);
    if (recovery) return <input ref={input} className="factor-recovery-input" type="text" required autoFocus
        aria-label="Recovery code" placeholder="Single-use recovery code" autoComplete="off" spellCheck={false}
        value={value} disabled={disabled} onChange={e=>onChange(e.target.value.replace(/[\s-]/g,"").slice(0,24))}/>;
    return <div className="factor-digits" onClick={event=>{
        const slot = event.target.closest("[data-index]");
        if (!slot || disabled) return;
        const i = Math.min(Number(slot.dataset.index),value.length);
        input.current.focus();
        input.current.setSelectionRange(i,Math.min(i+1,value.length));
        setPosition(i);
    }}>
        <input ref={input} type="text" inputMode="numeric" autoComplete="one-time-code"
            required pattern="[0-9]{6}" autoFocus aria-label="6-digit authenticator code"
            value={value} disabled={disabled}
            onSelect={e=>setPosition(e.target.selectionStart)}
            onPaste={e=>{
                const code = e.clipboardData.getData("text").replace(/\s/g,"");
                if (/^\d{6}$/.test(code)) { e.preventDefault(); onChange(code); setPosition(6); }
            }}
            onChange={e=>{
                const code = e.target.value.replace(/\D/g,"").slice(0,6);
                onChange(code);
                setPosition(Math.min(e.target.selectionStart,code.length));
            }}/>
        {Array.from({length:6},(_,i)=><span key={i} aria-hidden="true" data-index={i}
            data-current={Math.min(position,5)===i}>{value[i]}</span>)}
    </div>;
}
