import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

/** SF Symbols `arrow.up` — crisp iOS Messages / AI send arrow */
export function IosSend(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M12 19V5" />
      <path d="M6.5 10.5L12 5l5.5 5.5" />
    </svg>
  );
}

/** SF Symbols `bell` — soft rounded dome with delicate clapper */
export function IosBell(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M18 8.5a6 6 0 0 0-12 0c0 6.5-2.75 8.5-2.75 8.5h17.5S18 15 18 8.5Z" />
      <path d="M13.9 20.5a2.1 2.1 0 0 1-3.8 0" />
    </svg>
  );
}

/** SF Symbols `bell.fill` */
export function IosBellFill(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M12 2.25a6.75 6.75 0 0 0-6.75 6.75c0 4.3-1.45 6.3-2.16 7.08A1 1 0 0 0 3.83 17.75h16.34a1 1 0 0 0 .74-1.67c-.71-.78-2.16-2.78-2.16-7.08A6.75 6.75 0 0 0 12 2.25Zm-2.1 17.25a2.25 2.25 0 0 0 4.2 0h-4.2Z" />
    </svg>
  );
}

/** SF Symbols `chevron.left` — optically nudged -0.75px for 40x40 circles */
export function IosBack({ style, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ transform: "translateX(-0.75px)", ...style }}
      {...props}
    >
      <path d="M15.25 18.5L8.75 12l6.5-6.5" />
    </svg>
  );
}

/** SF Symbols `arrow.clockwise` */
export function IosRefresh(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.95"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M20.5 12a8.5 8.5 0 1 1-2.49-6.01" />
      <path d="M20.5 3.75v4.75h-4.75" />
    </svg>
  );
}

/** SF Symbols `gearshape` — smooth rounded cogs + balanced inner ring */
export function IosSettings(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="3.1" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

/** SF Symbols `square.and.arrow.up` — authentic iOS share */
export function IosShare(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M12 3.25v11.5" />
      <path d="M8 7.25L12 3.25l4 4" />
      <path d="M8.5 10.5H7a2.25 2.25 0 0 0-2.25 2.25v6A2.25 2.25 0 0 0 7 21h10a2.25 2.25 0 0 0 2.25-2.25v-6A2.25 2.25 0 0 0 17 10.5h-1.5" />
    </svg>
  );
}

/** SF Symbols `ellipsis` */
export function IosMore(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <circle cx="5.5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="18.5" cy="12" r="1.7" />
    </svg>
  );
}

/** SF Symbols `plus` */
export function IosPlus(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

/** SF Symbols `xmark` */
export function IosClose(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M17.5 6.5L6.5 17.5" />
      <path d="M6.5 6.5l11 11" />
    </svg>
  );
}

/** SF Symbols `trash` */
export function IosTrash(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M3.5 6h17" />
      <path d="M8.5 6V4.25A1.75 1.75 0 0 1 10.25 2.5h3.5a1.75 1.75 0 0 1 1.75 1.75V6" />
      <path d="M18.5 6l-.85 13.1A2 2 0 0 1 15.66 21H8.34a2 2 0 0 1-1.99-1.9L5.5 6" />
      <path d="M10 10.5v6" />
      <path d="M14 10.5v6" />
    </svg>
  );
}

/** SF Symbols `bookmark` */
export function IosBookmark(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M6 4.25A2.25 2.25 0 0 1 8.25 2h7.5A2.25 2.25 0 0 1 18 4.25V21l-6-3.75L6 21V4.25Z" />
    </svg>
  );
}

/** SF Symbols `bookmark.fill` */
export function IosBookmarkFill(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M8.25 2A2.25 2.25 0 0 0 6 4.25V21l6-3.75L18 21V4.25A2.25 2.25 0 0 0 15.75 2h-7.5Z" />
    </svg>
  );
}

/** SF Symbols `checkmark.circle.fill` — matching Schemes toast emerald badge */
export function IosCheckCircle(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
      <circle cx="10" cy="10" r="9" fill="#10b981" />
      <path
        d="M6.4 10.25L8.9 12.75L13.8 7.5"
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** SF Symbols `info.circle.fill` */
export function IosInfoCircle(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
      <circle cx="10" cy="10" r="9" fill="#0284c7" />
      <circle cx="10" cy="6.6" r="1.1" fill="#ffffff" />
      <path d="M10 9.5v4.4" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** SF Symbols `exclamationmark.circle.fill` */
export function IosAlertCircle(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
      <circle cx="10" cy="10" r="9" fill="#ef4444" />
      <path d="M10 6.1v4.6" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="10" cy="13.8" r="1.1" fill="#ffffff" />
    </svg>
  );
}

/** SF Symbols `magnifyingglass` */
export function IosSearch(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.8-3.8" />
    </svg>
  );
}

/** SF Symbols `chevron.right` */
export function IosChevronRight(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

/** SF Symbols `sidebar.left` */
export function IosSidebar(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16" />
      <path d="M5.75 8.5h1" />
      <path d="M5.75 11.5h1" />
    </svg>
  );
}

/** SF Symbols `square.and.pencil` — Compose / New Chat */
export function IosCompose(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M11 4.5H6.5A2.5 2.5 0 0 0 4 7v10.5A2.5 2.5 0 0 0 6.5 20H17a2.5 2.5 0 0 0 2.5-2.5V13" />
      <path d="M18.2 3.8a2.12 2.12 0 0 1 3 3L12.5 15.5l-3.8.8.8-3.8 8.7-8.7Z" />
    </svg>
  );
}

/** SF Symbols `mic` */
export function IosMic(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
      <path d="M12 18v3" />
      <path d="M8.5 21h7" />
    </svg>
  );
}

/** SF Symbols `waveform` */
export function IosWaveform(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M4 10v4" />
      <path d="M8 7v10" />
      <path d="M12 4v16" />
      <path d="M16 7v10" />
      <path d="M20 10v4" />
    </svg>
  );
}

/** SF Symbols `stop.fill` — crisp rounded square for stop streaming */
export function IosStopFill(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" {...props}>
      <rect x="4.5" y="4.5" width="11" height="11" rx="2.6" />
    </svg>
  );
}

/** SF Symbols `speaker.wave.2` */
export function IosSpeaker(props: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M11 5.5L6.5 9H3.5A1.5 1.5 0 0 0 2 10.5v3A1.5 1.5 0 0 0 3.5 15h3L11 18.5v-13Z" />
      <path d="M15.2 9.2a4 4 0 0 1 0 5.6" />
      <path d="M18.4 6.8a7.5 7.5 0 0 1 0 10.4" />
    </svg>
  );
}
