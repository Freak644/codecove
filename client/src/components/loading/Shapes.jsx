export function Wait({ label, className = "", children, ...props }) {
    return (
        <div className={"wait " + className} role="status" aria-label={label} aria-busy="true" {...props}>
            {children}
        </div>
    );
}

export function Shape({ w, h, round = false, className = "" }) {
    return (
        <span
            aria-hidden="true"
            className={"wait-shape " + className}
            style={{ width: w, height: h, borderRadius: round ? "50%" : undefined }}
        />
    );
}

export function Lines({ count = 3 }) {
    return (
        <div className="wait-lines" aria-hidden="true">
            {Array.from({ length: count }, (_, i) => (
                <Shape key={i} w={i === count - 1 ? "64%" : "94%"} />
            ))}
        </div>
    );
}

export function Row({ size = 40 }) {
    return (
        <div className="wait-row" aria-hidden="true">
            <Shape w={size} h={size} round />
            <Lines count={2} />
            <Shape w="12%" />
        </div>
    );
}

export function Rows({ count = 5, label = "Loading", ...props }) {
    return (
        <Wait className="wait-rows" label={label} {...props}>
            {Array.from({ length: count }, (_, i) => (
                <Row key={i} />
            ))}
        </Wait>
    );
}
