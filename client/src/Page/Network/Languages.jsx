import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { projectLanguages } from "../../../../server/shared/projectLanguages";

const primary = ["Rust", "Python", "C", "C#", "Java", "TypeScript"];
const more = projectLanguages.filter((language) => !primary.includes(language));
const colors = {
    Rust: "#ff942f",
    Python: "#36c6f1",
    C: "#a7abb4",
    "C#": "#3dd662",
    Java: "#fa5638",
    TypeScript: "#239df8",
    JavaScript: "#f6d34d",
    Go: "#44d3dc",
    "C++": "#df688d",
    CSS: "#a782f6",
    HTML: "#f88760",
};

export function Language({ name }) {
    const color = colors[name] || "hsl(" + ((name.charCodeAt(0) * 29 + name.length * 17) % 360) + " 74% 68%)";
    return (
        <>
            <i className="net-dot" style={{ backgroundColor: color }} aria-hidden="true" />
            {name}
        </>
    );
}

export function Languages({ selected, onChange }) {
    const [open, setOpen] = useState(false);
    const panel = useRef(null);
    const toggle = useRef(null);
    useEffect(() => {
        if (!open) return;
        panel.current?.scrollIntoView({ block: "nearest" });
        function outside(e) {
            if (!panel.current?.contains(e.target) && !toggle.current?.contains(e.target)) setOpen(false);
        }
        function escape(e) {
            if (e.key === "Escape") {
                setOpen(false);
                toggle.current.focus();
            }
        }
        document.addEventListener("pointerdown", outside);
        document.addEventListener("focusin", outside);
        document.addEventListener("keydown", escape);
        return () => {
            document.removeEventListener("pointerdown", outside);
            document.removeEventListener("focusin", outside);
            document.removeEventListener("keydown", escape);
        };
    }, [open]);
    function filter(name) {
        const active = selected.includes(name);
        return (
            <button
                key={name}
                aria-pressed={active}
                onClick={() =>
                    onChange(active ? selected.filter((item) => item !== name) : [...selected, name])
                }
            >
                <Language name={name} />
                {active && <Check size={15} />}
            </button>
        );
    }
    return (
        <div className="net-filters" role="group" aria-label="Filter by all selected languages">
            <button aria-pressed={!selected.length} onClick={() => onChange([])}>
                All languages
            </button>
            {primary.map(filter)}
            {selected.filter((name) => more.includes(name)).map(filter)}
            <button
                ref={toggle}
                aria-expanded={open}
                aria-controls={open ? "net-options" : undefined}
                onClick={() => setOpen(!open)}
            >
                More <ChevronDown size={17} />
            </button>
            {open && (
                <div ref={panel} id="net-options" className="net-options my-scroll-visible">
                    {more.map(filter)}
                </div>
            )}
        </div>
    );
}
