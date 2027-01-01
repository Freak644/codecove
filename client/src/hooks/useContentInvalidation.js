import { useEffect } from "react";

export function useContentInvalidation(onRemove) {
    useEffect(() => {
        const handle = event => onRemove(event.detail);
        window.addEventListener("invalidateContent", handle);
        return () => window.removeEventListener("invalidateContent", handle);
    }, [onRemove]);
}
