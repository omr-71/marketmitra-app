import { createFileRoute } from "@tanstack/react-router";

import { WeatherPage } from "@/components/WeatherPage";
import { buildPageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/weather")({
  head: () =>
    buildPageHead({
      title: "Farm Weather & 24h Spray Window | MarketMitra",
      description:
        "Live farm weather, rain risk, and 24-hour spraying window — MarketMitra Agriculture Intelligence",
      path: "/weather",
    }),
  component: WeatherPage,
});
