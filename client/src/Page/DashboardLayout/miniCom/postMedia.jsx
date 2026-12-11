import { lazy, Suspense, useEffect, useRef, useState } from "react";

const ImageSlider = lazy(() => import("../../Promulgation/sliderCom"));

// The slider preloads its album on mount. Wait until its frame approaches the
// viewport so offscreen albums don't compete with the post being read.
export default function PostMedia(props) {
    const frame = useRef(null);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        if (!("IntersectionObserver" in window)) {
            setVisible(true);
            return;
        }
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                setVisible(true);
                observer.disconnect();
            }
        }, { rootMargin: "150px 0px" });
        observer.observe(frame.current);
        return () => observer.disconnect();
    }, []);

    const placeholder = <div aria-hidden="true" className="h-full w-full rounded-2xl bg-gray-500/20 motion-safe:animate-pulse" />;
    return (
        <div ref={frame} className="h-full w-full">
            {visible ? <Suspense fallback={placeholder}><ImageSlider fill {...props} /></Suspense> : placeholder}
        </div>
    );
}
