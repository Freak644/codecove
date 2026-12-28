import { linkMentions } from "../../../../server/shared/mentions";
// Caption.jsx
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";

const TEXT_CLASSES =
  "wrap-break-word text-sm tracking-wider [&_p]:m-0 [&_h1]:m-0 [&_h2]:m-0 [&_h3]:m-0 [&_ul]:m-0 [&_ol]:m-0";

/**
 * @param {Object} props
 * @param {string} [props.markdown=""] - Raw caption text.
 * @param {number|null} [props.collapsedLines=2] - Whole lines shown when collapsed. Pass null for full text.
 * @param {number} [props.lineHeight=1.5] - Must match the applied line-height.
 * @param {string} [props.className=""] - Extra classes for the wrapper.
 */
export function Caption({
  markdown = "",
  collapsedLines = 2,
  lineHeight = 1.5,
  className = "",
}) {
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const measurerRef = useRef(null);
  const contentId = useId();

  const lines = collapsedLines === null ? null : Math.max(1, Math.floor(collapsedLines));

  const html = useMemo(() => {
    const raw = marked.parse(linkMentions(markdown ?? ""), { async: false, breaks: true });
    return DOMPurify.sanitize(raw, { USE_PROFILES: { html: true } });
  }, [markdown]);

  // The hidden measurer is never clamped, so its height is always the full
  // caption height. That keeps the overflow check correct in both states.
  const measure = useCallback(() => {
    const el = measurerRef.current;
    if (!el) return;
    const fontSize = parseFloat(getComputedStyle(el).fontSize);
    const collapsedPx = lines * lineHeight * fontSize;
    setIsOverflowing(el.offsetHeight > collapsedPx + 1);
  }, [lines, lineHeight]);

  useLayoutEffect(() => {
    const el = measurerRef.current;
    if (!el) return;

    measure();

    const ro = new ResizeObserver(() => measure());
    ro.observe(el);

    let active = true;
    document.fonts?.ready.then(() => {
      if (active) measure();
    });

    return () => {
      active = false;
      ro.disconnect();
    };
  }, [html, measure]);

  const isClamped = lines !== null && !expanded && isOverflowing;

  return (
    <div className={`relative ${className}`}>
      {/* Hidden, unclamped copy used only for measuring */}
      {lines !== null && <div
        ref={measurerRef}
        aria-hidden="true"
        inert
        className={`${TEXT_CLASSES} invisible pointer-events-none absolute inset-x-0 top-0`}
        style={{ lineHeight }}
        dangerouslySetInnerHTML={{ __html: html }}
      />}

      <div
        id={contentId}
        inert={isClamped}
        className={`${TEXT_CLASSES} cursor-text overflow-hidden`}
        style={{
          lineHeight,
          ...(isClamped
            ? {
                display: "-webkit-box",
                WebkitBoxOrient: "vertical",
                WebkitLineClamp: lines,
                lineClamp: String(lines),
              }
            : null),
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />

      {lines !== null && (isOverflowing || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 text-sm font-medium text-blue-600 hover:underline"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}
