import { type HTMLAttributes } from "react";

type LogoSize = "xs" | "sm" | "md" | "lg" | "xl";

interface MitraAiLogoProps extends HTMLAttributes<HTMLDivElement> {
  size?: LogoSize;
  active?: boolean;
  pulse?: boolean;
  withOrb?: boolean;
}

const sizeConfig: Record<LogoSize, { container: string; svgSize: number }> = {
  xs: { container: "size-6", svgSize: 14 },
  sm: { container: "size-8", svgSize: 18 },
  md: { container: "size-11", svgSize: 24 },
  lg: { container: "size-12 lg:size-14", svgSize: 26 },
  xl: { container: "size-18 lg:size-20", svgSize: 38 },
};

/**
 * Minimalist, Modern 3D Floating White Mitra AI Logo
 * Features a pure white circular button with a clean 3D drop shadow,
 * a crisp border, and the flat deep forest green (#14532D) "Leaf & Insight Dot" mark.
 */
export function MitraAiLogo({
  size = "md",
  active = false,
  pulse = true,
  withOrb = true,
  className = "",
  ...props
}: MitraAiLogoProps) {
  const { container, svgSize } = sizeConfig[size];

  return (
    <div
      className={`group relative grid place-items-center select-none ${container} ${className}`}
      {...props}
    >
      {withOrb && (
        <>
          {/* Subtle Periodic Ping for ambient life */}
          {pulse && (
            <span className="pointer-events-none absolute inset-0 -z-20 animate-ping rounded-full bg-emerald-600/15 duration-1000" />
          )}

          {/* Crisp, Pure White 3D Floating Button Shell (Obsidian in Dark Mode) */}
          <div className="absolute inset-0 rounded-full border border-slate-200/90 bg-white shadow-[0_10px_15px_-3px_rgba(0,0,0,0.1),0_4px_6px_-2px_rgba(0,0,0,0.05),inset_0_1px_1px_rgba(255,255,255,1)] transition-all duration-300 group-hover:border-emerald-600/30 group-hover:shadow-[0_16px_24px_-4px_rgba(0,0,0,0.12),0_6px_10px_-3px_rgba(0,0,0,0.06)] dark:border-white/10 dark:bg-[#1C2420] dark:shadow-none dark:group-hover:border-[#22C55E]/45 dark:group-hover:shadow-none" />
        </>
      )}

      {/* Flat, solid deep forest green (#14532D) / bright emerald (#34D399 in dark) "Leaf & Insight Dot" brand mark */}
      <svg
        width={svgSize}
        height={svgSize}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`relative z-10 text-[#14532D] transition-transform duration-300 group-hover:scale-110 dark:text-[#34D399] ${
          active ? "scale-105" : ""
        }`}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M25.9 2C23.2 4.6 19.8 5.1 15.8 5.6C8 6.6 3.6 12.2 4.5 21.2C7.3 17 11.7 14.1 17.8 12.9C12.6 15.3 8.5 18.7 6.1 23C4.8 25.1 4.3 26.8 4.3 28.4C4.3 30.1 6.6 30.2 6.7 28.2C6.8 26.1 7.6 24.5 10.2 24.3C18.6 24.6 26.6 19.6 27.1 11C27.4 7.4 26.9 4.5 25.9 2ZM21.3 8.4A1.95 1.95 0 1 0 21.3 12.3A1.95 1.95 0 1 0 21.3 8.4Z"
          fill="currentColor"
        />
      </svg>
    </div>
  );
}
