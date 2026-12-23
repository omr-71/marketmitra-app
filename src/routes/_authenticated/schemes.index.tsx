import { createFileRoute } from "@tanstack/react-router";
import { SchemesPage } from "@/components/SchemesPage";
import { buildPageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/schemes/")({
  head: () =>
    buildPageHead({
      title: "Government Schemes for Farmers | MarketMitra",
      description:
        "All-India Central and State government agriculture schemes for farmers — PM-KISAN, PMFBY, KCC, PM-KUSUM, drip irrigation, machinery subsidies, and AgriStack Farmer ID.",
      path: "/schemes",
    }),
  component: SchemesPage,
});
