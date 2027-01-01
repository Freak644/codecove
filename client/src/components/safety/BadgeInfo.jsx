import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BadgeCheck, Crown, ShieldCheck } from "lucide-react";
import "./badgeInfo.css";

const badges = {
    founder: {
        Icon: Crown,
        color: "text-purple-500",
        label: "Owner",
        title: "Founder",
        detail: "This is the public account of EchoNexy’s founder.",
    },
    staff: {
        Icon: ShieldCheck,
        color: "text-emerald-500",
        label: "Admin",
        title: "Admin",
        detail: "This account belongs to an active member of the EchoNexy admin team.",
    },
    verified: {
        Icon: BadgeCheck,
        color: "text-sky-500",
        label: "Verified",
        title: "Verified user",
        detail: "EchoNexy has verified this account. Verification alone doesn’t grant admin access.",
    },
};

// Keyboard focus and pointer hover can land on different badges.
let dismissActive;

export default function BadgeInfo({ type }) {
    const { Icon, color, label, title, detail } = badges[type];
    const [open, setOpen] = useState(false);
    const id = useId();
    const anchor = useRef(null);
    const tooltip = useRef(null);

    useLayoutEffect(() => {
        if (!open) return;
        const tip = tooltip.current;
        const rect = anchor.current.getBoundingClientRect();
        const left = rect.left + (rect.width - tip.offsetWidth) / 2;
        const above = rect.top >= tip.offsetHeight + 8;
        const rightLimit = document.documentElement.clientWidth - tip.offsetWidth - 8;
        tip.style.left = Math.max(8, Math.min(left, rightLimit)) + "px";
        tip.style.top = (above ? rect.top - tip.offsetHeight : rect.bottom) + "px";

        const close = () => setOpen(false);
        dismissActive?.();
        dismissActive = close;
        function outside(event) {
            if (!anchor.current.contains(event.target) && !tip.contains(event.target)) close();
        }
        function escape(event) {
            if (event.key === "Escape") close();
        }
        const controller = new AbortController();
        const { signal } = controller;
        document.addEventListener("pointerdown", outside, { capture: true, signal });
        document.addEventListener("keydown", escape, { signal });
        window.addEventListener("scroll", close, { capture: true, signal });
        window.addEventListener("resize", close, { signal });
        return () => {
            if (dismissActive === close) dismissActive = undefined;
            controller.abort();
        };
    }, [open]);

    // Most bylines are profile links. Inspecting a badge must not follow them.
    function inspect(event) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(true);
    }

    return (
        <span
            ref={anchor}
            role="img"
            aria-label={label}
            aria-describedby={open ? id : undefined}
            tabIndex={0}
            className={"account-badge " + color}
            onPointerEnter={event => {
                if (event.pointerType !== "touch") setOpen(true);
            }}
            onPointerLeave={event => {
                if (event.pointerType !== "touch") setOpen(false);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onClick={inspect}
            onKeyDown={event => {
                if (event.key === "Enter" || event.key === " ") inspect(event);
            }}
        >
            <Icon size={16} aria-hidden="true" />
            {open && createPortal(
                <span ref={tooltip} id={id} role="tooltip" className="badge-info" onClick={inspect}>
                    <span className="badge-info-card bg-skin-bg text-skin-text">
                        <strong><Icon size={18} className={color} aria-hidden="true" />{title}</strong>
                        <span>{detail}</span>
                    </span>
                </span>,
                document.body,
            )}
        </span>
    );
}
