import { useParams } from "react-router-dom";
import MyProfile from "./miniComponnets/profile";
import "./profile.css";

export default function MainLapCom() {
    const { username } = useParams();
    return <main className="lab-page my-scroll bg-skin-bg text-skin-text">
        <MyProfile key={username} />
    </main>;
}
