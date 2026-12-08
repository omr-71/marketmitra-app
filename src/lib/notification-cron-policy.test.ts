import assert from "node:assert/strict";
import test from "node:test";

import { isAuthorizedCronRequest, verifyCronRequest } from "./notification-cron-policy.ts";

test("cron authorization rejects missing secrets and headers", () => {
  assert.equal(isAuthorizedCronRequest(null, "configured-secret"), false);
  assert.equal(isAuthorizedCronRequest("Bearer configured-secret", undefined), false);
  assert.equal(isAuthorizedCronRequest("Bearer configured-secret", ""), false);
  assert.equal(isAuthorizedCronRequest("Bearer configured-secret", "   \r\n"), false);
  assert.equal(isAuthorizedCronRequest("Bearer configured-secret", '""'), false);
});

test("cron authorization rejects invalid credentials and foreign auth schemes", () => {
  assert.equal(isAuthorizedCronRequest("Bearer wrong-secret", "configured-secret"), false);
  assert.equal(isAuthorizedCronRequest("Basic configured-secret", "configured-secret"), false);
  assert.equal(isAuthorizedCronRequest(null, "configured-secret", "wrong-secret"), false);
});

test("cron authorization accepts Bearer, case/whitespace variants, quoted values, raw token, and x-cron-secret", () => {
  assert.equal(isAuthorizedCronRequest("Bearer configured-secret", "configured-secret"), true);
  assert.equal(isAuthorizedCronRequest("bearer   configured-secret  ", "configured-secret"), true);
  assert.equal(isAuthorizedCronRequest("Bearer configured-secret", "configured-secret\r\n"), true);
  assert.equal(isAuthorizedCronRequest("Bearer configured-secret", '"configured-secret"'), true);
  assert.equal(isAuthorizedCronRequest('Bearer "configured-secret"', "configured-secret"), true);
  assert.equal(isAuthorizedCronRequest("Bearer configured-secret", "Bearer configured-secret"), true);
  assert.equal(isAuthorizedCronRequest("configured-secret", "configured-secret"), true);
  assert.equal(isAuthorizedCronRequest(null, "configured-secret", "configured-secret"), true);
});

test("verifyCronRequest returns non-sensitive diagnostics for mismatch analysis", () => {
  const lengthMismatch = verifyCronRequest({
    authorization: "Bearer short",
    cronSecret: "configured-secret\r\n",
  });
  assert.equal(lengthMismatch.authorized, false);
  assert.equal(lengthMismatch.reason, "length_mismatch");
  assert.equal(lengthMismatch.diagnostics.envHadWhitespace, true);
  assert.equal(lengthMismatch.diagnostics.envLength, "configured-secret".length);
  assert.equal(lengthMismatch.diagnostics.tokenLength, "short".length);
  assert.equal(lengthMismatch.diagnostics.authScheme, "bearer");
  assert.equal(JSON.stringify(lengthMismatch).includes("configured-secret"), false);

  const exactLenMismatch = verifyCronRequest({
    authorization: "Bearer xonfigured-secret",
    cronSecret: "configured-secret",
  });
  assert.equal(exactLenMismatch.authorized, false);
  assert.equal(exactLenMismatch.reason, "secret_mismatch");
  assert.equal(exactLenMismatch.diagnostics.envLength, exactLenMismatch.diagnostics.tokenLength);
});
