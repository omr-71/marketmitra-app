import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import { WeatherPage } from "@/components/WeatherPage";
import { useLocationContext } from "@/lib/location";
import { recordMitraActivity } from "@/lib/mitraActivity";
import { buildPageHead } from "@/lib/seo";

function WeatherRouteView() {
  const { location } = useLocationContext();
  useEffect(() => {
    const place = location?.place || location?.district || "";
    if (!place) return;
    recordMitraActivity({
      kind: "weather",
      key: `weather:${place}`,
      place,
    });
  }, [location?.place, location?.district]);
  return <WeatherPage />;
}

export const Route = createFileRoute("/_authenticated/weather")({
  head: () =>
    buildPageHead({
      title: "Farm Weather & 24h Spray Window | MarketMitra",
      description:
        "Live farm weather, rain risk, and 24-hour spraying window — MarketMitra Agriculture Intelligence",
      path: "/weather",
    }),
  component: WeatherRouteView,
});
