import { lazy, Suspense } from "react";
import UserNameEl from "./Nameuser";
import PasswordSkeleton from "./PasswordSkeleton";
import CompAnim from "../../../assets/animations/compAnimation";
import { toggleMini } from "../../../lib/tabToggle";

const CpassEL = lazy(() => import("./picPassEl"));

export default function SginUp() {
    const showPassword = toggleMini(state => state.isMiniTab.passDiv);
    return (
        <div className="underTaker">
            <div className="baseSginComponent flex items-center justify-center p-2.5">
                <CompAnim key={showPassword ? "passDiv" : "username"}>
                    {showPassword ? (
                        <Suspense fallback={<PasswordSkeleton />}>
                            <CpassEL />
                        </Suspense>
                    ) : <UserNameEl />}
                </CompAnim>
            </div>
        </div>
    );
}
