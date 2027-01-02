import { Eye, EyeOff, Lock, ArrowRight } from "lucide-react";

export function PasswordField({toggle,forgot,label="Password",...input}) {
    const hidden = input.type === "password";
    return <div>
        <div className="auth-label"><label htmlFor={input.id}>{label}</label>
            {forgot && <button type="button" className="auth-link" onClick={forgot}>Forgot password?</button>}
        </div>
        <div className="auth-input"><Lock/>
            <input required placeholder="Enter your password" {...input}/>
            <button type="button" onClick={toggle} aria-label={hidden ? "Show password" : "Hide password"}>
                {hidden ? <Eye/> : <EyeOff/>}
            </button>
        </div>
    </div>;
}

export function Step({number}) {
    return <header>
        Step {number} of 2
        <div className="auth-bars"><i className="filled"/><i className={number===2 ? "filled" : ""}/></div>
        <h1>{number===1 ? "Create your account" : "Finish your profile"}</h1>
    </header>;
}

export function Submit({children,disabled,busy}) {
    return <button type="submit" className="btn auth-primary" disabled={disabled}>
        {busy || <>{children}<ArrowRight aria-hidden="true"/></>}
    </button>;
}

export function Field({label,icon,id,...props}) {
    const Icon = icon;
    return <div>
        <label htmlFor={id}>{label}</label>
        <div className="auth-input"><Icon aria-hidden="true"/><input id={id} name={id} required {...props}/></div>
    </div>;
}
