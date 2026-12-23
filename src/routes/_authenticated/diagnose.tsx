import { createFileRoute } from "@tanstack/react-router";
import { DiagnosePage } from "@/components/DiagnosePage";
import { buildPageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/diagnose")({
  head: () =>
    buildPageHead({
      title: "Crop Disease Identifier | MarketMitra",
      description:
        "Photograph a crop leaf to identify visible crop conditions and review practical management guidance in English, Marathi, or Hindi.",
      path: "/diagnose",
    }),
  component: DiagnosePage,
});
