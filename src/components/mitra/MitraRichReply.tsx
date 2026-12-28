import { Check, ChevronDown, Copy, Maximize2, X } from "lucide-react";
import { memo, useCallback, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { vibrateLight } from "@/components/MitraChatControls";
import { cn } from "@/lib/utils";

export type RichTableData = {
  headers: string[];
  rows: string[][];
};

type SortDir = "none" | "asc" | "desc";

function parseSortableNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  const match = /[-+]?\d+(?:\.\d+)?/.exec(cleaned);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) ? num : null;
}

function getSemanticTone(cell: string): "emerald" | "amber" | "coral" | null {
  const t = cell.trim();
  if (!t || t.length > 26) return null;
  if (/^(?:avoid|high\s*risk|unsafe|severe|no|not\s*safe|danger|wait)$/i.test(t)) {
    return "coral";
  }
  if (/^(?:light|moderate|caution|medium|watch|fair|mixed)$/i.test(t)) {
    return "amber";
  }
  if (/^(?:good|best|low\s*risk|safe|optimal|recommended|yes|strong|top\s*pick)$/i.test(t)) {
    return "emerald";
  }
  return null;
}

function isMetricCell(cell: string): boolean {
  const t = cell.trim();
  return /^₹|^\d[\d.,]*\s*(?:%|km|q|kg|ml|g|l|°c|hrs?|days?)/i.test(t);
}

function renderCellContent(cell: string) {
  const tone = getSemanticTone(cell);
  if (tone === "emerald") {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11.5px] font-semibold text-[#0b6e46] dark:bg-emerald-400/18 dark:text-[#28d18a]">
        {cell}
      </span>
    );
  }
  if (tone === "amber") {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-500/14 px-2 py-0.5 text-[11.5px] font-semibold text-amber-800 dark:bg-amber-400/18 dark:text-amber-300">
        {cell}
      </span>
    );
  }
  if (tone === "coral") {
    return (
      <span className="inline-flex items-center rounded-full bg-rose-500/13 px-2 py-0.5 text-[11.5px] font-semibold text-rose-700 dark:bg-rose-400/18 dark:text-rose-300">
        {cell}
      </span>
    );
  }
  return cell;
}

function toCsvText(data: RichTableData): string {
  const escape = (v: string) => {
    const s = v.replace(/"/g, '""');
    return /[,"\n]/.test(s) ? `"${s}"` : s;
  };
  return [
    data.headers.map(escape).join(","),
    ...data.rows.map((r) => r.map(escape).join(",")),
  ].join("\n");
}

function sortRows(rows: string[][], colIdx: number, dir: SortDir): string[][] {
  if (dir === "none" || colIdx < 0) return rows;
  const copy = [...rows];
  copy.sort((a, b) => {
    const av = a[colIdx] ?? "";
    const bv = b[colIdx] ?? "";
    const an = parseSortableNumber(av);
    const bn = parseSortableNumber(bv);
    const cmp =
      an !== null && bn !== null ? an - bn : av.localeCompare(bv, undefined, { numeric: true });
    return dir === "asc" ? cmp : -cmp;
  });
  return copy;
}

/**
 * Signature iOS 26 Liquid Glass Interactive Table:
 * - Elevated frosted rounded card with compact toolbar (row count · Copy CSV · Expand sheet)
 * - Sticky header with interactive tap-to-sort (Asc / Desc / Default)
 * - Clean 0.5px horizontal dividers, tabular-nums, auto-semantic status micro-badges
 * - Solid opaque fullscreen bottom sheet on Expand (Android WebView flicker-free)
 */
export const MitraGlassTable = memo(function MitraGlassTable({ data }: { data: RichTableData }) {
  const [sortCol, setSortCol] = useState<number>(-1);
  const [sortDir, setSortDir] = useState<SortDir>("none");
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const sortedRows = useMemo(
    () => sortRows(data.rows, sortCol, sortDir),
    [data.rows, sortCol, sortDir],
  );

  const handleSort = useCallback(
    (colIdx: number) => {
      vibrateLight(6);
      if (sortCol !== colIdx) {
        setSortCol(colIdx);
        setSortDir("asc");
        return;
      }
      if (sortDir === "asc") {
        setSortDir("desc");
      } else if (sortDir === "desc") {
        setSortCol(-1);
        setSortDir("none");
      } else {
        setSortDir("asc");
      }
    },
    [sortCol, sortDir],
  );

  const handleCopy = useCallback(() => {
    vibrateLight(6);
    const csv = toCsvText({ headers: data.headers, rows: sortedRows });
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(csv).catch(() => {});
    }
    setCopied(true);
    toast.success("Table copied");
    window.setTimeout(() => setCopied(false), 1600);
  }, [data.headers, sortedRows]);

  const renderTableInner = (inSheet = false) => (
    <div className="mm-glass-table-scroll overflow-x-auto [-webkit-overflow-scrolling:touch] [scrollbar-width:none]">
      <table className="w-full border-collapse text-left tabular-nums">
        <thead>
          <tr className="mm-glass-table-head">
            {data.headers.map((header, colIdx) => {
              const isSorted = sortCol === colIdx && sortDir !== "none";
              return (
                <th
                  key={`th-${colIdx}`}
                  scope="col"
                  className={cn(
                    "sticky top-0 z-10 select-none whitespace-nowrap text-left text-[11px] font-bold uppercase tracking-[0.04em]",
                    inSheet ? "px-4 py-3" : "px-3.5 py-2.5",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => handleSort(colIdx)}
                    className="inline-flex items-center gap-1 text-left transition-colors hover:text-[#0c120e] dark:hover:text-white"
                  >
                    <span>{header}</span>
                    {isSorted && (
                      <ChevronDown
                        className={cn(
                          "size-3 shrink-0 text-[#0b6e46] transition-transform duration-150 dark:text-[#28d18a]",
                          sortDir === "asc" && "rotate-180",
                        )}
                        strokeWidth={2.4}
                      />
                    )}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((row, rIdx) => (
            <tr
              key={`tr-${rIdx}`}
              className="mm-glass-table-row transition-colors active:bg-black/[0.03] dark:active:bg-white/[0.04]"
            >
              {row.map((cell, cIdx) => {
                const numeric = isMetricCell(cell);
                return (
                  <td
                    key={`td-${rIdx}-${cIdx}`}
                    className={cn(
                      "align-middle text-[13.5px] leading-[1.45] whitespace-normal break-words",
                      inSheet ? "px-4 py-3" : "px-3.5 py-2.5",
                      cIdx === 0
                        ? "font-semibold text-[#0c120e] dark:text-white"
                        : numeric
                          ? "font-semibold tabular-nums text-[#0c120e] dark:text-white"
                          : "font-normal text-[#3b4440] dark:text-[#d4dad7]",
                    )}
                  >
                    {renderCellContent(cell)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <div className="mm-glass-table my-3 w-full overflow-hidden rounded-[20px]">
        {/* Compact Table Toolbar */}
        <div className="mm-glass-table-bar flex items-center justify-between gap-2 px-3.5 py-2">
          <span className="text-[11px] font-semibold tracking-[0.02em] text-[#5b6460] dark:text-[#a1a1a6]">
            {data.rows.length} {data.rows.length === 1 ? "row" : "rows"}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy table"
              className="inline-flex h-6.5 items-center gap-1 rounded-full bg-black/[0.045] px-2.5 text-[11px] font-semibold text-[#0c120e] transition-transform active:scale-[0.94] dark:bg-white/[0.09] dark:text-white"
            >
              {copied ? (
                <Check className="size-3 text-[#0b6e46] dark:text-[#28d18a]" strokeWidth={2.4} />
              ) : (
                <Copy className="size-3 opacity-75" strokeWidth={2} />
              )}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                vibrateLight(6);
                setExpanded(true);
              }}
              aria-label="Expand table"
              className="grid size-6.5 place-items-center rounded-full bg-black/[0.045] text-[#0c120e] transition-transform active:scale-[0.94] dark:bg-white/[0.09] dark:text-white"
            >
              <Maximize2 className="size-3 opacity-80" strokeWidth={2} />
            </button>
          </div>
        </div>

        {renderTableInner(false)}
      </div>

      {/* Solid Opaque Fullscreen Bottom Sheet (Android WebView flicker-free!) */}
      {expanded &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Expanded table view"
            onClick={() => setExpanded(false)}
            className="fixed inset-0 z-[140] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[84dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] border border-black/[0.08] bg-[#ffffff] shadow-2xl sm:rounded-[28px] dark:border-white/[0.14] dark:bg-[#1c1c1e]"
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.07] px-5 py-3.5 dark:border-white/[0.10]">
                <div>
                  <p className="text-[15px] font-bold tracking-[-0.02em] text-[#0c120e] dark:text-white">
                    Comparison Table
                  </p>
                  <p className="text-[11.5px] font-medium text-[#5b6460] dark:text-[#a1a1a6]">
                    Tap any column header to sort · {data.rows.length} rows
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/[0.05] px-3 text-[12px] font-semibold text-[#0c120e] transition-transform active:scale-[0.94] dark:bg-white/[0.10] dark:text-white"
                  >
                    {copied ? (
                      <Check
                        className="size-3.5 text-[#0b6e46] dark:text-[#28d18a]"
                        strokeWidth={2.4}
                      />
                    ) : (
                      <Copy className="size-3.5 opacity-75" strokeWidth={2} />
                    )}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    aria-label="Close table"
                    className="grid size-8 place-items-center rounded-full bg-black/[0.06] text-[#0c120e] transition-transform active:scale-[0.92] dark:bg-white/[0.12] dark:text-white"
                  >
                    <X className="size-4" strokeWidth={2.2} />
                  </button>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto pb-[max(16px,env(safe-area-inset-bottom,0px))]">
                {renderTableInner(true)}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
});

function extractPlainText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractPlainText).join(" ");
  if (node && typeof node === "object" && "props" in node) {
    return extractPlainText((node as { props?: { children?: ReactNode } }).props?.children);
  }
  return "";
}

/**
 * iOS Liquid Glass Callout Card (`<blockquote>`):
 * Auto-detects semantic tone (amber warning/caution, emerald tip/best/safe, sky note/info).
 */
export function MitraCalloutCard({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string | undefined;
}) {
  const plain = extractPlainText(children).toLowerCase();
  const tone: "amber" | "emerald" | "sky" =
    /\b(warn|avoid|caution|risk|watch out|danger|do not|don't)\b|सावधान|धोका|टाळा|खतरा/.test(plain)
      ? "amber"
      : /\b(best|tip|safe|window|recommend|profit|net)\b|उत्तम|सुरक्षित|फायदा|सही/.test(plain)
        ? "emerald"
        : "sky";

  return (
    <blockquote className={cn("mm-reply-callout", `mm-reply-callout-${tone}`, className)}>
      {children}
    </blockquote>
  );
}

/**
 * Compact rounded domain chip for inline links instead of ugly raw URLs.
 */
export function MitraSourceLink({
  href,
  children,
}: {
  href?: string | undefined;
  children?: ReactNode;
}) {
  const safeHref = href || "#";
  let domainLabel = "";
  try {
    if (/^https?:\/\//i.test(safeHref)) {
      domainLabel = new URL(safeHref).hostname.replace(/^www\./i, "");
    }
  } catch {
    domainLabel = "";
  }
  const text = extractPlainText(children).trim();
  const isRawUrl = /^https?:\/\//i.test(text);
  const label = isRawUrl && domainLabel ? domainLabel : children;

  return (
    <a href={safeHref} target="_blank" rel="noopener noreferrer" className="mm-reply-source-chip">
      <span>{label}</span>
      <span aria-hidden="true" className="opacity-70">
        ↗
      </span>
    </a>
  );
}
