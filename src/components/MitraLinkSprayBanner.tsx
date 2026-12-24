import { useQuery } from "@tanstack/react-query";
import { CloudRain, Wind } from "lucide-react";
import { memo, useMemo } from "react";

import type { Lang } from "@/lib/crops";
import { evaluateHourSprayStatus, findNextOptimalSprayWindow } from "@/lib/farm-insights";
import { formatIstHour } from "@/lib/format";
import { useLocationContext } from "@/lib/location";
import { weatherQueryOptions } from "@/lib/weather-fetch";

/**
 * MarketMitra-exclusive live Spray-Window readiness pill shown inside `Sprayer`
 * booking / listing sheets. Pulls real Open-Meteo weather data via the shared
 * `weatherQueryOptions` cache and fails completely silently if unavailable.
 */
export const MitraLinkSprayBanner = memo(function MitraLinkSprayBanner({
  resourceType,
  lang,
}: {
  resourceType: string;
  lang: Lang;
}) {
  const { location } = useLocationContext();
  const isSprayer = resourceType === "sprayer";
  const lat = location?.latitude ?? null;
  const lon = location?.longitude ?? null;

  const weatherQuery = useQuery({
    ...weatherQueryOptions(lat, lon),
    enabled: isSprayer && lat != null && lon != null,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const banner = useMemo(() => {
    if (!isSprayer || !weatherQuery.data?.ok) return null;
    const data = weatherQuery.data;
    const windKmh = data.current.wind != null ? Math.round(data.current.wind) : null;
    const upcomingHours = data.hourly.slice(0, 12);

    // Check for imminent rain risk in the next 12 hours
    const rainHour = upcomingHours.find((h) => (h.rainChance ?? 0) >= 35);
    const nextOptimal = findNextOptimalSprayWindow(data, lang);

    if (rainHour) {
      const timeLabel = formatIstHour(rainHour.time, lang);
      return {
        tone: "amber" as const,
        icon: "rain" as const,
        text:
          lang === "mr"
            ? `सावधानता · सुमारे ${timeLabel} पावसाची शक्यता`
            : lang === "hi"
              ? `सावधानी · लगभग ${timeLabel} बारिश की संभावना`
              : `Caution · Rain expected ~${timeLabel}`,
      };
    }

    const firstHour = upcomingHours[0];
    const currentStatus = firstHour
      ? evaluateHourSprayStatus({
          ...firstHour,
          isDay: data.current.isDay !== null ? data.current.isDay : firstHour.isDay,
          wind: data.current.wind !== null ? data.current.wind : (firstHour.wind ?? null),
          windGust:
            data.current.windGust !== null ? data.current.windGust : (firstHour.windGust ?? null),
        })
      : null;

    if (currentStatus === "avoid" || (windKmh != null && windKmh > 18)) {
      return {
        tone: "amber" as const,
        icon: "wind" as const,
        text:
          lang === "mr"
            ? `सावधानता · वारा ${windKmh ?? 18}+ km/h${nextOptimal ? ` · उत्तम: ${nextOptimal.shortLabel}` : ""}`
            : lang === "hi"
              ? `सावधानी · हवा ${windKmh ?? 18}+ km/h${nextOptimal ? ` · सही समय: ${nextOptimal.shortLabel}` : ""}`
              : `Caution · Wind ${windKmh ?? 18} km/h${nextOptimal ? ` · Best ${nextOptimal.shortLabel}` : ""}`,
      };
    }

    if (currentStatus === "good") {
      return {
        tone: "emerald" as const,
        icon: "wind" as const,
        text:
          lang === "mr"
            ? `फवारणीसाठी उत्तम हवामान${windKmh != null ? ` · वारा ${windKmh} km/h` : ""}`
            : lang === "hi"
              ? `छिड़काव के लिए बढ़िया मौसम${windKmh != null ? ` · हवा ${windKmh} km/h` : ""}`
              : `Good spray window${windKmh != null ? ` · Wind ${windKmh} km/h` : ""}`,
      };
    }

    if (nextOptimal) {
      return {
        tone: "emerald" as const,
        icon: "wind" as const,
        text:
          lang === "mr"
            ? `उत्तम फवारणी वेळ · ${nextOptimal.label}`
            : lang === "hi"
              ? `बेहतर छिड़काव समय · ${nextOptimal.label}`
              : `Best spray window · ${nextOptimal.label}`,
      };
    }

    return null;
  }, [isSprayer, lang, weatherQuery.data]);

  if (!banner) return null;

  const isAmber = banner.tone === "amber";

  return (
    <div
      className={`flex items-center gap-2 rounded-2xl border px-3 py-2 font-sans text-[12px] font-semibold ${
        isAmber
          ? "border-amber-500/25 bg-amber-500/[0.08] text-amber-900 dark:border-amber-400/25 dark:bg-amber-400/[0.1] dark:text-amber-200"
          : "border-emerald-600/20 bg-emerald-500/[0.08] text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-400/[0.1] dark:text-emerald-200"
      }`}
    >
      {banner.icon === "rain" ? (
        <CloudRain className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      ) : (
        <Wind
          className={`size-3.5 shrink-0 ${
            isAmber
              ? "text-amber-600 dark:text-amber-400"
              : "text-emerald-600 dark:text-emerald-400"
          }`}
        />
      )}
      <span className="min-w-0 truncate">{banner.text}</span>
    </div>
  );
});
