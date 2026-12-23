import { createFileRoute } from "@tanstack/react-router";
import { LinkPage } from "@/components/MitraLinkPage";
import { buildPageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/link")({
  head: () =>
    buildPageHead({
      title: "Mitra Link — Local Farm Resource Network | MarketMitra",
      description:
        "Coordinate tractors, harvesters, crates, and farm equipment with nearby farmers on Mitra Link.",
      path: "/link",
    }),
  component: LinkPage,
});
