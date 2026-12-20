import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Screen, TopBar } from "@/components/app-shell";
import { buildPageHead } from "@/lib/seo";
import { LocationCard } from "@/components/location-card";
import { CardSkeleton, StatSkeleton } from "@/components/skeletons";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { StaggerContainer, StaggerItem } from "@/components/motion/stagger";
import { useLang, type Lang } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { useLocationContext } from "@/lib/location";
import type { WeatherDay, WeatherResult, HourlyForecast } from "@/lib/weather.functions";
import { weatherQueryOptions } from "@/lib/weather-fetch";
import {
  formatIstDateTime,
  formatIstHour,
  formatIstTime,
  formatIstWeekday,
  istDate,
} from "@/lib/format";
import { localizeLocationLine } from "@/lib/market-locale";
import {
  bestFarmingWindow,
  conditionLabel,
  farmingTips,
  harvestAdvice,
  todayInsight,
  uvLabel,
} from "@/lib/farm-insights";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Clock,
  Compass,
  Droplets,
  Eye,
  Gauge,
  Lightbulb,
  MapPin,
  Moon,
  RefreshCw,
  Snowflake,
  Sprout,
  Sun,
  Sunrise,
  Sunset,
  ThermometerSun,
  Tractor,
  Wind,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/weather")({
  head: () =>
    buildPageHead({
      title: "Farm Weather Forecast | MarketMitra",
      description:
        "Live temperature, humidity, wind, rain probability, UV index, and a 7-day agricultural weather outlook for your farm location.",
      path: "/weather",
    }),
  component: WeatherPage,
});

/* ─── Types ─── */

type OkWeather = Extract<WeatherResult, { ok: true }>;

/* ─── Weather Code Helpers ─── */

function weatherAtmosphere(code: number | null, isDay: boolean | null): string {
  if (code === null) return "weather-atmo-cloudy";
  if (isDay === false) return "weather-atmo-night";
  if (code === 0 || code <= 1) return "weather-atmo-sunny";
  if (code <= 3) return "weather-atmo-cloudy";
  if (code <= 48) return "weather-atmo-fog";
  if (code <= 57) return "weather-atmo-cloudy";
  if (code <= 67) return "weather-atmo-rain";
  if (code <= 77) return "weather-atmo-snow";
  if (code <= 82) return "weather-atmo-rain";
  if (code <= 86) return "weather-atmo-snow";
  return "weather-atmo-storm";
}

function WeatherIcon({
  code,
  isDay,
  className = "size-5",
}: {
  code: number | null;
  isDay?: boolean | null;
  className?: string;
}) {
  if (code === null) return null;
  if (isDay === false && code <= 2) return <Moon className={`${className} text-indigo-300`} />;
  if (code === 0) return <Sun className={`${className} text-amber-400 weather-icon-sun`} />;
  if (code <= 2) return <CloudSun className={`${className} text-amber-400 weather-icon-cloud`} />;
  if (code === 3) return <CloudSun className={`${className} text-slate-400 weather-icon-cloud`} />;
  if (code <= 48) return <CloudFog className={`${className} text-slate-400`} />;
  if (code <= 57) return <CloudDrizzle className={`${className} text-sky-400 weather-icon-rain`} />;
  if (code <= 67) return <CloudRain className={`${className} text-blue-400 weather-icon-rain`} />;
  if (code <= 77) return <CloudSnow className={`${className} text-blue-200`} />;
  if (code <= 82) return <CloudRain className={`${className} text-blue-500 weather-icon-rain`} />;
  if (code <= 86) return <Snowflake className={`${className} text-blue-200`} />;
  return <CloudLightning className={`${className} text-amber-500 weather-icon-storm`} />;
}

/* ─── Weather Alerts Generator ─── */

type WeatherAlert = {
  severity: "high" | "moderate" | "low";
  title: string;
  description: string;
  icon: React.ReactNode;
};

function generateAlerts(data: OkWeather, lang: Lang): WeatherAlert[] {
  const alerts: WeatherAlert[] = [];
  const today = data.days[0];
  if (!today) return alerts;

  // Heavy rain
  if (today.rainMm !== null && today.rainMm >= 30) {
    alerts.push({
      severity: "high",
      title:
        lang === "mr"
          ? "जोरदार पावसाची शक्यता"
          : lang === "hi"
            ? "तेज़ बारिश के आसार"
            : "Heavy rainfall expected",
      description:
        lang === "mr"
          ? `आज सुमारे ${today.rainMm} mm पाऊस (${today.rainChance}% शक्यता). कापलेला माल झाकून ठेवा आणि शेतातील काम टाळा.`
          : lang === "hi"
            ? `आज करीब ${today.rainMm} mm बारिश (${today.rainChance}% आसार)। कटी फसल ढककर रखें और खेत का काम टालें।`
            : `Up to ${today.rainMm} mm rain forecast today with ${today.rainChance}% probability. Protect harvested stock and avoid open-field operations.`,
      icon: <CloudRain className="size-5" />,
    });
  } else if (today.rainMm !== null && today.rainMm >= 10) {
    alerts.push({
      severity: "moderate",
      title:
        lang === "mr"
          ? "मध्यम पावसाची शक्यता"
          : lang === "hi"
            ? "मध्यम बारिश के आसार"
            : "Moderate rainfall expected",
      description:
        lang === "mr"
          ? `आज सुमारे ${today.rainMm} mm पाऊस (${today.rainChance}% शक्यता). शेतातील कामांचे नियोजन त्याप्रमाणे करा.`
          : lang === "hi"
            ? `आज करीब ${today.rainMm} mm बारिश (${today.rainChance}% आसार)। खेत के काम उसी हिसाब से तय करें।`
            : `About ${today.rainMm} mm rain forecast today (${today.rainChance}% probability). Plan field activities accordingly.`,
      icon: <CloudRain className="size-5" />,
    });
  }

  // Strong winds
  if (
    (data.current.windGust !== null && data.current.windGust >= 50) ||
    (data.current.wind !== null && data.current.wind >= 40)
  ) {
    alerts.push({
      severity: "high",
      title: lang === "mr" ? "जोराचा वारा" : lang === "hi" ? "तेज़ हवा" : "Strong winds",
      description:
        lang === "mr"
          ? `वाऱ्याचे झोत ${data.current.windGust} km/h पर्यंत आहेत. फवारणी टाळा आणि शेतातील साहित्य नीट बांधून ठेवा.`
          : lang === "hi"
            ? `हवा के झोंके ${data.current.windGust} km/h तक हैं। छिड़काव न करें और खुला सामान सुरक्षित रखें।`
            : `Wind gusts up to ${data.current.windGust} km/h. Secure loose materials and avoid spraying operations.`,
      icon: <Wind className="size-5" />,
    });
  } else if (
    (data.current.windGust !== null && data.current.windGust >= 30) ||
    (data.current.wind !== null && data.current.wind >= 25)
  ) {
    alerts.push({
      severity: "moderate",
      title: lang === "mr" ? "वाऱ्याचे हवामान" : lang === "hi" ? "तेज़ हवा चल रही है" : "Windy conditions",
      description:
        lang === "mr"
          ? `वारा ${data.current.wind} km/h (झोत ${data.current.windGust} km/h पर्यंत). आत्ता फवारणी करू नका.`
          : lang === "hi"
            ? `हवा ${data.current.wind} km/h (झोंके ${data.current.windGust} km/h तक)। अभी छिड़काव न करें।`
            : `Wind speeds around ${data.current.wind} km/h with gusts up to ${data.current.windGust} km/h. Spraying not recommended.`,
      icon: <Wind className="size-5" />,
    });
  }

  // Extreme heat
  if (today.max !== null && today.max >= 42) {
    alerts.push({
      severity: "high",
      title: lang === "mr" ? "अति कडक ऊन" : lang === "hi" ? "भीषण गर्मी" : "Extreme heat",
      description:
        lang === "mr"
          ? `तापमान ${today.max}°C पर्यंत जाईल. सकाळी 11 ते दुपारी 4 उन्हात काम टाळा आणि पिकांना पुरेसे पाणी द्या.`
          : lang === "hi"
            ? `तापमान ${today.max}°C तक जाएगा। सुबह 11 से शाम 4 बजे तक धूप में काम न करें और सिंचाई का ध्यान रखें।`
            : `Temperature peaking at ${today.max}°C. Avoid prolonged outdoor work between 11am–4pm. Ensure adequate irrigation.`,
      icon: <ThermometerSun className="size-5" />,
    });
  } else if (today.max !== null && today.max >= 38) {
    alerts.push({
      severity: "moderate",
      title: lang === "mr" ? "उन्हाचा इशारा" : lang === "hi" ? "तेज़ गर्मी की चेतावनी" : "Heat advisory",
      description:
        lang === "mr"
          ? `तापमान ${today.max}°C पर्यंत जाण्याची शक्यता आहे. शेतातील कामे सकाळी लवकर किंवा संध्याकाळी करा.`
          : lang === "hi"
            ? `तापमान ${today.max}°C तक जा सकता है। खेत के काम सुबह जल्दी या शाम को करें।`
            : `Temperature expected to reach ${today.max}°C. Schedule field work for early morning or late afternoon.`,
      icon: <ThermometerSun className="size-5" />,
    });
  }

  // Thunderstorm from weather code
  if (data.current.code !== null && data.current.code >= 95) {
    alerts.push({
      severity: "high",
      title: lang === "mr" ? "वादळी पाऊस" : lang === "hi" ? "आँधी-तूफ़ान" : "Thunderstorm",
      description:
        lang === "mr"
          ? "वादळ व विजांची शक्यता आहे. सुरक्षित ठिकाणी राहा आणि उंच झाडाखाली उभे राहू नका."
          : lang === "hi"
            ? "आँधी और बिजली गिरने का खतरा है। घर या सुरक्षित जगह पर रहें और बड़े पेड़ों के नीचे न खड़े हों।"
            : "Active thunderstorm conditions. Stay indoors and avoid open fields and tall trees.",
      icon: <CloudLightning className="size-5" />,
    });
  }

  // UV
  if (data.current.uvIndex !== null && data.current.uvIndex >= 11) {
    alerts.push({
      severity: "high",
      title: lang === "mr" ? "तीव्र UV किरणे" : lang === "hi" ? "बेहद तेज़ UV किरणें" : "Extreme UV radiation",
      description:
        lang === "mr"
          ? `UV निर्देशांक ${data.current.uvIndex}. सकाळी 10 ते दुपारी 3 उन्हातील काम टाळा.`
          : lang === "hi"
            ? `UV इंडेक्स ${data.current.uvIndex} है। सुबह 10 से दोपहर 3 बजे तक धूप में काम न करें।`
            : `UV index ${data.current.uvIndex}. Avoid outdoor work during peak hours 10am–3pm.`,
      icon: <Sun className="size-5" />,
    });
  }

  return alerts;
}

/* ─── Main Page ─── */

function WeatherPage() {
  const { t, lang } = useLang();
  const { location } = useLocationContext();
  const localizedHeaderPlace = useMemo(
    () =>
      localizeLocationLine(
        {
          place: location?.place ?? null,
          district: location?.district ?? null,
          state: location?.state ?? null,
        },
        lang,
      ).primary,
    [location?.place, location?.district, location?.state, lang],
  );

  useEffect(() => {
    if (location?.latitude != null) {
      track("weather_lookup");
    }
  }, [location?.latitude, location?.longitude]);

  const hasLocation = location?.latitude != null && location?.longitude != null;

  const query = useQuery(weatherQueryOptions(location?.latitude, location?.longitude));

  const data = query.data?.ok ? query.data : null;

  return (
    <Screen>
      <TopBar
        title={t("weather")}
        subtitle={localizedHeaderPlace}
        back="/home"
        action={
          <button
            onClick={() => void query.refetch()}
            className="press grid size-9 place-items-center rounded-full bg-muted"
            aria-label={t("retry")}
          >
            <RefreshCw className={`size-4 ${query.isFetching ? "animate-spin" : ""}`} />
          </button>
        }
      />

      <div className="space-y-5 px-1 pt-5 sm:px-0 lg:pt-7">
        <LocationCard />

        {!hasLocation ? (
          <NoLocationState />
        ) : query.isPending ? (
          <WeatherSkeleton />
        ) : !data ? (
          <ErrorState
            message={query.data && !query.data.ok ? query.data.error : t("weatherLoadError")}
            onRetry={() => void query.refetch()}
            retryLabel={t("retry")}
          />
        ) : (
          <WeatherContent data={data} location={location} />
        )}
      </div>
    </Screen>
  );
}

/* ─── No Location State ─── */

function NoLocationState() {
  const { t } = useLang();

  return (
    <div className="card-surface hover-lift flex flex-col items-center gap-3 p-8 text-center">
      <span className="grid size-14 place-items-center rounded-3xl bg-primary/10">
        <MapPin className="size-6 text-primary" />
      </span>
      <p className="max-w-md text-sm text-muted-foreground">{t("allowLocationBody")}</p>
      <button
        onClick={() => {
          if (!navigator.geolocation) return;
          navigator.geolocation.getCurrentPosition(
            (position) => {
              console.log(
                "GPS permission granted:",
                position.coords.latitude,
                position.coords.longitude,
              );
              window.location.reload();
            },
            (error) => {
              console.warn("Unable to get GPS location:", error.message);
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
          );
        }}
        className="press rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground"
      >
        {t("allowLocationBtn")}
      </button>
      <p className="text-[11px] text-muted-foreground">{t("allowLocationNote")}</p>
    </div>
  );
}

/* ─── Skeleton State ─── */

function WeatherSkeleton() {
  return (
    <div className="space-y-4">
      {/* Hero skeleton */}
      <div className="card-surface p-6">
        <div className="flex items-center justify-between">
          <div className="space-y-3">
            <div className="shimmer h-16 w-32 rounded-xl" />
            <div className="shimmer h-4 w-24 rounded-lg" />
            <div className="shimmer h-3 w-20 rounded-lg" />
          </div>
          <div className="shimmer size-16 rounded-2xl" />
        </div>
        <div className="mt-6 grid grid-cols-3 gap-3">
          <div className="shimmer h-12 rounded-xl" />
          <div className="shimmer h-12 rounded-xl" />
          <div className="shimmer h-12 rounded-xl" />
        </div>
      </div>
      {/* Hourly skeleton */}
      <div className="card-surface p-5">
        <div className="shimmer mb-3 h-4 w-28 rounded-lg" />
        <div className="flex gap-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="shimmer h-20 w-[68px] shrink-0 rounded-xl" />
          ))}
        </div>
      </div>
      <StatSkeleton />
      <CardSkeleton lines={4} />
    </div>
  );
}

/* ─── Error State ─── */

function ErrorState({
  message,
  onRetry,
  retryLabel,
}: {
  message: string;
  onRetry: () => void;
  retryLabel: string;
}) {
  return (
    <div className="card-surface hover-lift p-6 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-3xl bg-destructive/10">
        <AlertTriangle className="size-6 text-destructive" />
      </span>
      <p className="mt-3 text-sm font-semibold text-destructive">{message}</p>
      <button
        onClick={onRetry}
        className="press mt-4 rounded-full bg-muted px-4 py-2 text-xs font-bold"
      >
        {retryLabel}
      </button>
    </div>
  );
}

/* ─── Main Weather Content ─── */

function WeatherContent({
  data,
  location,
}: {
  data: OkWeather;
  location: { place?: string; district?: string; state?: string } | null;
}) {
  const { lang } = useLang();
  const alerts = useMemo(() => generateAlerts(data, lang), [data, lang]);
  const atmosphere = weatherAtmosphere(data.current.code, data.current.isDay);

  return (
    <div className="space-y-5">
      {/* ── Alerts ── */}
      {alerts.length > 0 && <WeatherAlerts alerts={alerts} />}

      {/* ── Desktop: two-column layout ── */}
      <div className="weather-desktop-grid">
        {/* Left column */}
        <div className="space-y-5">
          {/* Hero */}
          <WeatherHero data={data} atmosphere={atmosphere} />

          {/* Hourly Forecast */}
          {data.hourly && data.hourly.length > 0 && <HourlyForecastSection hourly={data.hourly} />}

          {/* Weather Insight */}
          <WeatherInsight data={data} />
        </div>

        {/* Right column */}
        <div className="space-y-5">
          {/* Weather Metrics */}
          <WeatherMetrics data={data} />

          {/* Sunrise/Sunset */}
          {data.sunrise && data.sunset && (
            <SunriseSunset sunrise={data.sunrise} sunset={data.sunset} />
          )}

          {/* Best Farming Window */}
          <FarmingWindowCard data={data} />
        </div>
      </div>

      {/* ── Rain Alert Banner ── */}
      <RainAlertBanner days={data.days} />

      {/* ── 7-Day Forecast ── */}
      <SevenDayForecast days={data.days} />

      {/* ── Agricultural Intelligence ── */}
      <div className="weather-desktop-grid">
        <HarvestAdviceCard days={data.days} />
        <FarmingTipsCard data={data} />
      </div>

      {/* ── Data Attribution ── */}
      <DataAttribution data={data} />
    </div>
  );
}

/* ─── Weather Hero ─── */

function WeatherHero({ data, atmosphere }: { data: OkWeather; atmosphere: string }) {
  const { t, lang } = useLang();
  const today = data.days[0];

  return (
    <section
      className={`weather-atmosphere ${atmosphere} relative overflow-hidden rounded-2xl border border-border/60 bg-card p-5 sm:p-7`}
      style={{ isolation: "isolate" }}
    >
      <div className="relative z-10">
        {/* Condition & Icon */}
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            {/* Temperature */}
            <p className="weather-hero-temp text-7xl sm:text-8xl lg:text-[6.5rem]">
              <AnimatedNumber value={data.current.temperature} suffix="°" />
            </p>

            {/* Condition label */}
            <p className="mt-2 text-base font-bold tracking-tight sm:text-lg">
              {conditionLabel(data.current.code, lang)}
            </p>

            {/* Feels like + High/Low */}
            <div className="mt-1.5 flex items-center gap-3 text-sm text-muted-foreground">
              {data.current.apparent !== null && (
                <span className="font-medium">
                  {t("feelsLike")} {data.current.apparent}°C
                </span>
              )}
              {today?.max !== null && today?.max !== undefined && today.min !== null && (
                <span className="font-semibold">
                  {lang === "mr"
                    ? `कमाल ${today.max}° · किमान ${today.min}°`
                    : lang === "hi"
                      ? `अधिकतम ${today.max}° · न्यूनतम ${today.min}°`
                      : `H:${today.max}° L:${today.min}°`}
                </span>
              )}
            </div>
          </div>

          {/* Large weather icon */}
          <div className="weather-float-1 ml-3 flex shrink-0 items-start pt-2">
            <WeatherIcon
              code={data.current.code}
              isDay={data.current.isDay}
              className="size-16 sm:size-20 lg:size-24 drop-shadow-lg"
            />
          </div>
        </div>

        {/* Quick Stats Row */}
        <div className="mt-6 grid grid-cols-3 gap-2 rounded-xl bg-background/40 p-3 backdrop-blur-sm">
          <QuickStat
            icon={<Droplets className="size-3.5 text-sky-500" />}
            label={t("humidity")}
            value={data.current.humidity === null ? "—" : `${data.current.humidity}%`}
          />
          <QuickStat
            icon={<Wind className="size-3.5 text-teal-500" />}
            label={t("wind")}
            value={data.current.wind === null ? "—" : `${data.current.wind} km/h`}
          />
          <QuickStat
            icon={<CloudRain className="size-3.5 text-blue-500" />}
            label={t("rainShort")}
            value={data.current.rainChance === null ? "—" : `${data.current.rainChance}%`}
          />
        </div>
      </div>
    </section>
  );
}

function QuickStat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1 py-1">
      {icon}
      <span className="text-sm font-extrabold tabular-nums">{value}</span>
      <span className="text-[10px] font-medium text-muted-foreground">{label}</span>
    </div>
  );
}

/* ─── Hourly Forecast ─── */

function HourlyForecastSection({ hourly }: { hourly: HourlyForecast[] }) {
  const { t, lang } = useLang();
  const scrollRef = useRef<HTMLDivElement>(null);

  // Find current hour index
  const nowHour = new Date().getHours();
  const currentIdx = hourly.findIndex((h) => {
    const hourTime = istDate(h.time);
    return hourTime.getHours() >= nowHour;
  });

  return (
    <section className="overflow-hidden rounded-2xl border border-border/60 bg-card">
      <div className="px-5 pt-4 pb-2">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {t("hourlyForecast")}
        </p>
      </div>

      <div ref={scrollRef} className="weather-hourly-scroll px-4 pb-4">
        {hourly.map((h, i) => {
          const isNow = i === currentIdx || (currentIdx === -1 && i === 0);
          const timeLabel = isNow ? t("nowLabel") : formatIstHour(h.time, lang);

          return (
            <div
              key={h.time}
              className={`weather-hourly-item flex flex-col items-center gap-1.5 rounded-2xl px-2.5 py-3 transition-colors ${
                isNow ? "bg-primary/10 ring-1 ring-primary/20" : "hover:bg-muted/50"
              }`}
            >
              <span
                className={`text-[11px] font-bold ${
                  isNow ? "text-primary" : "text-muted-foreground"
                }`}
              >
                {timeLabel}
              </span>

              <WeatherIcon code={h.code} isDay={h.isDay} className="size-5" />

              <span className="text-sm font-extrabold tabular-nums">{h.temperature}°</span>

              {h.rainChance !== null && h.rainChance > 0 && (
                <span className="text-[10px] font-bold text-blue-500">{h.rainChance}%</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ─── Weather Insight ─── */

function WeatherInsight({ data }: { data: OkWeather }) {
  const { t, lang } = useLang();
  const insight = todayInsight(data, lang);

  return (
    <section className="weather-float-2 overflow-hidden rounded-2xl border border-border/60 bg-card p-5">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky">
        <Lightbulb className="size-3.5" />
        {t("todaysInsight")}
      </div>
      <p className="mt-3 text-[15px] font-semibold leading-relaxed">{insight}</p>
    </section>
  );
}

/* ─── Weather Metrics ─── */

function WeatherMetrics({ data }: { data: OkWeather }) {
  const { t, lang } = useLang();
  const unavail = t("unavailableShort");
  const metrics = [
    {
      icon: <Droplets className="size-4 text-sky-500" />,
      label: t("humidity"),
      value: data.current.humidity === null ? "—" : `${data.current.humidity}`,
      unit: "%",
      description:
        data.current.humidity === null
          ? unavail
          : data.current.humidity >= 80
            ? lang === "mr"
              ? "जास्त — सुकायला वेळ लागेल"
              : lang === "hi"
                ? "ज़्यादा — सूखने में समय लगेगा"
                : "High — slows drying"
            : data.current.humidity >= 60
              ? lang === "mr"
                ? "मध्यम"
                : lang === "hi"
                  ? "मध्यम"
                  : "Moderate"
              : lang === "mr"
                ? "कमी — वाळवण्यासाठी चांगले"
                : lang === "hi"
                  ? "कम — सुखाने के लिए सही"
                  : "Low — good for drying",
    },
    {
      icon: <Wind className="size-4 text-teal-500" />,
      label: t("wind"),
      value: data.current.wind === null ? "—" : `${data.current.wind}`,
      unit: "km/h",
      description:
        data.current.wind === null
          ? unavail
          : data.current.wind >= 25
            ? lang === "mr"
              ? "जोराचा — फवारणी टाळा"
              : lang === "hi"
                ? "तेज़ — छिड़काव न करें"
                : "Strong — avoid spraying"
            : data.current.wind >= 15
              ? lang === "mr"
                ? "मध्यम वारा"
                : lang === "hi"
                  ? "मध्यम हवा"
                  : "Moderate breeze"
              : lang === "mr"
                ? "मंद वारा"
                : lang === "hi"
                  ? "हल्की हवा"
                  : "Light breeze",
    },
    {
      icon: <Wind className="size-4 text-teal-600" />,
      label: t("gustsLabel"),
      value: data.current.windGust === null ? "—" : `${data.current.windGust}`,
      unit: "km/h",
      description:
        data.current.windGust === null
          ? unavail
          : data.current.windGust >= 40
            ? lang === "mr"
              ? "जोराचे झोत"
              : lang === "hi"
                ? "तेज़ झोंके"
                : "Strong gusts"
            : data.current.windGust >= 20
              ? lang === "mr"
                ? "मध्यम झोत"
                : lang === "hi"
                  ? "मध्यम झोंके"
                  : "Moderate gusts"
              : lang === "mr"
                ? "शांत"
                : lang === "hi"
                  ? "शांत"
                  : "Calm",
    },
    {
      icon: <CloudRain className="size-4 text-blue-500" />,
      label: t("rainChance"),
      value: data.current.rainChance === null ? "—" : `${data.current.rainChance}`,
      unit: "%",
      description:
        data.current.rainChance === null
          ? unavail
          : data.current.rainChance >= 60
            ? lang === "mr"
              ? "आज पावसाची शक्यता"
              : lang === "hi"
                ? "आज बारिश के आसार"
                : "Rain likely today"
            : data.current.rainChance >= 30
              ? lang === "mr"
                ? "थोडी शक्यता"
                : lang === "hi"
                  ? "हल्के आसार"
                  : "Some chance"
              : lang === "mr"
                ? "कोरडे हवामान"
                : lang === "hi"
                  ? "सूखा मौसम"
                  : "Dry conditions",
    },
    {
      icon: <Droplets className="size-4 text-blue-400" />,
      label: t("precipitationLabel"),
      value: data.current.precipitation === null ? "—" : `${data.current.precipitation}`,
      unit: "mm",
      description:
        data.current.precipitation === null
          ? unavail
          : data.current.precipitation > 0
            ? lang === "mr"
              ? "पाऊस सुरू आहे"
              : lang === "hi"
                ? "बारिश हो रही है"
                : "Active rain"
            : lang === "mr"
              ? "सध्या पाऊस नाही"
              : lang === "hi"
                ? "अभी बारिश नहीं"
                : "No rain currently",
    },
    {
      icon: <Sun className="size-4 text-amber-500" />,
      label: t("uvIndex"),
      value: data.current.uvIndex === null ? "—" : `${data.current.uvIndex}`,
      unit: "",
      description: uvLabel(data.current.uvIndex, lang),
    },
    {
      icon: <Gauge className="size-4 text-violet-500" />,
      label: t("pressureLabel"),
      value: data.current.pressure === null ? "—" : `${data.current.pressure}`,
      unit: "hPa",
      description:
        data.current.pressure === null
          ? unavail
          : data.current.pressure < 996 ||
              (data.current.pressure < 1002 &&
                ((data.days[0]?.rainChance ?? 0) >= 25 || (data.current.code ?? 0) >= 3))
            ? lang === "mr"
              ? "कमी — हवामान बदलू शकते"
              : lang === "hi"
                ? "कम — मौसम बदल सकता है"
                : "Low — unsettled weather"
            : data.current.pressure > 1020
              ? lang === "mr"
                ? "जास्त — स्थिर हवामान"
                : lang === "hi"
                  ? "ज़्यादा — स्थिर मौसम"
                  : "High — stable weather"
              : lang === "mr"
                ? "सामान्य"
                : lang === "hi"
                  ? "सामान्य"
                  : "Normal",
    },
    ...(data.current.visibility != null
      ? [
          {
            icon: <Eye className="size-4 text-slate-500" />,
            label: t("visibilityLabel"),
            value: `${data.current.visibility}`,
            unit: "km",
            description:
              data.current.visibility >= 10
                ? lang === "mr"
                  ? "स्वच्छ"
                  : lang === "hi"
                    ? "बिल्कुल साफ़"
                    : "Excellent"
                : data.current.visibility >= 5
                  ? lang === "mr"
                    ? "चांगली"
                    : lang === "hi"
                      ? "ठीक"
                      : "Good"
                  : lang === "mr"
                    ? "कमी"
                    : lang === "hi"
                      ? "कम"
                      : "Poor",
          },
        ]
      : []),
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-border/60 bg-card p-5">
      <p className="mb-4 text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {t("weatherDetails")}
      </p>

      <div className="weather-metrics-grid">
        {metrics.map((m) => (
          <MetricCard key={m.label} {...m} />
        ))}
      </div>
    </section>
  );
}

function MetricCard({
  icon,
  label,
  value,
  unit,
  description,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  unit: string;
  description: string;
}) {
  return (
    <div className="group rounded-xl bg-muted/40 p-3.5 transition-all hover:bg-muted/70 lg:hover:shadow-sm">
      <div className="flex items-center gap-1.5">
        {icon}
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
      </div>
      <p className="mt-2 font-display text-xl font-extrabold leading-none tabular-nums">
        {value}
        {unit && <span className="ml-0.5 text-xs font-bold text-muted-foreground">{unit}</span>}
      </p>
      <p className="mt-1 text-[10px] font-semibold text-muted-foreground">{description}</p>
    </div>
  );
}

/* ─── Sunrise/Sunset ─── */

function SunriseSunset({ sunrise, sunset }: { sunrise: string; sunset: string }) {
  const { t, lang } = useLang();
  const sunriseTime = istDate(sunrise);
  const sunsetTime = istDate(sunset);
  const now = new Date();

  // Calculate sun progress (0 to 1)
  const dayStart = sunriseTime.getTime();
  const dayEnd = sunsetTime.getTime();
  const dayLength = dayEnd - dayStart;
  const elapsed = now.getTime() - dayStart;
  const progress = Math.max(0, Math.min(1, dayLength > 0 ? elapsed / dayLength : 0));
  const isDaytime = now >= sunriseTime && now <= sunsetTime;

  return (
    <section className="weather-float-3 overflow-hidden rounded-2xl border border-border/60 bg-card p-5">
      <p className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {t("daylightLabel")}
      </p>

      {/* Sun arc */}
      <div className="weather-sun-arc">
        <svg viewBox="0 0 200 95" className="w-full" aria-hidden="true">
          {/* Dashed background arc */}
          <path d="M 10 85 Q 100 -10 190 85" className="weather-sun-arc-path" />
          {/* Active progress arc */}
          {isDaytime && (
            <path
              d="M 10 85 Q 100 -10 190 85"
              className="weather-sun-arc-active"
              strokeDasharray={`${progress * 280} 280`}
            />
          )}
          {/* Sun dot */}
          {isDaytime && (
            <circle
              cx={10 + progress * 180}
              cy={85 - Math.sin(progress * Math.PI) * 90}
              r="5"
              className="weather-sun-dot"
            />
          )}
          {/* Horizon line */}
          <line
            x1="5"
            y1="85"
            x2="195"
            y2="85"
            stroke="currentColor"
            strokeOpacity="0.1"
            strokeWidth="1"
          />
        </svg>
      </div>

      {/* Times */}
      <div className="mt-2 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Sunrise className="size-4 text-amber-500" />
          <div>
            <p className="text-xs font-extrabold">{formatIstTime(sunrise, lang)}</p>
            <p className="text-[9px] text-muted-foreground">{t("sunrise")}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="text-right">
            <p className="text-xs font-extrabold">{formatIstTime(sunset, lang)}</p>
            <p className="text-[9px] text-muted-foreground">{t("sunset")}</p>
          </div>
          <Sunset className="size-4 text-orange-500" />
        </div>
      </div>
    </section>
  );
}

/* ─── Farming Window Card ─── */

function FarmingWindowCard({ data }: { data: OkWeather }) {
  const { t, lang } = useLang();
  const window = bestFarmingWindow(data, lang);
  if (!window) return null;

  return (
    <section className="overflow-hidden rounded-2xl border border-gold/30 bg-gold/5 p-5">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gold-foreground">
        <Tractor className="size-3.5" />
        {t("bestFarmingWindowTitle")}
      </div>

      <p className="mt-3 font-display text-lg font-extrabold leading-tight">{window.window}</p>

      <p className="mt-1.5 text-xs font-medium leading-relaxed text-muted-foreground">
        {window.reason}
      </p>
    </section>
  );
}

/* ─── Weather Alerts ─── */

function WeatherAlerts({ alerts }: { alerts: WeatherAlert[] }) {
  const { lang } = useLang();
  const severityLabel = (severity: WeatherAlert["severity"]) => {
    if (severity === "high") return lang === "mr" ? "उच्च" : lang === "hi" ? "उच्च" : "High";
    if (severity === "moderate")
      return lang === "mr" ? "मध्यम" : lang === "hi" ? "मध्यम" : "Moderate";
    return lang === "mr" ? "कमी" : lang === "hi" ? "कम" : "Low";
  };

  return (
    <StaggerContainer className="space-y-2.5" staggerDelay={0.06}>
      {alerts.map((alert, i) => (
        <StaggerItem key={i}>
          <div
            className={`flex items-start gap-3 rounded-2xl border p-4 ${
              alert.severity === "high"
                ? "weather-alert-high border-destructive/25"
                : alert.severity === "moderate"
                  ? "weather-alert-moderate border-warning/25"
                  : "weather-alert-low border-sky/25"
            }`}
          >
            <span
              className={`mt-0.5 shrink-0 ${
                alert.severity === "high"
                  ? "text-destructive"
                  : alert.severity === "moderate"
                    ? "text-warning"
                    : "text-sky"
              }`}
            >
              {alert.icon}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">{alert.title}</p>
              <p className="mt-1 text-xs font-medium leading-relaxed text-muted-foreground">
                {alert.description}
              </p>
            </div>
            <span
              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                alert.severity === "high"
                  ? "bg-destructive/10 text-destructive"
                  : alert.severity === "moderate"
                    ? "bg-warning/10 text-warning-foreground"
                    : "bg-sky/10 text-sky"
              }`}
            >
              {severityLabel(alert.severity)}
            </span>
          </div>
        </StaggerItem>
      ))}
    </StaggerContainer>
  );
}

/* ─── Rain Alert Banner ─── */

function RainAlertBanner({ days }: { days: WeatherDay[] }) {
  const { t, lang } = useLang();
  const wetDays = days.filter((d) => d.rainChance !== null && d.rainChance >= 60);

  if (wetDays.length === 0) return null;

  const dayList = wetDays.map((d) => formatIstWeekday(d.date, lang)).join(", ");
  const hasMm = wetDays.some((day) => day.rainMm !== null);
  const maxMm = Math.max(...wetDays.map((day) => day.rainMm ?? 0));

  return (
    <section className="rounded-2xl border border-warning/25 bg-warning/6 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" />
        <div>
          <p className="text-sm font-bold text-warning-foreground">{t("rainAlert")}</p>
          <p className="mt-1.5 text-[13px] font-semibold leading-relaxed">
            {lang === "mr"
              ? `${dayList} रोजी पावसाची शक्यता आहे${hasMm ? ` (सुमारे ${maxMm} mm)` : ""}. कापलेला माल झाकून ठेवा आणि बाजार नियोजन त्यानुसार करा.`
              : lang === "hi"
                ? `${dayList} को बारिश के आसार हैं${hasMm ? ` (करीब ${maxMm} mm)` : ""}। कटी फसल ढककर रखें और मंडी का काम उसी हिसाब से तय करें।`
                : `Rain is likely on ${dayList}${hasMm ? ` — up to ${maxMm} mm` : ""}. Cover harvested stock and plan market trips around these days.`}
          </p>
        </div>
      </div>
    </section>
  );
}

/* ─── 7-Day Forecast ─── */

function SevenDayForecast({ days }: { days: WeatherDay[] }) {
  const { t, lang } = useLang();
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  // Calculate temp range for the bar visualization
  const allTemps = days.flatMap((day) =>
    [day.min, day.max].filter((value): value is number => value !== null),
  );
  const weekMin = allTemps.length ? Math.min(...allTemps) : 0;
  const weekMax = allTemps.length ? Math.max(...allTemps) : 1;
  const range = weekMax - weekMin || 1;

  return (
    <section className="overflow-hidden rounded-2xl border border-border/60 bg-card">
      <div className="px-5 pt-5 pb-3">
        <p className="text-sm font-bold">{t("sevenDay")}</p>
      </div>

      <div className="divide-y divide-border/40 px-3.5 pb-4 sm:px-5">
        {days.map((day) => {
          const isExpanded = expandedDay === day.date;
          const leftPct = day.min === null ? 0 : ((day.min - weekMin) / range) * 100;
          const widthPct =
            day.min === null || day.max === null ? 0 : ((day.max - day.min) / range) * 100;

          return (
            <div key={day.date}>
              <button
                onClick={() => setExpandedDay(isExpanded ? null : day.date)}
                className="flex w-full items-center gap-2 py-3 text-left transition-colors hover:bg-muted/30 sm:gap-3"
              >
                {/* Day name */}
                <span className="w-10 shrink-0 text-xs font-bold sm:text-sm">
                  {formatIstWeekday(day.date, lang)}
                </span>

                {/* Icon */}
                <span className="shrink-0">
                  <WeatherIcon code={day.code} className="size-5" />
                </span>

                {/* Rain chance */}
                <span className="w-8 shrink-0 text-right text-[11px] font-bold text-blue-500 sm:w-9">
                  {day.rainChance === null ? "—" : day.rainChance > 0 ? `${day.rainChance}%` : ""}
                </span>

                {/* Temperature range bar */}
                <div className="mx-1 min-w-0 flex-1 sm:mx-2">
                  <div className="weather-temp-range">
                    {day.min !== null && day.max !== null && (
                      <div
                        className="weather-temp-range-fill"
                        style={{
                          left: `${leftPct}%`,
                          width: `${Math.max(widthPct, 8)}%`,
                        }}
                      />
                    )}
                  </div>
                </div>

                {/* Min/Max */}
                <span className="min-w-7 shrink-0 text-right text-xs font-semibold text-muted-foreground tabular-nums">
                  {day.min === null ? "—" : `${day.min}°`}
                </span>
                <span className="min-w-8 shrink-0 text-right text-sm font-extrabold tabular-nums">
                  {day.max === null ? "—" : `${day.max}°`}
                </span>

                {/* Expand arrow */}
                <ChevronDown
                  className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${
                    isExpanded ? "rotate-180" : ""
                  }`}
                />
              </button>

              {/* Expanded details */}
              {isExpanded && (
                <div className="grid grid-cols-2 gap-2 pb-3 pl-2 sm:grid-cols-4 sm:pl-10">
                  <MiniStat label={t("conditionLabelShort")} value={conditionLabel(day.code, lang)} />
                  <MiniStat
                    label={t("precipitationLabel")}
                    value={day.rainMm === null ? t("unavailableShort") : `${day.rainMm} mm`}
                  />
                  <MiniStat
                    label={t("maxWindLabel")}
                    value={day.windMax === null ? t("unavailableShort") : `${day.windMax} km/h`}
                  />
                  <MiniStat
                    label={t("uvIndex")}
                    value={
                      day.uvIndex === null
                        ? t("unavailableShort")
                        : `${day.uvIndex} — ${uvLabel(day.uvIndex, lang)}`
                    }
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/40 px-2.5 py-2">
      <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-xs font-bold">{value}</p>
    </div>
  );
}

/* ─── Harvest Advice ─── */

function HarvestAdviceCard({ days }: { days: WeatherDay[] }) {
  const { t, lang } = useLang();
  const advice = harvestAdvice(days, lang);

  return (
    <section className="overflow-hidden rounded-2xl border border-border/60 bg-card p-5">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
        <Sprout className="size-3.5" />
        {t("harvestAdvice")}
      </div>

      <ul className="mt-4 space-y-2.5">
        {advice.map((line) => (
          <li key={line} className="flex gap-2.5 text-[13px] font-semibold leading-relaxed">
            <ChevronRight className="mt-1 size-3 shrink-0 text-primary" />
            <span>{line}</span>
          </li>
        ))}
        {advice.length === 0 && (
          <li className="text-[13px] font-medium text-muted-foreground">{t("noHarvestDetail")}</li>
        )}
      </ul>
    </section>
  );
}

/* ─── Farming Tips ─── */

function FarmingTipsCard({ data }: { data: OkWeather }) {
  const { t, lang } = useLang();
  const tips = farmingTips(data, lang);

  return (
    <section className="overflow-hidden rounded-2xl border border-border/60 bg-card p-5">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gold-foreground">
        <Lightbulb className="size-3.5" />
        {t("farmingTipsTitle")}
      </div>

      <ul className="mt-4 space-y-2.5">
        {tips.map((tip) => (
          <li key={tip} className="flex gap-2.5 text-[13px] font-semibold leading-relaxed">
            <ChevronRight className="mt-1 size-3 shrink-0 text-gold" />
            <span>{tip}</span>
          </li>
        ))}
      </ul>
      {tips.length === 0 && (
        <p className="mt-4 text-[13px] font-medium text-muted-foreground">{t("noFieldTipsDetail")}</p>
      )}
    </section>
  );
}

/* ─── Data Attribution ─── */

function DataAttribution({ data }: { data: OkWeather }) {
  const { lang } = useLang();
  const lastDay = data.days.length > 0 ? formatIstWeekday(data.days[data.days.length - 1]!.date, lang) : "";

  const observedText =
    data.observedAt && data.source === "MET Norway"
      ? lang === "mr"
        ? `अंदाज: ${formatIstDateTime(data.observedAt, lang)}`
        : lang === "hi"
          ? `पूर्वानुमान: ${formatIstDateTime(data.observedAt, lang)}`
          : `Forecast for ${formatIstDateTime(data.observedAt, lang)} IST`
      : data.observedAt
        ? lang === "mr"
          ? `नोंद ${formatIstTime(data.observedAt, lang)}`
          : lang === "hi"
            ? `दर्ज समय ${formatIstTime(data.observedAt, lang)}`
            : `Observed ${formatIstTime(data.observedAt, lang)} IST`
        : lang === "mr"
          ? `अद्ययावत ${formatIstDateTime(data.updatedAt, lang)}`
          : lang === "hi"
            ? `अपडेट ${formatIstDateTime(data.updatedAt, lang)}`
            : `Updated ${formatIstDateTime(data.updatedAt, lang)} IST`;

  const forecastToText = lastDay
    ? lang === "mr"
      ? ` · ${lastDay} पर्यंतचा अंदाज`
      : lang === "hi"
        ? ` · ${lastDay} तक पूर्वानुमान`
        : ` · Forecast to ${lastDay}`
    : "";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 px-4 py-3">
      <div className="flex items-center gap-1.5">
        <div className="size-1.5 rounded-full bg-green-500 animate-pulse" />
        <span className="text-[11px] font-semibold text-muted-foreground">
          {data.source === "MET Norway" ? (
            <a
              href="https://api.met.no/"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2"
            >
              MET Norway
            </a>
          ) : (
            data.source || "Open-Meteo"
          )}
        </span>
        {data.source === "MET Norway" && (
          <span className="text-[10px] text-muted-foreground">
            · © MET Norway,{" "}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2"
            >
              CC BY 4.0
            </a>
          </span>
        )}
      </div>
      <span className="text-[11px] font-medium text-muted-foreground">
        {observedText}
        {forecastToText}
      </span>
    </div>
  );
}
