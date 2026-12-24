import assert from "node:assert/strict";
import test from "node:test";

import { analyzeRgbaPhotoQuality } from "./crop-image.ts";
import {
  DIAGNOSE_CATALOG,
  applyCatalogToPlan,
  reprojectPlanForLang,
  resolveCatalogEntry,
} from "./diagnose-catalog.ts";
import {
  buildCompanionNote,
  calculateTankDose,
  cleanIssueTitle,
  computeImageScanHash,
  extractStoredDiagnosisPlan,
  filterValidBrandExamples,
  fixBioSpelling,
  formatShopSlipText,
  isSoilDrenchIssue,
  isSyntheticChemicalSalt,
  sanitizeFormulation,
  sanitizeStructuredDiagnosisPlan,
  shortVerdictLine,
  shouldShowSprayProducts,
  suggestPackSize,
  type StructuredDiagnosisPlan,
  type StructuredSprayProduct,
} from "./diagnose-plan.ts";
import { analyseCropPhoto, clearServerScanCacheForTests } from "./diagnose.server.ts";

const sampleChem: StructuredSprayProduct = {
  rank: "primary",
  name: "Mancozeb",
  activeIngredient: "Mancozeb",
  formulation: "75% WP",
  brandExamples: ["Dithane M-45", "Indofil M-45"],
  doseValuePerLiter: 2,
  doseUnit: "g",
  doseNote: "Add mild sticker in rain",
  sprayIntervalDays: 7,
  maxSprays: 2,
  phiDays: 7,
  rainfastHours: 4,
  targetNote: "Stops leaf blight from spreading",
};

const sampleOrganic: StructuredSprayProduct = {
  rank: "primary",
  name: "Neem Oil",
  activeIngredient: "Neem Oil (Azadirachtin)",
  formulation: "1500 ppm",
  brandExamples: [],
  doseValuePerLiter: 3,
  doseUnit: "ml",
  doseNote: null,
  sprayIntervalDays: 7,
  maxSprays: 3,
  phiDays: 0,
  rainfastHours: 6,
  targetNote: "Gentle organic leaf protection",
};

function makePlan(overrides: Partial<StructuredDiagnosisPlan> = {}): StructuredDiagnosisPlan {
  return {
    isValidPlantPhoto: true,
    cropDetected: "Onion",
    issueName: "Purple Blotch",
    issueType: "fungal",
    confidencePct: 82,
    severity: "moderate",
    urgency: "treat_soon",
    summarySimple: "Fungal spots spreading on lower leaves.",
    whyThisHappened: "Humid nights + wet leaves",
    nonSprayFix: ["Remove badly damaged leaves"],
    chemicalProducts: [sampleChem],
    organicProducts: [sampleOrganic],
    mixAndSpraySteps: ["Half-fill pump", "Mix medicine well", "Spray leaf underside"],
    safetyTips: ["Wear gloves and mask"],
    ...overrides,
  };
}

function jpegDataUrl() {
  const imageBytes = Buffer.alloc(80);
  imageBytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  imageBytes.set([0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0x64, 0x03], 20);
  imageBytes.set([0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00, 0xff, 0xd9], 30);
  return `data:image/jpeg;base64,${imageBytes.toString("base64")}`;
}

test("tank dose calculator computes exact deterministic math and returns null when dose unknown", () => {
  const standard = calculateTankDose({
    doseValuePerLiter: 2,
    doseUnit: "g",
    tankLiters: 15,
    pumpCount: 4,
  });
  assert.ok(standard);
  assert.equal(standard.perPumpValue, 30);
  assert.equal(standard.totalValue, 120);
  assert.equal(standard.perPumpFormatted, "30 g");
  assert.equal(standard.totalFormatted, "120 g");
  assert.equal(standard.altTotalFormatted, null);

  const decimal = calculateTankDose({
    doseValuePerLiter: 1.5,
    doseUnit: "ml",
    tankLiters: 16,
    pumpCount: 2,
  });
  assert.ok(decimal);
  assert.equal(decimal.perPumpFormatted, "24 ml");
  assert.equal(decimal.totalFormatted, "48 ml");

  const barrel = calculateTankDose({
    doseValuePerLiter: 2,
    doseUnit: "g",
    tankLiters: 200,
    pumpCount: 3,
  });
  assert.ok(barrel);
  assert.equal(barrel.totalValue, 1200);
  assert.equal(barrel.altTotalFormatted, "1.2 kg");

  assert.equal(
    calculateTankDose({
      doseValuePerLiter: null,
      doseUnit: "g",
      tankLiters: 15,
      pumpCount: 4,
    }),
    null,
  );
});

test("safety guards strip sprays for invalid, low-confidence, healthy, viral, and unclear plans", () => {
  const guardedCases: Partial<StructuredDiagnosisPlan>[] = [
    { isValidPlantPhoto: false, confidencePct: 80, issueType: "fungal" },
    { isValidPlantPhoto: true, confidencePct: 59, issueType: "fungal" },
    { isValidPlantPhoto: true, confidencePct: 90, issueType: "healthy" },
    { isValidPlantPhoto: true, confidencePct: 88, issueType: "viral" },
    { isValidPlantPhoto: true, confidencePct: 75, issueType: "unclear" },
  ];

  for (const overrides of guardedCases) {
    const sanitized = sanitizeStructuredDiagnosisPlan(makePlan(overrides));
    assert.equal(shouldShowSprayProducts(sanitized), false);
    assert.equal(sanitized.chemicalProducts.length, 0);
    assert.equal(sanitized.organicProducts.length, 0);
  }
});

test("sanitizes valid plan to max 2 products ordered primary then backup", () => {
  const plan = sanitizeStructuredDiagnosisPlan(
    makePlan({
      chemicalProducts: [
        { ...sampleChem, rank: "backup", name: "BackupChem" },
        { ...sampleChem, rank: "primary", name: "PrimaryChem" },
        { ...sampleChem, rank: "backup", name: "ExtraChem" },
      ],
    }),
  );

  assert.equal(plan.chemicalProducts.length, 2);
  assert.equal(plan.chemicalProducts[0]?.name, "PrimaryChem");
  assert.equal(plan.chemicalProducts[0]?.rank, "primary");
  assert.equal(plan.chemicalProducts[1]?.name, "BackupChem");
  assert.equal(plan.chemicalProducts[1]?.rank, "backup");
});

test("photo quality guard catches dark and flat/blurry frames before calling API", () => {
  const w = 32;
  const h = 32;
  const darkBlank = new Uint8ClampedArray(w * h * 4).fill(10);
  const darkReport = analyzeRgbaPhotoQuality(darkBlank, w, h, 800, 600);
  assert.equal(darkReport.ok, false);
  assert.ok(darkReport.issues.includes("dark"));
  assert.ok(darkReport.issues.includes("blurry"));

  // Sharp high-contrast checkerboard texture should pass
  const sharp = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const val = (x + y) % 2 === 0 ? 200 : 70;
      const p = (y * w + x) * 4;
      sharp[p] = val;
      sharp[p + 1] = val;
      sharp[p + 2] = val;
      sharp[p + 3] = 255;
    }
  }
  const sharpReport = analyzeRgbaPhotoQuality(sharp, w, h, 1024, 768);
  assert.equal(sharpReport.ok, true);
  assert.equal(sharpReport.issues.length, 0);
});

test("Krishi Kendra shop slip formats salt, formulation, and exact total cleanly", () => {
  const dose = calculateTankDose({
    doseValuePerLiter: 2,
    doseUnit: "g",
    tankLiters: 15,
    pumpCount: 4,
  });

  const en = formatShopSlipText({
    lang: "en",
    crop: "Onion",
    issueName: "Purple Blotch",
    category: "chemical",
    product: sampleChem,
    tankLiters: 15,
    pumpCount: 4,
    dose,
  });
  assert.match(en, /Mancozeb 75% WP/);
  assert.match(en, /120 g/);
  assert.match(en, /same salt/i);

  const mr = formatShopSlipText({
    lang: "mr",
    crop: "कांदा",
    issueName: "करपा",
    category: "chemical",
    product: sampleChem,
    tankLiters: 15,
    pumpCount: 4,
    dose,
  });
  assert.match(mr, /Mancozeb 75% WP/);
  assert.match(mr, /120 g/);
  assert.match(mr, /मूळ घटक/);

  const hi = formatShopSlipText({
    lang: "hi",
    crop: "प्याज़",
    issueName: "बैंगनी धब्बा",
    category: "chemical",
    product: sampleChem,
    tankLiters: 15,
    pumpCount: 4,
    dose,
  });
  assert.match(hi, /Mancozeb 75% WP/);
  assert.match(hi, /120 g/);
  assert.match(hi, /असली तत्व/);
});

test("extractStoredDiagnosisPlan validates v2 envelope and ignores legacy arrays", () => {
  assert.equal(extractStoredDiagnosisPlan([]), null);
  assert.equal(extractStoredDiagnosisPlan({ bad: true }), null);
  const extracted = extractStoredDiagnosisPlan({ version: 2, plan: makePlan() });
  assert.ok(extracted);
  assert.equal(extracted.cropDetected, "Onion");
  assert.equal(extracted.chemicalProducts[0]?.activeIngredient, "Mancozeb");
});

test("analyseCropPhoto parses v2 structured spray products and guards viral cases", async () => {
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env["GROQ_API_KEY"];
  process.env["GROQ_API_KEY"] = "test-key";

  try {
    clearServerScanCacheForTests();
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify(makePlan()),
              },
            },
          ],
        }),
        { status: 200 },
      )) as typeof fetch;

    const fungal = await analyseCropPhoto({
      image: jpegDataUrl(),
      lang: "en",
      cropHint: "Onion",
      clues: ["yellow_spots"],
    });
    assert.equal(fungal.ok, true);
    if (!fungal.ok || !fungal.usable) return;
    assert.ok(fungal.plan);
    // Stage 2 deterministic catalog prescribes verified Onion Purple Blotch options
    assert.equal(fungal.plan.canonicalIssueId, "onion_purple_blotch");
    assert.equal(fungal.plan.chemicalProducts.length, 2);
    assert.equal(fungal.plan.organicProducts.length, 2);
    assert.equal(fungal.plan.chemicalProducts[0]?.name, "Amistar Top");
    assert.equal(fungal.plan.chemicalProducts[0]?.doseValuePerLiter, 1);

    clearServerScanCacheForTests();
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify(
                  makePlan({
                    issueName: "Leaf Curl Virus",
                    issueType: "viral",
                    confidencePct: 86,
                  }),
                ),
              },
            },
          ],
        }),
        { status: 200 },
      )) as typeof fetch;

    const viral = await analyseCropPhoto({ image: jpegDataUrl(), lang: "en" });
    assert.equal(viral.ok, true);
    if (!viral.ok || !viral.usable) return;
    assert.ok(viral.plan);
    assert.equal(viral.plan.chemicalProducts.length, 0);
    assert.equal(viral.plan.organicProducts.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env["GROQ_API_KEY"];
    else process.env["GROQ_API_KEY"] = originalApiKey;
  }
});

test("strips synthetic chemical salts from organicProducts while keeping true bio inputs", () => {
  const misclassifiedCopper: StructuredSprayProduct = {
    rank: "primary",
    name: "Copper Oxychloride",
    activeIngredient: "Copper Oxychloride",
    formulation: "50% WP",
    brandExamples: ["Blitox-50", "Copper Oxy"],
    doseValuePerLiter: 2.5,
    doseUnit: "g",
    doseNote: null,
    sprayIntervalDays: 10,
    maxSprays: 3,
    phiDays: 7,
    rainfastHours: 4,
    targetNote: "Should never appear in Organic",
  };
  const misclassifiedMancozeb: StructuredSprayProduct = {
    ...sampleChem,
    rank: "backup",
    name: "Mancozeb",
    activeIngredient: "Mancozeb",
  };
  const validBio: StructuredSprayProduct = {
    rank: "backup",
    name: "Trichoderma viride",
    activeIngredient: "Trichoderma viride",
    formulation: "1% WP",
    brandExamples: ["Tricoguard"],
    doseValuePerLiter: 5,
    doseUnit: "g",
    doseNote: null,
    sprayIntervalDays: 10,
    maxSprays: 3,
    phiDays: 0,
    rainfastHours: 6,
    targetNote: "Bio-fungicide leaf protection",
  };

  assert.equal(isSyntheticChemicalSalt(misclassifiedCopper), true);
  assert.equal(isSyntheticChemicalSalt(misclassifiedMancozeb), true);
  assert.equal(isSyntheticChemicalSalt(validBio), false);
  assert.equal(isSyntheticChemicalSalt(sampleOrganic), false);

  const sanitized = sanitizeStructuredDiagnosisPlan(
    makePlan({
      organicProducts: [misclassifiedCopper, validBio],
      chemicalProducts: [misclassifiedCopper, misclassifiedMancozeb],
    }),
  );

  assert.equal(sanitized.organicProducts.length, 1);
  assert.equal(sanitized.organicProducts[0]?.name, "Trichoderma viride");
  assert.equal(sanitized.organicProducts[0]?.rank, "primary");
  // Copper Oxychloride remains strictly under chemicalProducts
  assert.equal(sanitized.chemicalProducts[0]?.name, "Copper Oxychloride");
  assert.deepEqual(sanitized.chemicalProducts[0]?.brandExamples, ["Blitox-50"]);
});

test("filterValidBrandExamples removes fake, truncated, and salt-duplicate brand strings", () => {
  assert.deepEqual(
    filterValidBrandExamples(
      ["Copper Oxy", "Copper Oxychloride", "Blitox-50"],
      "Copper Oxychloride",
      "50% WP",
    ),
    ["Blitox-50"],
  );
  assert.deepEqual(
    filterValidBrandExamples(
      ["Mancozeb 75 WP", "Indofil M-45", "Dithane M-45", "Extra Brand"],
      "Mancozeb",
      "75% WP",
    ),
    ["Indofil M-45", "Dithane M-45"],
  );
  assert.deepEqual(
    filterValidBrandExamples(["Azoxystrobin 23 SC", "Amistar Top"], "Azoxystrobin", "23% SC"),
    ["Amistar Top"],
  );
});

test("suggestPackSize rounds UP to Indian Krishi Kendra pack and bottle sizes", () => {
  assert.equal(suggestPackSize(75, "g")?.label, "100 g pack");
  assert.equal(suggestPackSize(150, "g")?.label, "250 g pack");
  assert.equal(suggestPackSize(500, "g")?.label, "500 g pack");
  assert.equal(suggestPackSize(1000, "g")?.label, "1 kg pack");
  assert.equal(suggestPackSize(60, "ml")?.label, "100 ml bottle");
  assert.equal(suggestPackSize(1000, "ml")?.label, "1 L bottle");
  assert.equal(suggestPackSize(1200, "g")?.label, "1.5 kg pack");
  assert.equal(suggestPackSize(null, "g"), null);
});

test("buildCompanionNote adds sticker/spreader and thrips check for Onion Purple Blotch", () => {
  const onionBlotch = buildCompanionNote("Onion", "Purple Blotch");
  assert.ok(onionBlotch);
  assert.match(onionBlotch, /sticker|spreader/i);
  assert.match(onionBlotch, /thrips/i);

  const grapes = buildCompanionNote("Grapes", "Powdery Mildew");
  assert.ok(grapes);
  assert.match(grapes, /sticker|spreader/i);

  assert.equal(buildCompanionNote("Wheat", "Yellow Rust"), null);
  assert.equal(buildCompanionNote("Wheat", "Yellow Rust", "Custom shop tip"), "Custom shop tip");
});

test("sanitizeFormulation blocks impossible percentage sums and unrealistic bio suspensions", () => {
  assert.equal(sanitizeFormulation("80/40 WP"), null);
  assert.equal(sanitizeFormulation("60% + 50% WP"), null);
  assert.equal(
    sanitizeFormulation("Metalaxyl 8% + Mancozeb 64% WP"),
    "Metalaxyl 8% + Mancozeb 64% WP",
  );
  assert.equal(sanitizeFormulation("18.2% + 11.4% SC"), "18.2% + 11.4% SC");
  assert.equal(
    sanitizeFormulation("25 g/L suspension", {
      isOrganic: true,
      activeIngredient: "Trichoderma viride",
    }),
    "1.0% WP",
  );
  assert.equal(
    sanitizeFormulation("100 g/L suspension", {
      isOrganic: true,
      activeIngredient: "Pseudomonas fluorescens",
    }),
    "1.0% WP",
  );
  assert.equal(fixBioSpelling("Tricoderma viride"), "Trichoderma viride");
});

test("soil-drench issues omit foliar sticker and foliar steps strip duplicate sticker lines", () => {
  assert.equal(isSoilDrenchIssue("Onion Bulb Rot"), true);
  assert.equal(isSoilDrenchIssue("Purple Blotch"), false);

  const bulbRotCompanion = buildCompanionNote(
    "Onion",
    "Onion Bulb Rot",
    "Add sticker 0.5 ml/L for leaf spray",
  );
  assert.ok(bulbRotCompanion);
  assert.match(bulbRotCompanion, /root zone|soil drench/i);
  assert.doesNotMatch(bulbRotCompanion, /0\.5 ml\/L/i);

  const foliarPlan = sanitizeStructuredDiagnosisPlan(
    makePlan({
      cropDetected: "Onion",
      issueName: "Purple Blotch",
      mixAndSpraySteps: [
        "Half-fill sprayer pump",
        "Add sticker 0.5 ml/L and mix well",
        "Spray evenly in calm morning air",
      ],
      chemicalProducts: [
        {
          ...sampleChem,
          sprayIntervalDays: 30,
          formulation: "80/40 WP",
        },
      ],
    }),
  );
  assert.equal(
    foliarPlan.mixAndSpraySteps.some((s) => /sticker/i.test(s)),
    false,
  );
  assert.equal(foliarPlan.chemicalProducts[0]?.formulation, null);
  assert.equal(foliarPlan.chemicalProducts[0]?.sprayIntervalDays, null);
});

test("bio brand sanitizer rejects misspelled or salt-prefix strings like Tricoderma", () => {
  assert.deepEqual(
    filterValidBrandExamples(["Tricoderma", "Trichoderma", "Tricoguard"], "Trichoderma viride"),
    ["Tricoguard"],
  );
});

test("cleanIssueTitle strips duplicate leading crop names cleanly", () => {
  assert.equal(cleanIssueTitle("Onion Purple Blotch", "Onion"), "Purple Blotch");
  assert.equal(cleanIssueTitle("Onion Onion Purple Blotch", "Onion"), "Purple Blotch");
  assert.equal(cleanIssueTitle("onion · Bulb Rot", "Onion"), "Bulb Rot");
  assert.equal(cleanIssueTitle("Early Blight", "Tomato"), "Early Blight");
  assert.equal(cleanIssueTitle("Onion", "Onion"), "Onion");
});

test("shortVerdictLine returns concise sentence without ellipsis truncation", () => {
  assert.equal(
    shortVerdictLine("Fungal leaf spots. Spreads fast in humid mornings and dew."),
    "Fungal leaf spots.",
  );
  const clipped = shortVerdictLine(
    "This fungal infection creates purple-brown spots on onion blades and spreads rapidly during humid weather.",
    10,
  );
  assert.equal(clipped.includes("..."), false);
  assert.equal(clipped.includes("…"), false);
  assert.ok(clipped.split(/\s+/).length <= 10);
});

test("foliar fungal intervals above 14 days are cleared by sanitizer", () => {
  const plan = sanitizeStructuredDiagnosisPlan(
    makePlan({
      chemicalProducts: [{ ...sampleChem, sprayIntervalDays: 30 }],
    }),
  );
  assert.equal(plan.chemicalProducts[0]?.sprayIntervalDays, null);

  const okPlan = sanitizeStructuredDiagnosisPlan(
    makePlan({
      chemicalProducts: [{ ...sampleChem, sprayIntervalDays: 10 }],
    }),
  );
  assert.equal(okPlan.chemicalProducts[0]?.sprayIntervalDays, 10);
});

test("shortVerdictLine never leaves dangling prepositions like from/with/to", () => {
  const broken = shortVerdictLine(
    "Brown leaf lesions slowly drying out from the tip downward under humid weather.",
    6,
  );
  assert.doesNotMatch(broken, /\b(?:from|with|to|in|of|for|and|on|at|by)\.$/i);
});

test("diagnose-catalog passes strict agronomy, brand, formulation, and soil-drench audit", () => {
  const brandToSalt = new Map<string, string>();

  for (const entry of Object.values(DIAGNOSE_CATALOG)) {
    const isDrench = entry.applicationType === "soil_drench";
    const isOnion = entry.cropId === "onion";

    // Check organic purity
    for (const org of entry.organicProducts) {
      assert.equal(
        isSyntheticChemicalSalt(org),
        false,
        `Organic product ${org.name} in ${entry.id} contains synthetic chemical salt`,
      );
    }

    // Check all products for impossible formulations, fake brands, and brand↔salt consistency
    for (const prod of [...entry.chemicalProducts, ...entry.organicProducts]) {
      const saltKey = `${prod.activeIngredient} ${prod.formulation ?? ""}`.trim();
      assert.equal(
        sanitizeFormulation(prod.formulation, {
          isOrganic: entry.organicProducts.includes(prod),
          activeIngredient: prod.activeIngredient,
        }),
        prod.formulation,
        `Bad formulation in ${entry.id}: ${prod.formulation}`,
      );
      const validBrands = filterValidBrandExamples(
        prod.brandExamples,
        prod.activeIngredient,
        prod.formulation,
      );
      assert.deepEqual(
        validBrands,
        prod.brandExamples,
        `Salt-as-brand or duplicate brand in ${entry.id}: ${JSON.stringify(prod.brandExamples)}`,
      );
      for (const brand of prod.brandExamples) {
        const lower = brand.toLowerCase();
        assert.notEqual(lower, "bayleton", `Bayleton must not appear in ${entry.id}`);
        const prev = brandToSalt.get(lower);
        if (prev) {
          assert.equal(
            prev,
            saltKey,
            `Conflicting mapping for brand ${brand}: ${prev} vs ${saltKey}`,
          );
        } else {
          brandToSalt.set(lower, saltKey);
        }
      }
      if (isDrench) {
        assert.equal(
          prod.rainfastHours,
          null,
          `Soil drench product ${prod.name} in ${entry.id} must not have rainfastHours`,
        );
      }
    }

    // Soil drench rules: zero foliar sticker in companionNote or steps
    if (isDrench) {
      assert.equal(
        entry.companionNote,
        null,
        `Soil drench ${entry.id} must not have foliar sticker companionNote`,
      );
      for (const step of entry.mixAndSpraySteps.en) {
        assert.doesNotMatch(step, /sticker|spreader/i);
      }
    }

    // Onion tubular leaf rule: never say "top and bottom of leaves"
    if (isOnion) {
      for (const step of entry.mixAndSpraySteps.en) {
        assert.doesNotMatch(step, /top and bottom/i);
      }
    }
  }
});

test("cleanIssueTitle strips Devanagari duplicate crop names", () => {
  assert.equal(cleanIssueTitle("कांदा कांदा जांभळा करपा", "कांदा"), "जांभळा करपा");
});

test("every catalog entry has non-empty en/hi/mr copy", () => {
  for (const entry of Object.values(DIAGNOSE_CATALOG)) {
    for (const l of ["en", "hi", "mr"] as const) {
      assert.ok(entry.issueName[l].trim(), `${entry.id} issueName ${l}`);
      assert.ok(entry.summaryDefault[l].trim(), `${entry.id} summary ${l}`);
      assert.ok(entry.whyThisHappened[l].trim(), `${entry.id} why ${l}`);
      assert.ok(entry.cropLabel[l].trim(), `${entry.id} cropLabel ${l}`);
      assert.ok(entry.safetyNote[l].trim(), `${entry.id} safety ${l}`);
      assert.ok(entry.nonSprayFix[l].length > 0, `${entry.id} nonSprayFix ${l}`);
    }
  }
});

test("reprojectPlanForLang localizes prose but keeps brand and salt in English", () => {
  const entry = resolveCatalogEntry("onion_purple_blotch", "Onion", "Purple Blotch", "fungal");
  assert.ok(entry);
  const plan = applyCatalogToPlan({
    entry,
    lang: "en",
    cropDetected: "Onion",
    confidencePct: 85,
    severity: "moderate",
    plantPartVisible: "leaf_blade",
    visualEvidence: [],
  });
  for (const l of ["mr", "hi"] as const) {
    const out = reprojectPlanForLang(plan, l);
    assert.notEqual(out.issueName, plan.issueName);
    assert.equal(out.chemicalProducts[0]?.name, "Amistar Top");
    assert.match(out.chemicalProducts[0]?.activeIngredient ?? "", /Azoxystrobin/);
  }
});

test("anti-hallucination rule downgrades bulb rot confidence on leaf-only photos", () => {
  const entry = resolveCatalogEntry("onion_bulb_rot", "Onion", "Bulb Rot", "fungal");
  assert.ok(entry);
  const plan = applyCatalogToPlan({
    entry,
    lang: "en",
    cropDetected: "Onion",
    confidencePct: 88,
    severity: "moderate",
    plantPartVisible: "leaf_blade",
    visualEvidence: ["Green tubular blades with brown tips"],
  });
  assert.ok(plan.confidencePct <= 68);
  assert.ok(plan.visualEvidence?.some((e) => /neck|base|root/i.test(e)));
  assert.equal(plan.applicationType, "soil_drench");
  assert.equal(plan.companionNote, null);
  assert.equal(plan.chemicalProducts[0]?.rainfastHours, null);
});

test("same image hash + crop returns identical cached diagnosis with zero extra LLM call", async () => {
  const originalFetch = globalThis.fetch;
  const originalApiKey = process.env["GROQ_API_KEY"];
  process.env["GROQ_API_KEY"] = "test-key";
  clearServerScanCacheForTests();
  let calls = 0;

  try {
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  isValidPlantPhoto: true,
                  plantPartVisible: "leaf_blade",
                  visualEvidence: ["Purple elliptical spots on onion blades"],
                  canonicalIssueId: "onion_purple_blotch",
                  cropDetected: "Onion",
                  issueName: "Purple Blotch",
                  issueType: "fungal",
                  confidencePct: 82,
                  severity: "moderate",
                  urgency: "treat_soon",
                  shortVerdict: "Fungal leaf spots spreading in humid dew.",
                }),
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const img = jpegDataUrl();
    const h1 = await computeImageScanHash(img, "onion", "en");
    const h2 = await computeImageScanHash(img, "onion", "en");
    const h3 = await computeImageScanHash(img, "tomato", "en");
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    const hMr = await computeImageScanHash(img, "onion", "mr");
    assert.equal(h1, hMr);

    const first = await analyseCropPhoto({ image: img, lang: "en", cropHint: "onion" });
    const second = await analyseCropPhoto({ image: img, lang: "en", cropHint: "onion" });
    assert.equal(calls, 1);
    assert.equal(first.ok && first.usable, true);
    assert.equal(second.ok && second.usable, true);
    if (!first.ok || !first.usable || !second.ok || !second.usable) return;
    assert.equal(first.plan?.canonicalIssueId, "onion_purple_blotch");
    assert.equal(second.plan?.canonicalIssueId, "onion_purple_blotch");
    assert.equal(first.plan?.chemicalProducts[0]?.name, "Amistar Top");
    assert.equal(
      first.plan?.chemicalProducts[0]?.activeIngredient,
      "Azoxystrobin 18.2% + Difenoconazole 11.4%",
    );
  } finally {
    globalThis.fetch = originalFetch;
    clearServerScanCacheForTests();
    if (originalApiKey === undefined) delete process.env["GROQ_API_KEY"];
    else process.env["GROQ_API_KEY"] = originalApiKey;
  }
});
