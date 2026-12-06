import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { RouteShellSkeleton } from "./components/skeletons";
import { isApkOrMobileViewport } from "./lib/native-surface";
import { routeTree } from "./routeTree.gen";

function AdaptiveRoutePending() {
  if (isApkOrMobileViewport()) return null;
  return <RouteShellSkeleton />;
}

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Keep visited tabs hot in memory and avoid redundant refetches on switch.
        staleTime: 10 * 60 * 1000,
        gcTime: 60 * 60 * 1000,
        refetchOnWindowFocus: false,
        refetchOnMount: true,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPendingComponent: AdaptiveRoutePending,
    defaultPendingMs: 120,
    defaultPendingMinMs: 0,
    // Prefetch route code + data immediately upon intent with zero lag.
    defaultPreload: "intent",
    defaultPreloadDelay: 0,
    defaultPreloadStaleTime: 60_000,
  });

  return router;
};
