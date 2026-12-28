import { useId } from "react";
import { AnimatePresence, motion as Motion, useTransform } from "framer-motion";
import { getGradientColors } from "../../utils/getGradnt";
import useEmailVerification from "./useEmailVerification";
import { useVerificationMotion } from "./verificationAnimations";
import AnimatedOTPInput from "./AnimatedOTPInput";
import VerificationEnvelope from "./VerificationEnvelope";
import "./verification.css";

function Sending() {
    return <span role="status" className="ev-sending">Sending code...<i aria-hidden="true"/></span>;
}

// The render prop keeps the original form mounted and sized throughout the fold.
// A parent can supply an existing send receipt to resume without another request.
export default function EmailVerification(props) {
    const { email, children, purpose, onCancel, onChangeEmail, autoVerify = true,
        submitLabel = "Verify", buttonClass = "btn", onCollect } = props;
    const state = useEmailVerification(props);
    const { phase, issue, editable, resendIn, retryIn, expired, code } = state;
    const timeline = useVerificationMotion(phase,state.finish);
    const [,accent,highlight] = getGradientColors();
    const messageId = useId();
    const sending = phase === "sending";
    const entry = phase === "idle" || sending;
    const checking = phase === "morphingToLoader" || phase === "verifying";
    const success = phase === "verificationSuccess" || phase === "completed";
    const failure = phase === "verificationFailed" || (issue && !entry);
    const resending = phase === "resending";
    const canSubmit = editable && !expired && !retryIn && code.length === 6 && phase !== "restoringOTP";
    const heading = success ? "You’re verified" : checking ? "Checking your code" :
        failure ? "Let’s try again" : "Check your email";
    const error = issue || state.result?.issue;
    const message = success ? "Your email is confirmed." : checking ? "" :
        error?.kind === "limited" ? error.message :
        expired || error?.kind === "expired" ? "Code expired. Request a new one." :
        error?.message || "Enter the code sent to";
    const fade = useTransform(timeline.fold,[0,.31],[1,0]);
    const shrink = useTransform(timeline.fold,[0,.36],[1,.82]);
    const appear = useTransform(timeline.reveal,[.38,.8],[0,1]);
    const controls = editable || resending;
    const fallback = !children && entry;
    const submit = () => {
        if (!canSubmit) return;
        if (onCollect) onCollect(code);
        else state.verify(code);
    };
    return <div className={`ev-shell text-skin-text ${props.className || ""}`} data-phase={phase}
        data-purpose={purpose} style={{"--ev-accent":accent,"--ev-highlight":highlight}}>
        {children && <Motion.div className="ev-origin" inert={!entry} style={{opacity:fade,scale:shrink}}>
            {children({ send:state.send, sending, disabled:!entry || sending || resendIn>0,
                label:sending ? <Sending/> : resendIn>0 ? `Retry in ${resendIn}s` : null })}
            {entry && issue && <p className="ev-error" role="alert">{issue.message}</p>}
        </Motion.div>}
        {fallback && <div className="ev-start">
            <button type="button" className={buttonClass} disabled={sending || !!resendIn}
                onClick={()=>state.send()}>{sending ? <Sending/> : resendIn ? `Retry in ${resendIn}s` : "Send code"}</button>
            {issue && <p role="alert" className="ev-error">{issue.message}</p>}
            {onCancel && <button type="button" className="text-btn" onClick={()=>state.reset(onCancel)}>Cancel</button>}
        </div>}
        {!entry && <div className="ev-panel bg-skin-bg text-skin-text">
            <VerificationEnvelope {...timeline}/>
            <Motion.div className="ev-copy" style={{opacity:appear}}>
                <div role="status" aria-live="polite" className="ev-title">
                    <AnimatePresence mode="wait" initial={false}>
                        <Motion.h2 key={heading} initial={{opacity:0,y:timeline.reduced ? 0 : 5}}
                            animate={{opacity:1,y:0}} exit={{opacity:0}}
                            transition={{duration:timeline.reduced ? 0 : .16}}>{heading}</Motion.h2>
                    </AnimatePresence>
                </div>
                <div id={messageId} role={failure || expired ? "alert" : undefined}
                    className={failure || expired ? "ev-error" : ""}>{message}</div>
                {!checking && !success && !failure && !expired && <div className="ev-address" title={email}>{email}</div>}
            </Motion.div>
            <AnimatedOTPInput state={state} timeline={timeline} messageId={messageId} onSubmit={submit}/>
            <Motion.div className="ev-actions" inert={!controls}
                initial={{opacity:0}} animate={{opacity:controls ? 1 : 0}}
                transition={{duration:timeline.reduced ? 0 : .18}}>
                <div className="ev-links">
                    {onChangeEmail && <button type="button" className="text-btn" onClick={()=>state.reset(onChangeEmail)}>
                        {props.changeLabel || "Change email"}</button>}
                    {onCancel && <button type="button" className="text-btn" onClick={()=>state.reset(onCancel)}>Cancel</button>}
                    {(props.onResend || props.onSend) && <button type="button" className="text-btn"
                        disabled={!editable || resendIn>0} onClick={()=>state.send()}>
                        {resending ? <Sending/> : resendIn ? `Resend in ${resendIn}s` : "Resend"}</button>}
                </div>
                {(!autoVerify || (code.length===6 && !expired && phase==="enteringOTP")) &&
                    <button type="button" className={buttonClass} disabled={!canSubmit} onClick={submit}>
                        {retryIn ? `Retry in ${retryIn}s` : autoVerify ? "Try again" : submitLabel}
                    </button>}
            </Motion.div>
        </div>}
    </div>;
}
