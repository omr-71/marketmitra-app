import assert from "node:assert/strict";
import test from "node:test";

import {
  decideBackNavigation,
  resolveFallbackParentPath,
} from "./apk-back-navigation.ts";

test("navigates back through in-app history across tabs and sub-pages", () => {
  // Home -> Select crop (/crops) -> Diagnose (/diagnose) -> Back goes to /crops
  assert.deepEqual(
    decideBackNavigation({
      pathname: "/diagnose",
      canGoBack: true,
      previousPathname: "/crops",
    }),
    { action: "history_back" },
  );

  // /crops -> Back goes to /home
  assert.deepEqual(
    decideBackNavigation({
      pathname: "/crops",
      canGoBack: true,
      previousPathname: "/home",
    }),
    { action: "history_back" },
  );

  // /market/Lasalgaon -> Back goes to /markets
  assert.deepEqual(
    decideBackNavigation({
      pathname: "/market/Lasalgaon",
      canGoBack: true,
      previousPathname: "/markets",
    }),
    { action: "history_back" },
  );
});

test("exits only at primary home/root screen with no usable back stack", () => {
  assert.deepEqual(
    decideBackNavigation({
      pathname: "/home",
      canGoBack: false,
      previousPathname: null,
    }),
    { action: "root" },
  );

  // Signing in from /auth -> /home must not loop back into /auth
  assert.deepEqual(
    decideBackNavigation({
      pathname: "/home",
      canGoBack: true,
      previousPathname: "/auth",
    }),
    { action: "root" },
  );

  assert.deepEqual(
    decideBackNavigation({
      pathname: "/auth",
      canGoBack: true,
      previousPathname: "/",
    }),
    { action: "root" },
  );
});

test("falls back cleanly to parent routes when deep-linked without history", () => {
  assert.equal(resolveFallbackParentPath("/market/Lasalgaon"), "/markets");
  assert.equal(resolveFallbackParentPath("/predict"), "/markets");
  assert.equal(resolveFallbackParentPath("/markets"), "/crops");
  assert.equal(resolveFallbackParentPath("/crops"), "/home");
  assert.equal(resolveFallbackParentPath("/diagnose"), "/home");
  assert.equal(resolveFallbackParentPath("/settings"), "/profile");
  assert.equal(resolveFallbackParentPath("/schemes/pm-kisan"), "/schemes");
  assert.equal(resolveFallbackParentPath("/home"), null);

  assert.deepEqual(
    decideBackNavigation({
      pathname: "/market/Lasalgaon",
      canGoBack: false,
      previousPathname: null,
    }),
    { action: "navigate_parent", to: "/markets" },
  );

  // Deep-linked sub-page after auth redirect must still go to parent route, not /auth
  assert.deepEqual(
    decideBackNavigation({
      pathname: "/diagnose",
      canGoBack: true,
      previousPathname: "/auth",
    }),
    { action: "navigate_parent", to: "/home" },
  );
});
