import { cjk } from "@streamdown/cjk";
import { code } from "@streamdown/code";
import { math } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";
import type { Element, ElementContent } from "hast";
import type { ComponentProps, ReactNode } from "react";
import { memo, useEffect, useRef, useState } from "react";
import { Streamdown } from "streamdown";

import { cn } from "@/lib/utils";

export type MessageResponseRendererProps = ComponentProps<typeof Streamdown>;

const streamdownPlugins = { cjk, code, math, mermaid };

function cleanStreamingTail(text: string): string {
  let out = text.replace(/^(?:[ \t]*(?:[-*+•◦▪]|\d+[.)])[ \t]*\r?\n)+/gm, "");
  let prev: string;
  do {
    prev = out;
    out = out
      .replace(/(?:\r?\n|^)[ \t]*(?:[-*+•◦▪]|\d+[.)])[ \t]*$/, "")
      .replace(/(?:\r?\n|^)[ \t]*#{1,6}[ \t]*$/, "")
      .replace(/(?:\r?\n)[ \t]*\|[\s|:-]*$/, "")
      .replace(/[ \t]+\*{1,2}$/, "");
  } while (out !== prev);
  return out;
}

function advanceWordBoundary(text: string, fromIndex: number, wordsToAdvance: number): number {
  let idx = fromIndex;
  const len = text.length;
  for (let w = 0; w < wordsToAdvance && idx < len; w += 1) {
    while (idx < len && /\s/.test(text[idx]!)) idx += 1;
    while (idx < len && !/\s/.test(text[idx]!)) idx += 1;
  }
  return idx;
}

function useWordPacedText(
  targetText: string,
  isStreaming: boolean,
): { visibleText: string; isTyping: boolean } {
  const [displayedLen, setDisplayedLen] = useState(() =>
    isStreaming ? 0 : targetText.length,
  );
  const targetRef = useRef(targetText);
  const displayedLenRef = useRef(displayedLen);
  const lastStepTimeRef = useRef(0);
  targetRef.current = targetText;
  displayedLenRef.current = displayedLen;

  useEffect(() => {
    if (targetText.length < displayedLenRef.current) {
      displayedLenRef.current = targetText.length;
      lastStepTimeRef.current = 0;
      setDisplayedLen(targetText.length);
    }
  }, [targetText]);

  useEffect(() => {
    if (typeof window === "undefined") {
      displayedLenRef.current = targetText.length;
      setDisplayedLen(targetText.length);
      return;
    }

    if (!isStreaming && displayedLenRef.current >= targetText.length) {
      return;
    }

    let rafId = 0;

    const tick = (now: number) => {
      const target = targetRef.current;
      const cur = displayedLenRef.current;

      if (cur >= target.length) {
        if (isStreaming) {
          rafId = window.requestAnimationFrame(tick);
        }
        return;
      }

      const remaining = target.length - cur;
      const isFirstReveal = cur === 0;
      const intervalMs = isFirstReveal ? 0 : !isStreaming ? 6 : remaining > 90 ? 8 : 11;

      if (isFirstReveal || now - lastStepTimeRef.current >= intervalMs) {
        lastStepTimeRef.current = now;
        const nextLen =
          !isStreaming && remaining <= 18
            ? target.length
            : advanceWordBoundary(
                target,
                cur,
                !isStreaming
                  ? remaining > 60
                    ? 6
                    : 3
                  : remaining > 140
                    ? 4
                    : remaining > 50
                      ? 2
                      : 1,
              );
        displayedLenRef.current = nextLen;
        setDisplayedLen(nextLen);
      }

      if (displayedLenRef.current < target.length || isStreaming) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isStreaming, targetText]);

  const stillCatchingUp = displayedLen < targetText.length;
  const isTyping = isStreaming || stillCatchingUp;

  if (!isTyping) {
    return { visibleText: targetText, isTyping: false };
  }

  return {
    visibleText: cleanStreamingTail(targetText.slice(0, displayedLen)),
    isTyping: true,
  };
}

function extractHastText(node: ElementContent | Element | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.value ?? "";
  if ("children" in node && Array.isArray(node.children)) {
    return node.children.map((child) => extractHastText(child)).join("");
  }
  return "";
}

function isMetricLikeValue(value: string): boolean {
  const v = value.trim();
  if (!v || v.length > 36) return false;
  return (
    /^(?:₹|Rs\.?\s*)?\d[\d,.\-–/: ]*\s*(?:%|kg|g|gm|mg|ml|L|l|qtl|quintal|acre|ha|days?|hrs?|hours?|mins?|weeks?|months?|ppm|°C|°F|mm|km\/h|m\/s|AM|PM)(?:\s*\/\s*(?:L|l|acre|ha|qtl|quintal|kg|day|hr))?$/i.test(
      v,
    ) ||
    /^\d{1,2}(?::\d{2})?\s*(?:AM|PM)(?:\s*[-–to]+\s*\d{1,2}(?::\d{2})?\s*(?:AM|PM))?$/i.test(v) ||
    /^(?:Day|Days|Week|Weeks|Hour|Hours)\s*\d[\d\-–, ]*$/i.test(v) ||
    /(?:₹|Rs\.?)\s*\d/i.test(v)
  );
}

function ChecklistBadge({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "mt-[3px] inline-flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors",
        checked
          ? "border-[#14532D] bg-[#14532D] text-white dark:border-[#22C55E] dark:bg-[#0D7A43] dark:text-[#F2F5F3]"
          : "border-[#14532D]/35 bg-[#F4F9F6] text-transparent dark:border-white/15 dark:bg-[#1C2420]",
      )}
    >
      {checked && (
        <svg viewBox="0 0 12 12" fill="none" className="size-2.5">
          <path
            d="M2.5 6.2L4.9 8.6L9.5 3.6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}

function stripLeadingChecklistGlyph(
  children: ReactNode,
): { matched: boolean; checked: boolean; content: ReactNode } {
  const checkPattern = /^\s*(?:(☑|✅|\[[xX]\])|(☐|\[ \]))\s*/;

  if (typeof children === "string") {
    const m = children.match(checkPattern);
    if (!m) return { matched: false, checked: false, content: children };
    return {
      matched: true,
      checked: Boolean(m[1]),
      content: children.slice(m[0].length),
    };
  }

  if (Array.isArray(children) && children.length > 0 && typeof children[0] === "string") {
    const m = children[0].match(checkPattern);
    if (!m) return { matched: false, checked: false, content: children };
    const restFirst = children[0].slice(m[0].length);
    const next = restFirst ? [restFirst, ...children.slice(1)] : children.slice(1);
    return {
      matched: true,
      checked: Boolean(m[1]),
      content: next,
    };
  }

  return { matched: false, checked: false, content: children };
}

const markdownComponents: MessageResponseRendererProps["components"] = {
  input: ({ type, checked, className, node: _node, ...props }) => {
    if (type === "checkbox") {
      return <ChecklistBadge checked={Boolean(checked)} />;
    }
    return <input type={type} checked={checked} className={className} {...props} />;
  },
  li: ({ children, className, node, ...props }) => {
    const classList = Array.isArray(node?.properties?.className)
      ? node.properties.className.map(String)
      : typeof node?.properties?.className === "string"
        ? [node.properties.className]
        : [];
    const isTaskListItem = classList.includes("task-list-item");

    if (isTaskListItem) {
      return (
        <li
          className={cn("mm-mitra-check-item flex items-start gap-2.5 list-none", className)}
          {...props}
        >
          {children}
        </li>
      );
    }

    const stripped = stripLeadingChecklistGlyph(children);
    if (stripped.matched) {
      return (
        <li
          className={cn("mm-mitra-check-item flex items-start gap-2.5 list-none", className)}
          {...props}
        >
          <ChecklistBadge checked={stripped.checked} />
          <span className="min-w-0 flex-1">{stripped.content}</span>
        </li>
      );
    }

    return (
      <li className={className} {...props}>
        {children}
      </li>
    );
  },
  table: ({ children, className, node: _node, ...props }) => (
    <div className="my-3 w-full overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none">
      <table
        className={cn(
          "mm-mitra-table w-full border-collapse text-left tabular-nums",
          className,
        )}
        {...props}
      >
        {children}
      </table>
    </div>
  ),
  thead: ({ children, className, node: _node, ...props }) => (
    <thead className={cn("bg-[#F8FAFC] dark:bg-[#1C2420]", className)} {...props}>
      {children}
    </thead>
  ),
  tbody: ({ children, className, node: _node, ...props }) => (
    <tbody className={cn("divide-y divide-[#E5E7EB] bg-white dark:divide-white/[0.08] dark:bg-[#141A17]", className)} {...props}>
      {children}
    </tbody>
  ),
  tr: ({ children, className, node: _node, ...props }) => (
    <tr
      className={cn(
        "odd:bg-white even:bg-[#FAFBFB] transition-colors hover:bg-[#F5F8F6] dark:odd:bg-[#141A17] dark:even:bg-[#18201C] dark:hover:bg-[#1C2420]",
        className,
      )}
      {...props}
    >
      {children}
    </tr>
  ),
  th: ({ children, className, node: _node, ...props }) => (
    <th
      className={cn(
        "border-b border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-left align-top text-[12.5px] font-semibold leading-snug tracking-[-0.01em] text-[#111827] whitespace-normal break-words dark:border-white/[0.08] dark:bg-[#1C2420] dark:text-[#F2F5F3]",
        className,
      )}
      {...props}
    >
      {children}
    </th>
  ),
  td: ({ children, className, node, ...props }) => {
    const cellText = extractHastText(node).trim();
    const numeric = isMetricLikeValue(cellText);

    return (
      <td
        className={cn(
          "border-b border-[#E5E7EB] px-3.5 py-2.5 align-top text-[13.5px] leading-[1.58] text-[#1F2937] whitespace-normal break-words tabular-nums dark:border-white/[0.08] dark:text-[#D5DFDA]",
          numeric && "mm-mitra-mono-num text-[13px] font-medium text-[#111827] dark:text-[#F2F5F3]",
          className,
        )}
        {...props}
      >
        {children}
      </td>
    );
  },
};

export const MessageResponseRenderer = memo(
  ({
    children,
    className,
    components,
    isAnimating = false,
    animated,
    ...props
  }: MessageResponseRendererProps) => {
    const rawText = typeof children === "string" ? children : "";
    const { visibleText, isTyping } = useWordPacedText(rawText, isAnimating);

    return (
      <Streamdown
        className={cn(
          "size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
          isTyping && "mm-mitra-streaming",
          className,
        )}
        animated={animated ?? false}
        isAnimating={isTyping}
        components={components ? { ...markdownComponents, ...components } : markdownComponents}
        plugins={streamdownPlugins}
        {...props}
      >
        {visibleText}
      </Streamdown>
    );
  },
  (prevProps, nextProps) =>
    prevProps.children === nextProps.children && nextProps.isAnimating === prevProps.isAnimating,
);

MessageResponseRenderer.displayName = "MessageResponseRenderer";
