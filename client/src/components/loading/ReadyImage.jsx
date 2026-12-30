import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

// Remount only the image when the URL changes. Even a cached load can
// finish before React attaches the event handler.
function ImageRequest({ onError, onReady, className = "", retry, ...props }) {
    const ref = useRef(null);
    const [state, set] = useState("loading");
    const [attempt, restart] = useState(0);
    const callbacks = useRef();
    useLayoutEffect(() => {
        callbacks.current = { onError, onReady };
    });
    useLayoutEffect(() => {
        const img = ref.current;
        if (!img || !props.src) return;
        let active = true;
        function failed() {
            if (!active) return;
            set("error");
            callbacks.current.onError?.({ currentTarget: img });
        }
        async function loaded() {
            try {
                await img.decode?.();
                if (!img.naturalWidth) return failed();
            } catch {
                return failed();
            }
            if (!active) return;
            set("ready");
            callbacks.current.onReady?.(img);
        }
        if (img.complete) void loaded();
        else {
            img.addEventListener("load", loaded);
            img.addEventListener("error", failed);
        }
        return () => {
            active = false;
            img.removeEventListener("load", loaded);
            img.removeEventListener("error", failed);
        };
    }, [attempt, props.src]);

    return (
        <>
            <img
                key={attempt}
                ref={ref}
                decoding="async"
                {...props}
                className={
                    className +
                    (state === "ready" ? "" : state === "loading" ? " media-wait" : " media-failed")
                }
            />
            {retry && state === "error" && (
                <button
                    type="button"
                    className="media-retry"
                    onClick={(event) => {
                        event.stopPropagation();
                        set("loading");
                        restart((n) => n + 1);
                    }}
                >
                    Retry image
                </button>
            )}
        </>
    );
}

export default function ReadyImage(props) {
    return <ImageRequest key={props.src} {...props} />;
}

// Keep retry outside the link. Both states occupy the same aspect-ratio box.
function Thumbnail({ src, ...link }) {
    const [failed, setFailed] = useState(false);
    return failed ? (
        <button type="button" className={link.className} onClick={() => setFailed(false)}>
            Retry image
        </button>
    ) : (
        <Link {...link}>
            <ReadyImage src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
        </Link>
    );
}

export function ThumbnailLink(props) {
    return <Thumbnail key={props.src} {...props} />;
}
