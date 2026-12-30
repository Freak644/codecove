import ReadyImage from "../../components/loading/ReadyImage";
import { useEffect, useRef, useState } from "react";
import { Rotate3D } from "lucide-react";
import { designs } from "./catalog";

export default function BadgeViewer({ badge }) {
    const canvas = useRef(null);
    const graphics = useRef(null);
    const [ready, setReady] = useState(false);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        const element = canvas.current;
        const fallback = () => setFailed(true);
        element.addEventListener("webglcontextlost", fallback);
        if (element.getContext("webgl2", { antialias:true, alpha:true })) {
            import("./renderer").then(({ badgeRenderer }) => {
                if (!active) return;
                graphics.current = badgeRenderer(element);
                setReady(true);
            }).catch(fallback);
        }
        return () => {
            active = false;
            element.removeEventListener("webglcontextlost", fallback);
            graphics.current?.dispose();
            graphics.current = null;
        };
    }, []);

    useEffect(() => {
        if (!ready || failed) return;
        const element = canvas.current;
        const stage = graphics.current;
        const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
        let yaw = -.11, pitch = .06, drag, frame, visible = false, manual = false;
        try {
            stage.select(badge.code);
        } catch {
            setFailed(true);
            return;
        }
        function draw() {
            stage.draw(yaw,pitch);
        }
        function idle(now) {
            yaw = -.11 + .25*Math.sin(now/1420);
            pitch = .055 + .049*Math.sin(now/1000);
            draw();
            frame = requestAnimationFrame(idle);
        }
        function refresh() {
            cancelAnimationFrame(frame);
            if (visible && !manual && !motion.matches) frame = requestAnimationFrame(idle);
            else draw();
        }
        const resize = new ResizeObserver(() => {
            stage.resize(Math.min(900, Math.ceil(element.clientWidth * window.devicePixelRatio)));
            draw();
        });
        const observe = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            refresh();
        });
        function start(e) {
            cancelAnimationFrame(frame);
            manual = true;
            drag = { x:e.clientX, y:e.clientY, yaw, pitch };
            element.setPointerCapture(e.pointerId);
        }
        function move(e) {
            if (!element.hasPointerCapture(e.pointerId) || !drag) return;
            yaw = drag.yaw + (e.clientX - drag.x) * .017;
            pitch = Math.max(-1.1,Math.min(1.1,drag.pitch + (e.clientY - drag.y) * .009));
            draw();
        }
        function keyboard(e) {
            if (!["ArrowLeft","ArrowRight","Home"].includes(e.key)) return;
            e.preventDefault();
            cancelAnimationFrame(frame);
            manual = true;
            if (e.key === "Home") { yaw = 0; pitch = 0; }
            else yaw += e.key === "ArrowLeft" ? -.32 : .32;
            draw();
        }
        resize.observe(element);
        observe.observe(element);
        element.addEventListener("pointerdown", start);
        element.addEventListener("pointermove", move);
        element.addEventListener("keydown", keyboard);
        motion.addEventListener("change", refresh);
        return () => {
            cancelAnimationFrame(frame);
            resize.disconnect();
            observe.disconnect();
            element.removeEventListener("pointerdown", start);
            element.removeEventListener("pointermove", move);
            element.removeEventListener("keydown", keyboard);
            motion.removeEventListener("change", refresh);
        };
    }, [badge.code, ready, failed]);

    const live = ready && !failed;
    return <div className="ach-viewer">
        {!live && <ReadyImage src={badge.badge_url} alt={designs[badge.code].name} />}
        <canvas ref={canvas} hidden={!live} tabIndex={live ? 0 : -1}
            aria-label={designs[badge.code].name + " 3D badge. Drag or use left and right arrows to rotate. Home resets."} />
        {live && <small><Rotate3D size={16} /> Drag to rotate</small>}
    </div>;
}
