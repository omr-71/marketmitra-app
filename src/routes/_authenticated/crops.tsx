import { createFileRoute } from "@tanstack/react-router";
import { CropsPage } from "@/components/CropsPage";
import { buildPageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/crops")({
  head: () =>
    buildPageHead({
      title: "Select Crop & Market Rates | MarketMitra",
      description:
        "Choose a crop and quantity to compare official APMC market prices and estimate your net return.",
      path: "/crops",
    }),
  component: CropsPage,
});
