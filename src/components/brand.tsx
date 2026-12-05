import logo from "@/assets/marketmitra-logo-256.png";
import { VIONLY_AI_LOGO_PATH, VIONLY_AI_NAME, VIONLY_AI_URL } from "@/lib/seo";

export const MARKETMITRA_LOGO_SRC = logo;

export function LogoMark({
  className = "size-10",
  priority = false,
}: {
  className?: string;
  priority?: boolean;
}) {
  return (
    <img
      src={logo}
      alt="MarketMitra logo"
      width={256}
      height={256}
      loading={priority ? "eager" : undefined}
      decoding={priority ? "sync" : "async"}
      fetchPriority={priority ? "high" : undefined}
      className={`${className} object-contain`}
    />
  );
}

export function Wordmark({
  className = "text-lg",
  tone = "default",
}: {
  className?: string;
  tone?: "default" | "inverted";
}) {
  return (
    <span className={`font-display font-extrabold tracking-tight ${className}`}>
      Market
      <span
        className={
          tone === "inverted" ? "mm-wordmark-accent text-[#86efac]" : "text-primary"
        }
      >
        Mitra
      </span>
    </span>
  );
}

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark className={compact ? "size-8" : "size-10"} />
      {!compact && <Wordmark />}
    </span>
  );
}

export function PoweredByViOnly({
  variant = "card",
  className = "",
}: {
  variant?: "card" | "footer";
  className?: string;
}) {
  const isCard = variant === "card";

  return (
    <a
      href={VIONLY_AI_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Powered by ${VIONLY_AI_NAME} — visit official website (opens in a new tab)`}
      className={`group inline-flex items-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
        isCard
          ? "gap-2.5 rounded-xl py-1 pr-2 text-xs text-muted-foreground hover:text-foreground"
          : "gap-2 rounded-lg px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
      } ${className}`}
    >
      <span
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden bg-white ring-1 ring-border/70 ${
          isCard ? "size-8 rounded-lg p-0.5" : "size-6 rounded-md p-0.5"
        }`}
      >
        <img
          src={VIONLY_AI_LOGO_PATH}
          alt={`${VIONLY_AI_NAME} logo`}
          width={1024}
          height={1024}
          loading="lazy"
          decoding="async"
          className="size-full object-contain"
        />
      </span>
      <span className="leading-none">
        <span className="font-medium text-muted-foreground">Powered by </span>
        <span className="font-display font-bold tracking-tight text-foreground transition-colors group-hover:text-primary">
          {VIONLY_AI_NAME}
        </span>
      </span>
    </a>
  );
}
