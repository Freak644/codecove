import { Link } from "react-router-dom";
import { Trophy } from "lucide-react";
import { useCollection } from "../../Achievements/useCollection";
import { designs } from "../../Achievements/catalog";

export default function MainAchievments({ username }) {
    const { data } = useCollection(username || null);
    if (!data) return null;
    const earned = data.badges.filter(badge => badge.achieved_at);
    return <Link className="flex flex-col items-center px-2 text-xs text-skin-text hover:underline"
        to={data.own ? "/Achievements" : "/Achievements/" + encodeURIComponent(username)}>
        <span className="flex flex-wrap justify-center items-center gap-1"><Trophy size={15} className="text-amber-400" />
            Achievements {earned.length}/{data.badges.length}
        </span>
        <span className="grid grid-cols-3">
            {earned.map(badge => <img key={badge.code} className="w-12" src={badge.badge_url}
                title={designs[badge.code].name} alt={designs[badge.code].name} />)}
        </span>
    </Link>;
}
