import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCanGoBack, useRouter } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, HelpCircle, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Screen, useShell } from "@/components/app-shell";
import {
  DiagnoseExactView,
  type CropOption,
  type DiagnoseResultData,
  type DiagnoseSeverity,
  type RecentCheckItem,
  type RegionalGuideItem,
} from "@/components/DiagnoseExactView";
import { openMitraAI } from "@/components/mitra-ai-launcher";
import { vibrateLight } from "@/components/MitraChatControls";
import { track } from "@/lib/analytics";
import { useAuth } from "@/lib/auth";
import { checkCropPhotoQuality, toCompactCropImageDataUrl } from "@/lib/crop-image";
import { crops } from "@/lib/crops";
import { COMMON_CROP_ISSUES } from "@/lib/diagnose-common-guide";
import { reprojectPlanForLang } from "@/lib/diagnose-catalog";
import { DIAGNOSE_I18N, localizeCropLabel } from "@/lib/diagnose-i18n";
import {
  cleanIssueTitle,
  computeImageScanHash,
  derivePlanFromLegacyDiagnosis,
  type StructuredDiagnosisPlan,
} from "@/lib/diagnose-plan";
import {
  deleteCropDiagnosis,
  diagnoseCropImage,
  listCropDiagnoses,
  type SavedDiagnosis,
} from "@/lib/diagnose.functions";
import { useLang } from "@/lib/i18n";
import { useLocationContext } from "@/lib/location";
import { useSession } from "@/lib/session";
import { dedupedFetch, readSwrCache, writeSwrCache } from "@/lib/swr-cache";

const L = {
  title: { en: "Crop disease check", mr: "पीक रोग तपासणी", hi: "फसल रोग जाँच" },
  subtitle: {
    en: "Check leaf photo with AI",
    mr: "पानाच्या फोटोवरून पीक तपासणी",
    hi: "पत्ते की फ़ोटो से फसल जाँच",
  },
  tipsTitle: { en: "Photo tips", mr: "फोटो टिप्स", hi: "फ़ोटो टिप्स" },
  tip1: {
    en: "Natural daylight",
    mr: "नैसर्गिक उजेडात फोटो घ्या",
    hi: "दिन के उजाले में फ़ोटो लें",
  },
  tip2: {
    en: "One clear leaf close-up",
    mr: "एका खराब पानाचा जवळून स्पष्ट फोटो",
    hi: "एक साफ़ पत्ते की पास से फ़ोटो",
  },
  tip3: {
    en: "Hold steady — no blur",
    mr: "हात स्थिर ठेवा — धुसर नको",
    hi: "हाथ स्थिर रखें — धुँधली न हो",
  },
  qualityDark: {
    en: "Photo looks dark — retake in daylight if result looks unsure.",
    mr: "फोटो अंधारलेला वाटतो — उजेडात पुन्हा घेतल्यास अधिक अचूक निकाल मिळेल.",
    hi: "फ़ोटो में रोशनी कम है — दिन के उजाले में बेहतर पहचान मिलेगी।",
  },
  qualityBlurry: {
    en: "Photo looks blurry — hold steady for a sharper diagnosis.",
    mr: "फोटो धुसर वाटतो — स्पष्ट निदानासाठी हात स्थिर ठेवा.",
    hi: "फ़ोटो धुँधली लग रही है — साफ़ पहचान के लिए हाथ स्थिर रखें।",
  },
  qualitySmall: {
    en: "Photo resolution is low — move closer to the affected leaf.",
    mr: "फोटो लहान आहे — खराब पानाच्या जवळून फोटो घ्या.",
    hi: "फ़ोटो छोटी है — खराब पत्ते के पास से फ़ोटो लें।",
  },
  authRequired: {
    en: "Sign in to run AI leaf diagnosis and save checks.",
    mr: "AI पान तपासणीसाठी साइन इन करा.",
    hi: "AI पत्ती जाँच के लिए साइन इन करें।",
  },
  invalidImage: {
    en: "Could not read that photo. Choose a JPG, PNG, or WebP leaf image.",
    mr: "हा फोटो वाचता आला नाही. JPG, PNG किंवा WebP फोटो निवडा.",
    hi: "यह फ़ोटो पढ़ी नहीं जा सकी। JPG, PNG या WebP फ़ोटो चुनें।",
  },
  imageTooLarge: {
    en: "This photo is too large. Take a new picture or pick a smaller one.",
    mr: "हा फोटो खूप मोठा आहे. नवीन किंवा लहान फोटो निवडा.",
    hi: "यह फ़ोटो बहुत बड़ी है। नई या छोटी फ़ोटो चुनें।",
  },
  networkError: {
    en: "Could not complete check. Please check connection and retry.",
    mr: "तपासणी पूर्ण होऊ शकली नाही. कृपया पुन्हा प्रयत्न करा.",
    hi: "जाँच पूरी नहीं हो सकी। कृपया फिर कोशिश करें।",
  },
  busyError: {
    en: "AI check is busy right now. Wait a few seconds and retry.",
    mr: "सेवा सध्या व्यस्त आहे. काही सेकंदांनी पुन्हा प्रयत्न करा.",
    hi: "सेवा अभी व्यस्त है। कुछ सेकंड बाद फिर कोशिश करें।",
  },
} as const;

function isUnauthorizedError(error: unknown): boolean {
  if (!error) return false;
  const msg = error instanceof Error ? error.message : String(error);
  return /\b401\b|unauthoriz|invalid token|no authorization/i.test(msg);
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function mapSeverity(sev: StructuredDiagnosisPlan["severity"]): DiagnoseSeverity {
  if (sev === "severe") return "high";
  if (sev === "moderate") return "moderate";
  if (sev === "none") return "none";
  return "low";
}

const SCAN_CACHE_KEY = "mm_diagnose_hash_cache_v2";
const SCAN_CACHE_LIMIT = 30;

type ClientScanCacheEntry = {
  hash: string;
  at: number;
  plan: StructuredDiagnosisPlan;
  savedId?: string | null;
};

function readClientScanCache(hash: string): ClientScanCacheEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SCAN_CACHE_KEY);
    if (!raw) return null;
    const list = JSON.parse(raw) as ClientScanCacheEntry[];
    if (!Array.isArray(list)) return null;
    return list.find((e) => e.hash === hash) ?? null;
  } catch {
    return null;
  }
}

function writeClientScanCache(entry: ClientScanCacheEntry) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(SCAN_CACHE_KEY);
    const prev = raw ? (JSON.parse(raw) as ClientScanCacheEntry[]) : [];
    const next = [
      entry,
      ...(Array.isArray(prev) ? prev.filter((e) => e.hash !== entry.hash) : []),
    ].slice(0, SCAN_CACHE_LIMIT);
    window.localStorage.setItem(SCAN_CACHE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

function mapPlanToResultData(
  plan: StructuredDiagnosisPlan,
  opts: { imageUrl?: string | null; beforeImageUrl?: string | null },
): DiagnoseResultData {
  return {
    isValidPlantPhoto: plan.isValidPlantPhoto,
    cropDetected: plan.cropDetected || "Crop",
    issueName: plan.issueName || (plan.issueType === "healthy" ? "Healthy leaf" : "Unclear leaf"),
    issueType: plan.issueType,
    confidencePct: plan.confidencePct,
    severity: mapSeverity(plan.severity),
    summarySimple: plan.summarySimple,
    ...(plan.whyThisHappened ? { whyThisHappened: plan.whyThisHappened } : {}),
    ...(plan.applicationType ? { applicationType: plan.applicationType } : {}),
    ...(plan.pestCheckNote ? { pestCheckNote: plan.pestCheckNote } : {}),
    ...(plan.possibleMatches && plan.possibleMatches.length > 0
      ? {
          possibleMatches: plan.possibleMatches.map((m) => ({
            label: m.label,
            ...(m.issueId ? { issueId: m.issueId } : {}),
          })),
        }
      : {}),
    nonSprayFix: plan.nonSprayFix,
    chemicalProducts: plan.chemicalProducts.map((p) => ({
      rank: p.rank,
      name: p.name,
      activeIngredient: p.activeIngredient,
      ...(p.formulation ? { formulation: p.formulation } : {}),
      ...(p.modeTag ? { modeTag: p.modeTag } : {}),
      brandExamples: p.brandExamples,
      doseValuePerLiter: p.doseValuePerLiter,
      doseUnit: p.doseUnit,
      ...(p.doseNote ? { doseNote: p.doseNote } : {}),
      sprayIntervalDays: p.sprayIntervalDays,
      maxSprays: p.maxSprays,
      phiDays: p.phiDays,
      rainfastHours: p.rainfastHours,
      ...(p.targetNote ? { targetNote: p.targetNote } : {}),
    })),
    organicProducts: plan.organicProducts.map((p) => ({
      rank: p.rank,
      name: p.name,
      activeIngredient: p.activeIngredient,
      ...(p.formulation ? { formulation: p.formulation } : {}),
      ...(p.modeTag ? { modeTag: p.modeTag } : {}),
      brandExamples: p.brandExamples,
      doseValuePerLiter: p.doseValuePerLiter,
      doseUnit: p.doseUnit,
      ...(p.doseNote ? { doseNote: p.doseNote } : {}),
      sprayIntervalDays: p.sprayIntervalDays,
      maxSprays: p.maxSprays,
      phiDays: p.phiDays,
      rainfastHours: p.rainfastHours,
      ...(p.targetNote ? { targetNote: p.targetNote } : {}),
    })),
    ...(plan.companionNote ? { companionNote: plan.companionNote } : {}),
    mixAndSpraySteps: plan.mixAndSpraySteps,
    safetyTips: plan.safetyTips,
    ...(opts.imageUrl ? { imageUrl: opts.imageUrl } : {}),
    ...(opts.beforeImageUrl ? { beforeImageUrl: opts.beforeImageUrl } : {}),
  };
}

function normalizeCropId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const k = raw.trim().toLowerCase();
  if (k === "soyabean" || k === "soybean") return "soybean";
  if (k === "grape" || k === "grapes") return "grapes";
  if (k === "green chilli" || k === "chilli" || k === "chillies") return "chilli";
  const matched = crops.find(
    (c) =>
      c.id.toLowerCase() === k ||
      c.commodity.toLowerCase() === k ||
      c.name.en.toLowerCase() === k ||
      c.name.mr === raw.trim() ||
      c.name.hi === raw.trim(),
  );
  if (matched) return matched.id === "soyabean" ? "soybean" : matched.id;
  if (k === "pomegranate") return "pomegranate";
  return null;
}

function formatCheckDate(iso: string, lang: "en" | "mr" | "hi"): string {
  const cpy = DIAGNOSE_I18N[lang];
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const diffDays = Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) return cpy.today;
    if (diffDays === 1) return cpy.yesterday;
    if (diffDays < 14) return cpy.daysAgo(diffDays);
    const locale = lang === "mr" ? "mr-IN" : lang === "hi" ? "hi-IN" : "en-GB";
    return d.toLocaleDateString(locale, { day: "numeric", month: "short" });
  } catch {
    return "";
  }
}

function computeFollowUpLabel(
  iso: string,
  plan: StructuredDiagnosisPlan,
  lang: "en" | "mr" | "hi",
): string | null {
  if (plan.issueType === "healthy" || plan.issueType === "unclear" || plan.confidencePct < 60) {
    return null;
  }
  const interval =
    plan.chemicalProducts[0]?.sprayIntervalDays ??
    plan.organicProducts[0]?.sprayIntervalDays ??
    null;
  if (!interval || interval <= 0) return null;
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const elapsedDays = Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
    const remaining = interval - elapsedDays;
    const cpy = DIAGNOSE_I18N[lang];
    if (remaining <= 0) return cpy.recheckDueNow;
    return cpy.recheckInDays(remaining);
  } catch {
    return null;
  }
}

export function DiagnosePage() {
  const { lang } = useLang();
  const { session, loading: authLoading } = useAuth();
  const { profile } = useSession();
  const { location } = useLocationContext();
  const qc = useQueryClient();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const { goToTab } = useShell();

  const userId = session?.user?.id ?? null;
  const isAuthenticated = !authLoading && Boolean(userId);

  const cpy = DIAGNOSE_I18N[lang];
  const [tipsOpen, setTipsOpen] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatusText, setScanStatusText] = useState(cpy.scanStage1);
  const [scanningImageUrl, setScanningImageUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [photoWarning, setPhotoWarning] = useState<string | null>(null);
  const lastFileRef = useRef<File | null>(null);
  const lastPreviewUrlRef = useRef<string | null>(null);
  const activeScanTokenRef = useRef(0);

  // Store language-independent raw plan so switching EN / HI / MR updates the open
  // Result Screen instantaneously in 0ms with ZERO extra API calls!
  const [rawResultPlan, setRawResultPlan] = useState<{
    plan: StructuredDiagnosisPlan;
    imageUrl?: string | null;
    beforeImageUrl?: string | null;
  } | null>(null);
  const [activeCheck, setActiveCheck] = useState<RecentCheckItem | null>(null);
  const [isSaved, setIsSaved] = useState(false);

  const result = useMemo<DiagnoseResultData | null>(() => {
    if (!rawResultPlan) return null;
    const localized = reprojectPlanForLang(rawResultPlan.plan, lang);
    return mapPlanToResultData(localized, {
      imageUrl: rawResultPlan.imageUrl ?? null,
      beforeImageUrl: rawResultPlan.beforeImageUrl ?? null,
    });
  }, [lang, rawResultPlan]);

  const diagnoseFn = useServerFn(diagnoseCropImage);
  const listFn = useServerFn(listCropDiagnoses);
  const deleteFn = useServerFn(deleteCropDiagnosis);

  // Strict auth-gated history fetch — zero 401 console noise
  const cachedHistory = useMemo(
    () =>
      userId ? readSwrCache<SavedDiagnosis[]>(`crop-diagnoses:${userId}`, 30 * 60 * 1000) : null,
    [userId],
  );

  const history = useQuery({
    queryKey: ["crop-diagnoses", userId],
    enabled: isAuthenticated,
    queryFn: ({ signal }) =>
      dedupedFetch(
        `crop-diagnoses:${userId}`,
        async () => {
          const rows = await listFn();
          if (userId) writeSwrCache(`crop-diagnoses:${userId}`, rows);
          return rows;
        },
        signal,
      ),
    retry: false,
    staleTime: 2 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    ...(cachedHistory
      ? {
          initialData: cachedHistory.data,
          initialDataUpdatedAt: cachedHistory.updatedAt,
        }
      : {}),
  });

  const historyUnauthorized = isUnauthorizedError(history.error);
  const recentChecks = useMemo<RecentCheckItem[]>(() => {
    if (!isAuthenticated || historyUnauthorized) return [];
    const rows = history.data ?? [];
    const seen = new Set<string>();
    const seenFollowUpCrop = new Set<string>();
    const out: RecentCheckItem[] = [];
    for (const row of rows) {
      const basePlan =
        row.plan ??
        derivePlanFromLegacyDiagnosis({
          crop: row.crop ?? row.cropHint ?? "",
          condition: row.condition ?? "",
          confidence: row.confidence,
          severity: row.severity,
          whatItIs: row.whatItIs ?? "",
          whyItHappens: row.whyItHappens ?? "",
          whatToDoNow: row.whatToDoNow,
        });
      const localized = reprojectPlanForLang(basePlan, lang);
      const displayCrop = localizeCropLabel(localized.cropDetected || row.cropHint, lang);
      const displayIssue = cleanIssueTitle(localized.issueName, displayCrop);
      const dedupeKey = `${displayCrop.toLowerCase()}|${displayIssue.toLowerCase()}|${formatCheckDate(row.createdAt, lang)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const cropKey = displayCrop.toLowerCase();
      let followUpLabel: string | null = null;
      if (!seenFollowUpCrop.has(cropKey)) {
        followUpLabel = computeFollowUpLabel(row.createdAt, basePlan, lang);
        if (followUpLabel) seenFollowUpCrop.add(cropKey);
      }

      out.push({
        id: row.id,
        crop: displayCrop,
        issueName: displayIssue,
        dateLabel: formatCheckDate(row.createdAt, lang),
        severity: mapSeverity(localized.severity),
        ...(followUpLabel ? { followUpLabel } : {}),
        ...(row.imageUrl ? { thumbnailUrl: row.imageUrl } : {}),
        result: mapPlanToResultData(localized, { imageUrl: row.imageUrl }),
        rawPlan: basePlan,
      });
    }
    return out;
  }, [history.data, historyUnauthorized, isAuthenticated, lang]);

  // Real default My Farm crop & district label (null if unset — never force Wheat)
  const defaultCropId = useMemo(() => {
    const saved = profile.saved_crops ?? [];
    for (const raw of saved) {
      const id = normalizeCropId(raw);
      if (id) return id;
    }
    return null;
  }, [profile.saved_crops]);

  const regionLabel = profile.district?.trim() || location?.district?.trim() || null;

  const allCropOptions = useMemo<CropOption[]>(() => {
    const out: CropOption[] = crops.map((c) => ({
      id: c.id === "soyabean" ? "soybean" : c.id,
      label: c.name[lang],
    }));
    if (!out.some((c) => c.id === "pomegranate")) {
      out.push({
        id: "pomegranate",
        label: lang === "mr" ? "डाळिंब" : lang === "hi" ? "अनार" : "Pomegranate",
      });
    }
    return out;
  }, [lang]);

  const regionalGuides = useMemo<RegionalGuideItem[]>(
    () =>
      COMMON_CROP_ISSUES.map((item) => ({
        id: item.id,
        title: item.issue[lang],
        subtitle: `${item.cropLabel[lang]} · ${item.shortHint[lang]}`,
        dotColor: item.dotTone,
        cropId: item.cropId === "soyabean" ? "soybean" : item.cropId,
        lookFor: item.lookFor[lang],
      })),
    [lang],
  );

  // Clean scan status text timer while real API call runs (localized, honest 8s note)
  useEffect(() => {
    if (!isScanning) return;
    setScanStatusText(cpy.scanStage1);
    const t1 = window.setTimeout(() => setScanStatusText(cpy.scanStage2), 1000);
    const t2 = window.setTimeout(() => setScanStatusText(cpy.scanStage3), 2800);
    const t3 = window.setTimeout(() => setScanStatusText(cpy.scanStageSlow), 8000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [cpy.scanStage1, cpy.scanStage2, cpy.scanStage3, cpy.scanStageSlow, isScanning]);

  const handleCancelScan = useCallback(() => {
    activeScanTokenRef.current += 1;
    setIsScanning(false);
    vibrateLight(6);
  }, []);

  // Ensure initial scroll starts at top so the emerald hero card sits cleanly below the floating pill
  const pageContainerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const panel = pageContainerRef.current?.closest(".mm-tab-panel");
    if (panel instanceof HTMLElement && panel.scrollTop > 0) {
      panel.scrollTop = 0;
    }
  }, []);

  const handleBack = useCallback(() => {
    vibrateLight(6);
    if (goToTab?.(0)) return;
    if (canGoBack) {
      router.history.back();
      return;
    }
    void router.navigate({ to: "/home" });
  }, [canGoBack, goToTab, router]);

  const runAnalysis = useCallback(
    async (
      file: File,
      cropId: string | null,
      compareCheck?: RecentCheckItem,
      previewUrl?: string,
    ) => {
      setErrorMessage(null);
      setPhotoWarning(null);
      lastFileRef.current = file;
      if (previewUrl) {
        lastPreviewUrlRef.current = previewUrl;
        setScanningImageUrl(previewUrl);
      }

      if (!isAuthenticated) {
        setErrorMessage(L.authRequired[lang]);
        return;
      }

      let dataUrl: string;
      try {
        dataUrl = await toCompactCropImageDataUrl(file);
        if (!previewUrl) {
          lastPreviewUrlRef.current = dataUrl;
          setScanningImageUrl(dataUrl);
        }
        const q = await checkCropPhotoQuality(dataUrl);
        if (!q.ok) {
          if (q.issues.includes("dark")) setPhotoWarning(L.qualityDark[lang]);
          else if (q.issues.includes("blurry")) setPhotoWarning(L.qualityBlurry[lang]);
          else if (q.issues.includes("small")) setPhotoWarning(L.qualitySmall[lang]);
        }
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        setErrorMessage(code === "IMAGE_TOO_LARGE" ? L.imageTooLarge[lang] : L.invalidImage[lang]);
        return;
      }

      // SHA-256 cache check decoupled from display language:
      // same photo + crop returns identical classification in 0ms across EN / HI / MR!
      const scanHash = await computeImageScanHash(dataUrl, cropId);
      const cachedHit = readClientScanCache(scanHash);
      if (cachedHit) {
        setRawResultPlan({
          plan: cachedHit.plan,
          imageUrl: dataUrl,
          beforeImageUrl: compareCheck?.thumbnailUrl ?? null,
        });
        setActiveCheck(compareCheck ?? null);
        setIsSaved(Boolean(cachedHit.savedId));
        return;
      }

      const scanToken = activeScanTokenRef.current + 1;
      activeScanTokenRef.current = scanToken;
      setIsScanning(true);
      track("diagnose_started", { label: cropId });

      try {
        const res = await diagnoseFn({
          data: {
            requestId: makeUuid(),
            image: dataUrl,
            lang,
            ...(cropId ? { cropHint: cropId } : {}),
          },
        });

        if (activeScanTokenRef.current !== scanToken) return;

        if (!res.ok) {
          track("diagnose_failed", { label: res.reason });
          setErrorMessage(res.reason === "busy" ? L.busyError[lang] : L.networkError[lang]);
          return;
        }

        if (!res.usable) {
          setRawResultPlan({
            plan: {
              isValidPlantPhoto: false,
              cropDetected: cropId ?? "Crop",
              issueName: "",
              issueType: "unclear",
              confidencePct: 0,
              severity: "none",
              urgency: "monitor",
              summarySimple: res.advice,
              whyThisHappened: "",
              nonSprayFix: [],
              chemicalProducts: [],
              organicProducts: [],
              mixAndSpraySteps: [],
              safetyTips: [],
            },
            imageUrl: dataUrl,
            beforeImageUrl: compareCheck?.thumbnailUrl ?? null,
          });
          setActiveCheck(compareCheck ?? null);
          setIsSaved(false);
          return;
        }

        const plan =
          res.plan ??
          derivePlanFromLegacyDiagnosis({
            crop: res.crop,
            condition: res.condition,
            confidence: res.confidence,
            severity: res.severity,
            whatItIs: res.whatItIs,
            whyItHappens: res.whyItHappens,
            whatToDoNow: res.whatToDoNow,
          });

        writeClientScanCache({
          hash: scanHash,
          at: Date.now(),
          plan,
          savedId: res.savedId ?? null,
        });

        setRawResultPlan({
          plan,
          imageUrl: dataUrl,
          beforeImageUrl: compareCheck?.thumbnailUrl ?? null,
        });
        setActiveCheck(compareCheck ?? null);
        setIsSaved(Boolean(res.savedId));

        track("diagnose_completed", {
          label: plan.cropDetected || null,
          props: {
            crop: plan.cropDetected,
            issue_type: plan.issueType,
            severity: plan.severity,
          },
        });

        void qc.invalidateQueries({ queryKey: ["crop-diagnoses", userId] });
      } catch (err) {
        if (activeScanTokenRef.current !== scanToken) return;
        track("diagnose_failed", { label: "request_error" });
        setErrorMessage(isUnauthorizedError(err) ? L.authRequired[lang] : L.networkError[lang]);
      } finally {
        if (activeScanTokenRef.current === scanToken) {
          setIsScanning(false);
        }
      }
    },
    [diagnoseFn, isAuthenticated, lang, qc, userId],
  );

  const handleOpenRecentCheck = useCallback((check: RecentCheckItem) => {
    if (check.rawPlan) {
      setRawResultPlan({
        plan: check.rawPlan,
        imageUrl: check.thumbnailUrl ?? null,
        beforeImageUrl: null,
      });
      setActiveCheck(check);
      setIsSaved(true);
    }
  }, []);

  const handleDeleteRecentCheck = useCallback(
    async (check: RecentCheckItem) => {
      if (!isAuthenticated) return;
      qc.setQueryData<SavedDiagnosis[]>(["crop-diagnoses", userId], (old) =>
        old ? old.filter((r) => r.id !== check.id) : old,
      );
      try {
        await deleteFn({ data: { id: check.id } });
        void qc.invalidateQueries({ queryKey: ["crop-diagnoses", userId] });
      } catch {
        void qc.invalidateQueries({ queryKey: ["crop-diagnoses", userId] });
      }
    },
    [deleteFn, isAuthenticated, qc, userId],
  );

  return (
    <Screen className="sm:max-w-3xl">
      {/* Solid opaque top canopy from y=0 through header bottom — ZERO icons/text can peek above pill or under status bar */}
      <div className="sticky top-0 z-30 -mx-0.5 bg-[#f4f7f5] px-1 pt-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+8px)] pb-2 shadow-[0_1px_0_rgba(11,18,14,0.06)] dark:bg-[#000000] dark:shadow-[0_1px_0_rgba(255,255,255,0.08)] lg:hidden">
        <header className="mx-auto grid max-w-[460px] grid-cols-[38px_minmax(0,1fr)_38px] items-center gap-2 rounded-full border border-[#059669]/22 bg-white px-2 py-1.5 shadow-[0_4px_14px_rgba(5,150,105,0.08)] dark:border-[#10B981]/24 dark:bg-[#111714] dark:shadow-[0_4px_14px_rgba(0,0,0,0.45)]">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="press grid size-9 shrink-0 place-items-center rounded-full bg-[#EEF2EF] text-[#0B120E] dark:bg-[#18201C] dark:text-[#F4F7F5]"
          >
            <ChevronLeft className="size-5" strokeWidth={2.3} />
          </button>

          <div className="min-w-0 text-center">
            <h1 className="truncate font-display text-[15px] font-bold leading-tight text-[#0B3525] dark:text-white">
              {L.title[lang]}
            </h1>
            <p className="truncate text-[11px] font-medium leading-tight text-slate-500 dark:text-[#B2C2B8]">
              {L.subtitle[lang]}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              vibrateLight(6);
              setTipsOpen(true);
            }}
            aria-label={L.tipsTitle[lang]}
            className="press grid size-9 shrink-0 place-items-center rounded-full bg-[#EEF2EF] text-[#059669] dark:bg-[#18201C] dark:text-[#10B981]"
          >
            <HelpCircle className="size-4.5" strokeWidth={2.1} />
          </button>
        </header>
      </div>

      {/* Clean scrollable content with comfortable 12-16px gap below floating pill */}
      <div
        ref={pageContainerRef}
        data-diagnose-page="true"
        className="mx-auto w-full max-w-[460px] pt-1 lg:pt-4"
      >
        <DiagnoseExactView
          lang={lang}
          rawResultPlan={rawResultPlan?.plan ?? null}
          defaultCropId={defaultCropId}
          regionLabel={regionLabel}
          allCrops={allCropOptions}
          regionalGuides={regionalGuides}
          recentChecks={recentChecks}
          isLoadingHistory={isAuthenticated && history.isLoading}
          isScanning={isScanning}
          scanStatusText={scanStatusText}
          scanningImageUrl={scanningImageUrl}
          errorMessage={errorMessage}
          photoWarning={photoWarning}
          result={result}
          activeCheck={activeCheck}
          onCloseResult={() => setRawResultPlan(null)}
          onAnalyzePhoto={(file, cropId, previewUrl) =>
            void runAnalysis(file, cropId, undefined, previewUrl)
          }
          {...(lastFileRef.current
            ? {
                onChangeCropAndRescan: (cropId: string) => {
                  const file = lastFileRef.current;
                  if (!file) return;
                  void runAnalysis(
                    file,
                    cropId,
                    activeCheck ?? undefined,
                    lastPreviewUrlRef.current ?? undefined,
                  );
                },
              }
            : {})}
          onCompareRetake={(check, file) =>
            void runAnalysis(file, normalizeCropId(check.crop), check)
          }
          onOpenRecentCheck={handleOpenRecentCheck}
          onDeleteRecentCheck={(check) => void handleDeleteRecentCheck(check)}
          onCancelScan={handleCancelScan}
          isSaved={isSaved}
          onSaveToFarm={() => setIsSaved(true)}
          onAskMitraAI={() => {
            setRawResultPlan(null);
            openMitraAI();
          }}
          onOpenMitraLink={() => {
            setRawResultPlan(null);
            void router.navigate({ to: "/link" });
          }}
        />
      </div>

      {/* Compact Photo Tips Popover Modal (Portaled with solid opaque surface) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {tipsOpen && (
              <div
                className="fixed inset-0 z-[80] flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-label={L.tipsTitle[lang]}
              >
                <motion.button
                  type="button"
                  aria-label="Close"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setTipsOpen(false)}
                  className="absolute inset-0 bg-black/55 backdrop-blur-xs"
                />
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 6 }}
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="mm-diagnose-scope relative z-10 w-full max-w-xs rounded-3xl border border-black/10 bg-white p-5 shadow-2xl dark:border-white/15 dark:bg-[#141A17]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[16px] font-bold text-[#0B120E] dark:text-[#F4F7F5]">
                      {L.tipsTitle[lang]}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setTipsOpen(false)}
                      aria-label="Close"
                      className="mm-d-tap grid size-8 place-items-center rounded-full mm-d-well text-[#0B120E] dark:text-[#F4F7F5]"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <ol className="mt-3.5 space-y-2.5 text-[14px] font-medium leading-snug text-[#27332C] dark:text-[#E2EBE6]">
                    {[L.tip1[lang], L.tip2[lang], L.tip3[lang]].map((tip, idx) => (
                      <li key={idx} className="flex items-center gap-2.5">
                        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#059669]/15 text-[12px] font-bold text-[#059669] dark:text-[#34D399]">
                          {idx + 1}
                        </span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ol>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </Screen>
  );
}
