import { useState } from "react";
import VerifyCon from "./verifyConEL";
import ChangePassword from "./changePassword";
import AccountPanel from "../AccountPanel";

export default function ResetBase() {
    const [verified, set] = useState(false);
    return (
        <AccountPanel stage="recover" step={String(verified)}>
            {verified ? <ChangePassword /> : <VerifyCon toggle={() => set(true)} />}
        </AccountPanel>
    );
}
