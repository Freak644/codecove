import { Link } from "react-router-dom";

export default function MenuLICon ({crntLiInfo, crntTab}) {
    let {expPath, pTxt, svgCom:Icon,svgClass, isDot = false, count = null} = crntLiInfo;
    return(
        <li className={crntTab === (crntLiInfo.tab || expPath) ? "activeLiContainer" : ""}>
            <Link to={crntLiInfo.to || `/${expPath}`} aria-label={expPath}>
                <Icon className={svgClass ? svgClass : "svgAnim"} />
                <div className="menuTxtDiv">
                    <span>{expPath}</span>
                    <p>{pTxt}</p>
                </div>
                {isDot && <div className="dotdot"/>}
                {count !== null && <div className={`countDot ${expPath === "Notification" || expPath === "Mentions" ? "bg-green-600" : ""} ${expPath === "Messages" ? "bg-indigo-600/90" : ""}`}>
                    {count}    
                </div>}
            </Link>
        </li>
    )
}