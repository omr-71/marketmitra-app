import { createFileRoute } from "@tanstack/react-router";

import { HomePage } from "@/components/HomePage";
import { buildPageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/home")({
  head: () =>
    buildPageHead({
      title: "Dashboard | MarketMitra",
      description:
        "Live APMC market prices, local farm weather, and market guidance for your district in one place.",
      path: "/home",
    }),
  component: HomePage,
});
