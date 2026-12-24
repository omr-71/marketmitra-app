import { cjk } from "@streamdown/cjk";
import { code } from "@streamdown/code";
import { math } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";
import type { Element, ElementContent } from "hast";
import type { ComponentProps, ReactNode } from "react";
import { memo, useEffect, useRef, useState } from "react";
import { Streamdown } from "streamdown";

import { cn } from "@/lib/utils";
import { isNetOrTotalColumnLabel, isPlausiblePerQuintalRate } from "@/lib/market-math";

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
  const [displayedLen, setDisplayedLen] = useState(() => (isStreaming ? 0 : targetText.length));
  const targetRef = useRef(targetText);
  const displayedLenRef = useRef(displayedLen);
  const lastStepTimeRef = useRef(0);
  targetRef.current = targetText;
  displayedLenRef.current = displayedLen;

  // Immediately clear any trailing streaming cursor once the stream stops, finishes, or errors
  useEffect(() => {
    if (!isStreaming) {
      displayedLenRef.current = targetText.length;
      lastStepTimeRef.current = 0;
      setDisplayedLen(targetText.length);
      return;
    }
    if (targetText.length < displayedLenRef.current) {
      displayedLenRef.current = targetText.length;
      lastStepTimeRef.current = 0;
      setDisplayedLen(targetText.length);
    }
  }, [isStreaming, targetText]);

  useEffect(() => {
    if (typeof window === "undefined" || !isStreaming) {
      return;
    }

    let rafId = 0;

    const tick = (now: number) => {
      const target = targetRef.current;
      const cur = displayedLenRef.current;

      if (cur >= target.length) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const remaining = target.length - cur;
      const isFirstReveal = cur === 0;
      const intervalMs = isFirstReveal ? 0 : remaining > 90 ? 8 : 11;

      if (isFirstReveal || now - lastStepTimeRef.current >= intervalMs) {
        lastStepTimeRef.current = now;
        const nextLen = advanceWordBoundary(
          target,
          cur,
          remaining > 140 ? 4 : remaining > 50 ? 2 : 1,
        );
        displayedLenRef.current = nextLen;
        setDisplayedLen(nextLen);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isStreaming]);

  // Strictly bind streaming cursor ONLY to active streaming state (never stuck after completion)
  if (!isStreaming) {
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

function findChildElements(node: Element | undefined, tagName: string): Element[] {
  if (!node || !Array.isArray(node.children)) return [];
  return node.children.filter(
    (child): child is Element => child.type === "element" && child.tagName === tagName,
  );
}

function parseFirstRupeeNumber(text: string): number | null {
  const cleaned = text.replace(/,/g, "");
  const m = /(?:₹|Rs\.?\s*)?(\d+(?:\.\d+)?)/.exec(cleaned);
  if (!m?.[1]) return null;
  const val = Number(m[1]);
  return Number.isFinite(val) ? val : null;
}

type ExtractedTableData = {
  headers: string[];
  rows: string[][];
};

function extractTableData(tableNode: Element | undefined): ExtractedTableData | null {
  if (!tableNode || tableNode.tagName !== "table") return null;

  const thead = findChildElements(tableNode, "thead")[0];
  const tbody = findChildElements(tableNode, "tbody")[0];
  const headerRow = thead ? findChildElements(thead, "tr")[0] : undefined;
  const rawHeaders = headerRow
    ? findChildElements(headerRow, "th").map((cell) => extractHastText(cell).trim())
    : [];
  const bodyRows = tbody
    ? findChildElements(tbody, "tr").map((tr) =>
        findChildElements(tr, "td").map((cell) => extractHastText(cell).trim()),
      )
    : [];

  if (rawHeaders.length < 2 || bodyRows.length === 0) return null;

  // Defensive unit safeguard: AGMARKNET modal/min/max unit rates >= 400 are ALWAYS ₹/quintal,
  // never ₹/kg. Net/total payout columns are NEVER rewritten as per-quintal rates.
  const headers = rawHeaders.map((header, colIdx) => {
    if (isNetOrTotalColumnLabel(header)) return header;
    if (/\/?\s*kg\b|प्रति\s*किलो/i.test(header)) {
      const hasQuintalMagnitude = bodyRows.some((row) => {
        const val = parseFirstRupeeNumber(row[colIdx] ?? "");
        return val !== null && val >= 400 && isPlausiblePerQuintalRate(val);
      });
      if (hasQuintalMagnitude) {
        return header.replace(/₹\s*\/\s*kg|rs\.?\s*\/\s*kg|\/\s*kg/gi, "₹/quintal");
      }
    }
    return header;
  });

  const rows = bodyRows.map((row) =>
    row.map((cell, colIdx) => {
      if (isNetOrTotalColumnLabel(headers[colIdx] ?? "")) return cell;
      const val = parseFirstRupeeNumber(cell);
      if (val !== null && val >= 400 && isPlausiblePerQuintalRate(val) && /\/\s*kg\b/i.test(cell)) {
        return cell.replace(/\/\s*kg\b/gi, "/q");
      }
      // Also normalize if this column was corrected to quintal
      if (
        val !== null &&
        val >= 400 &&
        isPlausiblePerQuintalRate(val) &&
        headers[colIdx] !== rawHeaders[colIdx]
      ) {
        return cell.replace(/\/\s*kg\b/gi, "/q");
      }
      return cell;
    }),
  );

  return { headers, rows };
}

function isMarketRateTable(data: ExtractedTableData): boolean {
  const joined = data.headers.join(" ").toLowerCase();
  const hasMarketCol = /\b(market|apmc|district|city|place)\b|बाजार|मार्केट|जिल्हा|ज़िला/.test(
    joined,
  );
  const hasPriceCol = /\b(modal|price|rate|min|max|net|quintal|inr)\b|₹|भाव|दर|किंमत|क्विंटल/.test(
    joined,
  );
  return hasMarketCol && hasPriceCol;
}

function formatApproxKgFromText(value: string): string | null {
  if (/\/\s*kg\b|kg\)/i.test(value)) return null;
  const num = parseFirstRupeeNumber(value);
  // Strict unit-rate sanity guard: never convert load totals (e.g. ₹32,389 net) to ₹/kg
  if (num === null || num < 200 || !isPlausiblePerQuintalRate(num)) return null;
  const perKg = Math.round((num / 100) * 10) / 10;
  const formatted = Number.isInteger(perKg) ? perKg.toString() : perKg.toFixed(1);
  return `~₹${formatted}/kg`;
}

function isMeaningfulVariety(raw: string | undefined): boolean {
  const cleaned = (raw ?? "").trim();
  if (!cleaned) return false;
  if (/^[-–—_./]+$/.test(cleaned)) return false;
  if (/^(other|others|none|n\/?a|null|unknown|general|all)$/i.test(cleaned)) return false;
  return true;
}

function formatExtraEntryValue(label: string, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/\b(distance|dist|km)\b/i.test(label) && /^\d+(?:\.\d+)?$/.test(trimmed)) {
    return `${trimmed} km`;
  }
  return trimmed;
}

function MobileStackedTableCards({ data }: { data: ExtractedTableData }) {
  const marketStyle = isMarketRateTable(data);

  if (marketStyle) {
    const marketCol = Math.max(
      0,
      data.headers.findIndex((h) => /\b(market|apmc|district|place)\b|बाजार|मार्केट/i.test(h)),
    );
    const varietyCol = data.headers.findIndex((h) =>
      /\b(variety|grade|quality)\b|वाण|किस्म/i.test(h),
    );
    // Strictly distinguish unit-rate columns (₹/quintal) from total load payout columns (Net 20q, Gross, Profit).
    // NEVER append `/q` or compute `~₹/kg` for a total payout like ₹32,389!
    const isUnitRateCol = (h: string) =>
      !isNetOrTotalColumnLabel(h) &&
      (/\b(modal|avg|rate|price)\b|सर्वसाधारण|मॉडल|भाव|दर/i.test(h) ||
        /\/\s*(?:q|qtl|quintal)\b/i.test(h));
    const modalCol = data.headers.findIndex(isUnitRateCol);
    const netCol = data.headers.findIndex((h) =>
      /\b(net|payout|in\s*hand|profit|earnings?)\b|निव्वळ|शुद्ध|कमाई/i.test(h),
    );
    const rangeCol = data.headers.findIndex(
      (h, idx) =>
        idx !== modalCol &&
        !isNetOrTotalColumnLabel(h) &&
        /\b(min|max|range)\b|किमान|कमाल|न्यूनतम|अधिकतम/i.test(h),
    );
    const minCol = data.headers.findIndex(
      (h) => !isNetOrTotalColumnLabel(h) && /\bmin\b|किमान|न्यूनतम/i.test(h),
    );
    const maxCol = data.headers.findIndex(
      (h) => !isNetOrTotalColumnLabel(h) && /\bmax\b|कमाल|अधिकतम/i.test(h),
    );

    return (
      <div className="my-3 space-y-2 sm:hidden">
        {data.rows.map((row, rowIdx) => {
          const marketName = row[marketCol] || row[0] || "";
          const rawVariety = varietyCol >= 0 ? row[varietyCol] : "";
          const variety = isMeaningfulVariety(rawVariety) ? rawVariety!.trim() : "";

          const hasUnitRate = modalCol >= 0;
          const modalVal = hasUnitRate ? (row[modalCol] ?? "") : "";
          const modalNum = hasUnitRate ? parseFirstRupeeNumber(modalVal) : null;
          const validUnitRate = modalNum !== null && isPlausiblePerQuintalRate(modalNum);

          const hasNetCol = netCol >= 0 && netCol !== modalCol;
          const netVal = hasNetCol ? (row[netCol] ?? "") : "";
          const netHeaderLabel = hasNetCol ? (data.headers[netCol] ?? "Net") : "";

          const approxKg = hasUnitRate && validUnitRate ? formatApproxKgFromText(modalVal) : null;

          const hasSeparateMinMax =
            minCol >= 0 && maxCol >= 0 && minCol !== maxCol && row[minCol] && row[maxCol];
          const minMaxText = hasSeparateMinMax
            ? `${row[minCol]} – ${row[maxCol]}`
            : rangeCol >= 0 && rangeCol !== modalCol
              ? row[rangeCol]
              : "";

          const handledCols = new Set(
            [marketCol, varietyCol, modalCol, netCol, minCol, maxCol, rangeCol].filter(
              (idx) => idx >= 0,
            ),
          );
          const extraEntries = data.headers
            .map((label, idx) => ({
              label,
              value: formatExtraEntryValue(label, row[idx] ?? ""),
            }))
            .filter(
              (entry, idx) =>
                !handledCols.has(idx) && entry.value.length > 0 && !/^[-–—]+$/.test(entry.value),
            );

          const displayUnitPrice =
            hasUnitRate && modalVal
              ? validUnitRate && !/\/\s*(q|quintal|kg)/i.test(modalVal)
                ? `${modalVal.startsWith("₹") ? modalVal : `₹${modalVal}`}/q`
                : modalVal
              : "";

          return (
            <div
              key={`mkt-card-${rowIdx}-${marketName}`}
              className="rounded-2xl border border-[#E5E7EB] bg-white px-3.5 py-3 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.06)] dark:border-white/[0.09] dark:bg-[#141A17] dark:shadow-none"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold tracking-tight text-[#111827] dark:text-[#F2F5F3]">
                    {marketName}
                  </p>
                  {variety && (
                    <span className="mt-1 inline-flex items-center rounded-full border border-emerald-600/20 bg-emerald-500/[0.08] px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300">
                      {variety}
                    </span>
                  )}
                </div>

                {displayUnitPrice ? (
                  <div className="shrink-0 text-right">
                    <p className="text-[15px] font-bold tabular-nums text-[#14532D] dark:text-[#34D399]">
                      {displayUnitPrice}
                    </p>
                    {approxKg && (
                      <p className="mt-0.5 text-[11px] font-medium tabular-nums text-[#6B7280] dark:text-[#9AA8A0]">
                        {approxKg}
                      </p>
                    )}
                  </div>
                ) : hasNetCol && netVal ? (
                  <div className="shrink-0 text-right">
                    <p className="text-[10.5px] font-medium text-[#6B7280] dark:text-[#9AA8A0]">
                      {netHeaderLabel}
                    </p>
                    <p className="text-[15px] font-bold tabular-nums text-[#14532D] dark:text-[#34D399]">
                      {netVal}
                    </p>
                  </div>
                ) : null}
              </div>

              {(minMaxText ||
                (displayUnitPrice && hasNetCol && netVal) ||
                extraEntries.length > 0) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#F1F5F9] pt-2 text-[11.5px] text-[#4B5563] dark:border-white/[0.06] dark:text-[#9AA8A0]">
                  {displayUnitPrice && hasNetCol && netVal && (
                    <span className="tabular-nums">
                      <span className="font-medium text-[#6B7280] dark:text-[#7D8C84]">
                        {netHeaderLabel}:{" "}
                      </span>
                      <span className="font-semibold text-[#14532D] dark:text-[#34D399]">
                        {netVal}
                      </span>
                    </span>
                  )}
                  {minMaxText && (
                    <span className="tabular-nums">
                      <span className="font-medium text-[#6B7280] dark:text-[#7D8C84]">
                        Min–Max:{" "}
                      </span>
                      <span className="font-medium text-[#1F2937] dark:text-[#E2EAE5]">
                        {minMaxText}
                      </span>
                    </span>
                  )}
                  {extraEntries.map((extra) => (
                    <span key={extra.label} className="tabular-nums">
                      <span className="font-medium text-[#6B7280] dark:text-[#7D8C84]">
                        {extra.label}:{" "}
                      </span>
                      <span className="font-medium text-[#1F2937] dark:text-[#E2EAE5]">
                        {extra.value}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // 2-column non-market tables (e.g. Factor | Assessment): render a crisp left-aligned
  // 2-column table directly on mobile (36%/64%) so cells never cramp into right-aligned vertical strips
  if (data.headers.length === 2) {
    return (
      <div className="my-3 w-full overflow-hidden rounded-xl border border-[#E5E7EB] bg-white dark:border-white/[0.08] dark:bg-[#141A17] sm:hidden">
        <table className="mm-mitra-table w-full table-fixed border-collapse text-left tabular-nums">
          <thead>
            <tr className="bg-[#F8FAFC] dark:bg-[#1C2420]">
              <th className="w-[36%] border-b border-[#E5E7EB] px-3 py-2 text-left align-top text-[12px] font-semibold leading-snug text-[#111827] dark:border-white/[0.08] dark:text-[#F2F5F3]">
                {data.headers[0]}
              </th>
              <th className="w-[64%] border-b border-[#E5E7EB] px-3 py-2 text-left align-top text-[12px] font-semibold leading-snug text-[#111827] dark:border-white/[0.08] dark:text-[#F2F5F3]">
                {data.headers[1]}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB] dark:divide-white/[0.08]">
            {data.rows.map((row, rowIdx) => (
              <tr
                key={`two-col-${rowIdx}`}
                className="odd:bg-white even:bg-[#FAFBFB] dark:odd:bg-[#141A17] dark:even:bg-[#18201C]"
              >
                <td className="w-[36%] px-3 py-2.5 align-top text-[12.5px] font-semibold leading-[1.45] text-[#111827] whitespace-normal break-words dark:text-[#F2F5F3]">
                  {row[0] ?? ""}
                </td>
                <td className="w-[64%] px-3 py-2.5 align-top text-[12.5px] leading-[1.52] text-[#374151] whitespace-normal break-words dark:text-[#D5DFDA]">
                  {row[1] ?? ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Generic crisp stacked mobile cards for 3+ column non-market tables (< 640px)
  return (
    <div className="my-3 space-y-2 sm:hidden">
      {data.rows.map((row, rowIdx) => (
        <div
          key={`row-card-${rowIdx}`}
          className="rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 dark:border-white/[0.09] dark:bg-[#141A17]"
        >
          <dl className="space-y-1.5">
            {data.headers.map((header, colIdx) => {
              const val = row[colIdx] ?? "";
              if (!val) return null;
              return (
                <div key={`${rowIdx}-${colIdx}`} className="flex flex-col gap-0.5 text-[12.5px]">
                  <dt className="text-[11px] font-semibold text-[#6B7280] dark:text-[#9AA8A0]">
                    {header}
                  </dt>
                  <dd className="min-w-0 text-left font-medium leading-snug tabular-nums text-[#111827] dark:text-[#F2F5F3]">
                    {val}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      ))}
    </div>
  );
}

function isMetricLikeValue(value: string): boolean {
  const v = value.trim();
  if (!v || v.length > 36) return false;
  return (
    /^(?:₹|Rs\.?\s*)?\d[\d,.\-–/: ]*\s*(?:%|kg|g|gm|mg|ml|L|l|q|qtl|quintal|acre|ha|days?|hrs?|hours?|mins?|weeks?|months?|ppm|°C|°F|mm|km\/h|m\/s|AM|PM)(?:\s*\/\s*(?:L|l|acre|ha|q|qtl|quintal|kg|day|hr))?$/i.test(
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

function stripLeadingChecklistGlyph(children: ReactNode): {
  matched: boolean;
  checked: boolean;
  content: ReactNode;
} {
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
  table: ({ children, className, node, ...props }) => {
    const extracted = extractTableData(node);
    if (extracted) {
      return (
        <>
          <MobileStackedTableCards data={extracted} />
          <div className="my-3 hidden w-full overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:block dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none">
            <table
              className={cn(
                "mm-mitra-table w-full border-collapse text-left tabular-nums",
                className,
              )}
              {...props}
            >
              <thead>
                <tr className="bg-[#F8FAFC] dark:bg-[#1C2420]">
                  {extracted.headers.map((h, i) => (
                    <th
                      key={`th-${i}`}
                      className="border-b border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-left align-top text-[12.5px] font-semibold leading-snug tracking-[-0.01em] text-[#111827] whitespace-normal break-words dark:border-white/[0.08] dark:bg-[#1C2420] dark:text-[#F2F5F3]"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] bg-white dark:divide-white/[0.08] dark:bg-[#141A17]">
                {extracted.rows.map((row, rIdx) => (
                  <tr
                    key={`tr-${rIdx}`}
                    className="odd:bg-white even:bg-[#FAFBFB] transition-colors hover:bg-[#F5F8F6] dark:odd:bg-[#141A17] dark:even:bg-[#18201C] dark:hover:bg-[#1C2420]"
                  >
                    {row.map((cell, cIdx) => {
                      const numeric = isMetricLikeValue(cell);
                      return (
                        <td
                          key={`td-${rIdx}-${cIdx}`}
                          className={cn(
                            "border-b border-[#E5E7EB] px-3.5 py-2.5 align-top text-[13.5px] leading-[1.58] text-[#1F2937] whitespace-normal break-words tabular-nums dark:border-white/[0.08] dark:text-[#D5DFDA]",
                            numeric &&
                              "mm-mitra-mono-num text-[13px] font-medium text-[#111827] dark:text-[#F2F5F3]",
                          )}
                        >
                          {cell}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      );
    }

    return (
      <div className="my-3 w-full overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none">
        <table
          className={cn("mm-mitra-table w-full border-collapse text-left tabular-nums", className)}
          {...props}
        >
          {children}
        </table>
      </div>
    );
  },
  thead: ({ children, className, node: _node, ...props }) => (
    <thead className={cn("bg-[#F8FAFC] dark:bg-[#1C2420]", className)} {...props}>
      {children}
    </thead>
  ),
  tbody: ({ children, className, node: _node, ...props }) => (
    <tbody
      className={cn(
        "divide-y divide-[#E5E7EB] bg-white dark:divide-white/[0.08] dark:bg-[#141A17]",
        className,
      )}
      {...props}
    >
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
