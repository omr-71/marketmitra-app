import { createFileRoute } from "@tanstack/react-router";

import { SettingsPage } from "@/components/SettingsPage";
import { buildPageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () =>
    buildPageHead({
      title: "Settings | MarketMitra",
      description: "Manage language, alerts, voice, display theme, and account settings.",
      path: "/settings",
      robots: "noindex, nofollow",
    }),
  component: SettingsPage,
});
