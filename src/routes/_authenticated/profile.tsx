import { createFileRoute } from "@tanstack/react-router";

import { ProfilePage } from "@/components/ProfilePage";
import { buildPageHead } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () =>
    buildPageHead({
      title: "Profile | MarketMitra",
      description: "Manage your MarketMitra profile, farming location, and saved crops.",
      path: "/profile",
      robots: "noindex, nofollow",
    }),
  component: ProfilePage,
});
