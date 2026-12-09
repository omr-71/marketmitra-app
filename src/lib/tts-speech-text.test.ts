import assert from "node:assert/strict";
import test from "node:test";

import {
  buildProsodyOptions,
  conditionTextForSpeech,
  DEFAULT_EDGE_VOICES,
  escapeSsmlText,
} from "./tts-speech-text.ts";

test("maps default languages to the expected Indian Edge neural voices", () => {
  assert.equal(DEFAULT_EDGE_VOICES.mr, "mr-IN-AarohiNeural");
  assert.equal(DEFAULT_EDGE_VOICES.hi, "hi-IN-SwaraNeural");
  assert.equal(DEFAULT_EDGE_VOICES.en, "en-IN-NeerjaNeural");
});

test("conditions English mandi rates, weather units, markdown, emojis, and URLs cleanly", () => {
  const input = [
    "### Onion Market Update 🧅",
    "- **APMC Lasalgaon**: `₹3,760/quintal` — ~7.5% higher today!",
    "- Weather: 32°C · wind 14 km/h · rain 10 mm",
    "Check [Agmarknet](https://agmarknet.gov.in) or https://example.com/rates",
  ].join("\n");

  const spoken = conditionTextForSpeech(input, "en");
  assert.equal(
    spoken,
    "Onion Market Update. A P M C Lasalgaon: 3760 rupees per quintal, about 7.5 percent higher today! Weather: 32 degrees Celsius, wind 14 kilometers per hour, rain 10 millimeters. Check Agmarknet or.",
  );
});

test("conditions Marathi currency and agricultural units into natural Marathi speech", () => {
  const input = "**आजचा कांदा दर** — ₹3,760/quintal\nतापमान 32°C · पाऊस 12 mm (APMC)";
  const spoken = conditionTextForSpeech(input, "mr");
  assert.equal(
    spoken,
    "आजचा कांदा दर, 3760 रुपये प्रति क्विंटल. तापमान 32 अंश सेल्सिअस, पाऊस 12 मिलिमीटर (एपीएमसी).",
  );
});

test("conditions Hindi currency ranges and dosage units into natural Hindi speech", () => {
  const input = "भाव: ₹2,800–₹3,400/qtl\nछिड़काव: 2 ml/L और 15 km/h हवा";
  const spoken = conditionTextForSpeech(input, "hi");
  assert.equal(
    spoken,
    "भाव: 2800 से 3400 रुपये प्रति क्विंटल. छिड़काव: 2 मिलीलीटर प्रति लीटर और 15 किलोमीटर प्रति घंटा हवा.",
  );
});

test("conditions Marathi Devanagari numerals and currency per quintal cleanly", () => {
  assert.equal(
    conditionTextForSpeech("आजचा भाव ₹३,७६०/क्विंटल आहे.", "mr"),
    "आजचा भाव ३७६० रुपये प्रति क्विंटल आहे.",
  );
});

test("uses gentle warm conversational prosody (-4% rate, +2Hz pitch) by default", () => {
  assert.deepEqual(buildProsodyOptions(), {
    rate: "-4%",
    pitch: "+2Hz",
    volume: "default",
  });
});

test("escapes XML characters for safe SSML synthesis", () => {
  assert.equal(
    escapeSsmlText(`A & B < 5 > 2 "ok" 'yes'`),
    "A &amp; B &lt; 5 &gt; 2 &quot;ok&quot; &apos;yes&apos;",
  );
});
