import { Route, Routes } from "react-router-dom";
import CheckInfo from "../../Page/Auth/checkinfo";
import ResetBase from "../../Page/Auth/resetPasswordEL/resetBase";
import Merge from "../../Page/Auth/Merge/baseMerge";
import { GuardianDecision, ProviderSignup } from "../../Page/Auth/Eligibility";
export default function NoAnimRoutes() {
    return (
        <>
            <Routes location={location.state?.background || location}>
                <Route
                    path="/CheckInfo/:token"
                    element={
                        <div className="my-scroll flex items-center absolute bg-skin-bg/30 backdrop-blur-lg justify-center h-screen-vh w-screen">
                            {<CheckInfo />}
                        </div>
                    }
                />
                <Route path="/resetPassword/:token" element={<ResetBase />} />
                <Route path="/userfound" element={<Merge />} />
                <Route path="/guardian" element={<GuardianDecision />} />
                <Route path="/complete-signup" element={<ProviderSignup />} />
            </Routes>
        </>
    );
}
