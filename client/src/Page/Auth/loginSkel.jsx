import { Shape, Wait } from "../../components/loading/Shapes";
import { Step } from "./AuthFields";

export default function LoginSkeleton({signup}) {
    return <Wait className="auth-form" label={signup ? "Loading signup" : "Loading recovery"}>
        {signup ? <Step number={1}/> : <h1>Reset password</h1>}
        {(signup ? ["Display name","Username","Email","Age"] : ["Email"]).map(label =>
            <div key={label}><label>{label}</label><div className="auth-input"><Shape w="60%"/></div></div>)}
        <button disabled className="btn auth-primary">Continue</button>
        <Shape w="50%"/>
    </Wait>;
}
