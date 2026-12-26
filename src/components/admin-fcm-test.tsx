import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, CheckCircle2, Loader2, Smartphone, Volume2, XCircle } from "lucide-react";
import { useState } from "react";

import { AdminCard, StatusPill } from "@/components/admin/admin-primitives";
import { playMitraChime } from "@/lib/native-notifications";
import { sendAdminFcmTest } from "@/lib/notification.functions";

export type FcmTestResult = {
  status?: string;
  accepted?: number;
  eligibleDevices?: number;
  attemptedSends?: number;
  skipReasons?: Record<string, number>;
  failureReasons?: Record<string, number>;
  errorCode?: string;
  diagnosticCode?: string;
  environmentProjectId?: string;
  serviceAccountProjectId?: string;
  stage?: string;
  safeMessage?: string;
};

function formatReasonCounts(map?: Record<string, number>): string | null {
  if (!map) return null;
  const entries = Object.entries(map).filter(([, count]) => count > 0);
  if (entries.length === 0) return null;
  return entries.map(([k, v]) => `${k} (${v})`).join(", ");
}

export function describeFcmTestResult(result: FcmTestResult | null): {
  message: string | null;
  ok: boolean;
} {
  if (!result) return { message: null, ok: false };
  if (result.status === "accepted" && (result.accepted ?? 0) >= 1) {
    const count = result.accepted ?? 1;
    const failedSummary = formatReasonCounts(result.failureReasons);
    return {
      ok: true,
      message:
        count === 1
          ? `FCM accepted the test notification. Confirm receipt on the Android device.${failedSummary ? ` (Other device errors: ${failedSummary})` : ""}`
          : `FCM accepted the test notification for ${count} registered Android devices.${failedSummary ? ` (Other device errors: ${failedSummary})` : ""}`,
    };
  }
  if (result.status === "no_device") {
    return {
      ok: false,
      message: "No registered Android device is associated with this administrator.",
    };
  }
  if (result.status === "preferences_blocked") {
    return {
      ok: false,
      message: "The test was blocked by your notification preferences.",
    };
  }
  if (result.status === "delivery_error") {
    const failureDetail = formatReasonCounts(result.failureReasons);
    const detail = [
      result.errorCode,
      result.safeMessage,
      failureDetail && !result.errorCode ? failureDetail : null,
    ]
      .filter(Boolean)
      .join(" — ");
    return {
      ok: false,
      message: `FCM delivery failed${detail ? `: ${detail}` : "."}`,
    };
  }
  if (result.status === "authorization_error") {
    return {
      ok: false,
      message: "Authentication or administrator authorization failed.",
    };
  }
  if (result.status === "diagnostic_error") {
    const diagnosticMessages: Record<string, string> = {
      FIREBASE_CONFIG_MISSING: "Firebase server configuration is missing.",
      FIREBASE_JSON_INVALID: "Firebase service account configuration is invalid.",
      FIREBASE_PROJECT_MISMATCH: "Firebase project mismatch.",
      FIREBASE_CREDENTIALS_INVALID: "Firebase credentials are incomplete or invalid.",
      FIREBASE_ADMIN_INIT_FAILED: "Firebase Admin initialization failed.",
      DATABASE_ERROR: "Database access failed during the notification test.",
      AUTHORIZATION_ERROR: "Administrator authorization failed.",
      FCM_SEND_FAILED: "Firebase rejected the notification send request.",
    };
    let message =
      diagnosticMessages[result.diagnosticCode ?? ""] ??
      "The notification test could not be completed.";
    if (result.stage && result.errorCode) {
      message += ` Stage: ${result.stage}. Error: ${result.errorCode}${
        result.safeMessage ? ` — ${result.safeMessage}` : ""
      }`;
    } else if (result.safeMessage) {
      message += ` (${result.safeMessage})`;
    }
    return { ok: false, message };
  }
  const skipped = formatReasonCounts(result.skipReasons);
  const failed = formatReasonCounts(result.failureReasons);
  const extra = [
    result.status ? `status=${result.status}` : null,
    result.errorCode ? `code=${result.errorCode}` : null,
    result.safeMessage ? result.safeMessage : null,
    failed ? `failures=${failed}` : null,
    skipped ? `skipped=${skipped}` : null,
  ]
    .filter(Boolean)
    .join(" | ");
  return {
    ok: false,
    message: extra ? `Notification not delivered (${extra}).` : "The notification was not sent.",
  };
}

export function AdminFcmTest() {
  const sendTest = useServerFn(sendAdminFcmTest);
  const [result, setResult] = useState<FcmTestResult | null>(null);

  const mutation = useMutation({
    mutationFn: () => sendTest({ data: {} }),
    onSuccess: (value) => setResult(value as FcmTestResult),
    onError: (error) =>
      setResult({
        status:
          error instanceof Error && /authorized|forbidden/i.test(error.message)
            ? "authorization_error"
            : "delivery_error",
        safeMessage: error instanceof Error ? error.message : String(error),
      }),
  });

  const summary = describeFcmTestResult(result);

  return (
    <AdminCard
      title="Test Push Notification"
      subtitle="Dispatches a live FCM push to the Android device registered to this administrator."
      icon={<Smartphone className="size-4" />}
      action={
        result ? (
          <StatusPill
            label={summary.ok ? "Accepted" : "Needs attention"}
            tone={summary.ok ? "success" : "warning"}
          />
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={mutation.isPending}
          onClick={() => {
            setResult(null);
            mutation.mutate();
          }}
          className="adm-btn-primary inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
        >
          {mutation.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <BellRing className="size-4" />
          )}
          <span>{mutation.isPending ? "Sending test push…" : "Send test push"}</span>
        </button>

        <button
          type="button"
          onClick={() => playMitraChime()}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-semibold text-foreground transition hover:bg-muted/60"
        >
          <Volume2 className="size-4 text-primary" />
          <span>Preview chime</span>
        </button>
      </div>

      {summary.message && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2.5 rounded-xl p-3.5 text-xs leading-relaxed"
          style={{
            background: summary.ok ? "var(--adm-accent-soft)" : "var(--adm-warn-soft)",
            border: `1px solid ${summary.ok ? "var(--adm-accent-border)" : "var(--adm-warn-border)"}`,
            color: summary.ok ? "var(--adm-accent)" : "var(--adm-warn)",
          }}
        >
          {summary.ok ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          ) : (
            <XCircle className="mt-0.5 size-4 shrink-0" />
          )}
          <p className="font-medium">{summary.message}</p>
        </div>
      )}
    </AdminCard>
  );
}
