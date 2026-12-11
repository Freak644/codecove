import { useEffect, useState } from "react";

const mobileQuery = "(max-width: 600px)";

export default function MenuLayout({ children, mobileContent }) {
    const [isMobile, setMobile] = useState(() => window.matchMedia(mobileQuery).matches);

    useEffect(() => {
        const media = window.matchMedia(mobileQuery);
        const update = () => setMobile(media.matches);
        media.addEventListener("change", update);
        update();
        return () => media.removeEventListener("change", update);
    }, []);

    return (
        <div className={`${isMobile ? "mobileMenu" : "menuDiv relative left-2 min-h-0 flex-1 w-[16vw] flex-col gap-1 border border-gray-600/15"}
            no-copy z-20 flex items-center bg-purple-950/10 backdrop-blur-lg`}>
            {isMobile ? mobileContent : children}
        </div>
    );
}
