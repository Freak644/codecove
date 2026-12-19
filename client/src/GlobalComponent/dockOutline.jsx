import { useLayoutEffect, useState } from "react";
import { motion, useSpring, useTransform } from "framer-motion";

// Keep the original outline's coordinate system and 47-unit corner radii.
const width = 890;
const corner = 48;
const rise = 39;
const spring = { stiffness: 350, damping: 33, mass: 0.8, restDelta: 0.03, restSpeed: 0.5 };

// Measure each side from its nearest edge so Home and Profile mirror each other.
function shoulder(distance, height) {
    const span = Math.min(108, distance - corner);
    const blend = Math.min(1, (108 - span) / 60);
    const lift = height * blend;
    const join = 40 - lift * 0.7;
    const handle = 51 - 36 * blend;

    // As the hill reaches the corner, tilt their shared tangent together.
    // The corner's horizontal control arm is 26 units (48 - 22).
    const slope = lift / 74;
    return {
        start: distance - span,
        join,
        cornerY: join + 26 * slope,
        controlX: distance - span + handle,
        controlY: join - handle * slope,
        crest: distance - (61 - 44 * blend),
    };
}

function outlinePath([center, height]) {
    const x = Math.max(corner, Math.min(width - corner, center));
    const elevation = Math.max(0, Math.min(rise, height));
    const peak = 40 - elevation;
    const left = shoulder(x, elevation);
    const right = shoulder(width - x, elevation);

    const hill = elevation === 0 ? "" : `
        H${left.start}
        C${left.controlX} ${left.controlY} ${left.crest} ${peak} ${x} ${peak}
        C${width - right.crest} ${peak} ${width - right.controlX} ${right.controlY} ${width - right.start} ${right.join}`;

    return `M1 87
        C1 61 22 ${left.cornerY} 48 ${left.join}
        ${hill} H842
        C868 ${right.cornerY} 889 61 889 87
        V146 A47 47 0 0 1 842 193
        H48 A47 47 0 0 1 1 146 Z`;
}

function AnimatedOutline({ target }) {
    const center = useSpring(target ?? corner, spring);
    const height = useSpring(target == null ? 0 : rise, spring);
    const path = useTransform([center, height], outlinePath);

    useLayoutEffect(() => {
        const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
        function update() {
            if (preference.matches) {
                center.jump(target ?? center.get());
                height.jump(target == null ? 0 : rise);
            } else if (target == null) {
                height.set(0);
            } else {
                // A flat outline can reposition invisibly before rising.
                if (height.get() < 0.1) center.jump(target);
                else center.set(target);
                height.set(rise);
            }
        }
        update();
        preference.addEventListener("change", update);
        return () => preference.removeEventListener("change", update);
    }, [target, center, height]);

    return (
        <svg className="dock-outline" viewBox={`0 0 ${width} 194`} preserveAspectRatio="none" aria-hidden="true">
            <motion.path vectorEffect="non-scaling-stroke" d={path} />
        </svg>
    );
}

export default function DockOutline({ navigation, activeIndex }) {
    const [centers, setCenters] = useState(null);

    useLayoutEffect(() => {
        const nav = navigation.current;
        const links = Array.from(nav.children);
        function measure() {
            const bounds = nav.getBoundingClientRect();
            if (!bounds.width) return;
            setCenters(links.map(link => {
                const item = link.getBoundingClientRect();
                return (item.left - bounds.left + item.width / 2) * width / bounds.width;
            }));
        }
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(nav);
        links.forEach(link => observer.observe(link));
        return () => observer.disconnect();
    }, [navigation]);

    // Initialize the springs at the measured destination before the first paint.
    return centers && <AnimatedOutline target={centers[activeIndex]} />;
}
