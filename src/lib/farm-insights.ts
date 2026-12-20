import type { Lang } from "./crops";
import type { WeatherDay, WeatherResult } from "./weather.functions";
import { formatIstTime, formatIstWeekday, istDate } from "./format";

type Ok = Extract<WeatherResult, { ok: true }>;

export function conditionLabel(code: number | null, lang: Lang = "en") {
  if (code === null) {
    return lang === "mr"
      ? "माहिती उपलब्ध नाही"
      : lang === "hi"
        ? "जानकारी उपलब्ध नहीं"
        : "Condition unavailable";
  }
  if (code === 0) return lang === "mr" ? "स्वच्छ आकाश" : lang === "hi" ? "साफ़ मौसम" : "Clear sky";
  if (code === 1) return lang === "mr" ? "स्वच्छ आकाश" : lang === "hi" ? "साफ़ मौसम" : "Mainly clear";
  if (code === 2) return lang === "mr" ? "अंशतः ढगाळ" : lang === "hi" ? "आंशिक बादल" : "Partly cloudy";
  if (code === 3) return lang === "mr" ? "ढगाळ हवामान" : lang === "hi" ? "घने बादल" : "Overcast";
  if (code <= 48) return lang === "mr" ? "धुके" : lang === "hi" ? "कोहरा" : "Fog";
  if (code <= 57) return lang === "mr" ? "रिमझिम पाऊस" : lang === "hi" ? "बूंदाबांदी" : "Drizzle";
  if (code <= 67) return lang === "mr" ? "पाऊस" : lang === "hi" ? "बारिश" : "Rain";
  if (code <= 77) return lang === "mr" ? "बर्फवृष्टी" : lang === "hi" ? "बर्फ़बारी" : "Snow";
  if (code <= 82) return lang === "mr" ? "पावसाच्या सरी" : lang === "hi" ? "तेज़ बौछारें" : "Rain showers";
  if (code <= 86) return lang === "mr" ? "बर्फाच्या सरी" : lang === "hi" ? "बर्फ़ की बौछारें" : "Snow showers";
  return lang === "mr" ? "वादळी पाऊस" : lang === "hi" ? "आँधी-तूफ़ान" : "Thunderstorm";
}

/** Compact weather label for tight mobile tiles so words never clip mid-syllable. */
export function shortConditionLabel(code: number | null, lang: Lang = "en") {
  if (code === null) return lang === "mr" ? "हवामान" : lang === "hi" ? "मौसम" : "Weather";
  if (code <= 1) return lang === "mr" ? "स्वच्छ आकाश" : lang === "hi" ? "साफ़ मौसम" : "Clear";
  if (code === 2) return lang === "mr" ? "थोडे ढगाळ" : lang === "hi" ? "आंशिक बादल" : "Partly cloudy";
  if (code === 3) return lang === "mr" ? "ढगाळ" : lang === "hi" ? "बादल" : "Cloudy";
  if (code <= 48) return lang === "mr" ? "धुके" : lang === "hi" ? "कोहरा" : "Fog";
  if (code <= 57) return lang === "mr" ? "रिमझिम" : lang === "hi" ? "बूंदाबांदी" : "Drizzle";
  if (code <= 67) return lang === "mr" ? "पाऊस" : lang === "hi" ? "बारिश" : "Rain";
  if (code <= 77) return lang === "mr" ? "बर्फवृष्टी" : lang === "hi" ? "बर्फ़बारी" : "Snow";
  if (code <= 82) return lang === "mr" ? "सरी" : lang === "hi" ? "बौछारें" : "Showers";
  if (code <= 86) return lang === "mr" ? "बर्फ सरी" : lang === "hi" ? "बर्फ़बारी" : "Snow";
  return lang === "mr" ? "वादळ" : lang === "hi" ? "तूफ़ान" : "Storm";
}

export function uvLabel(uv: number | null, lang: Lang = "en") {
  if (uv === null) return lang === "mr" ? "उपलब्ध नाही" : lang === "hi" ? "उपलब्ध नहीं" : "Unavailable";
  if (uv < 3) return lang === "mr" ? "कमी" : lang === "hi" ? "कम" : "Low";
  if (uv < 6) return lang === "mr" ? "मध्यम" : lang === "hi" ? "मध्यम" : "Moderate";
  if (uv < 8) return lang === "mr" ? "जास्त" : lang === "hi" ? "तेज़" : "High";
  if (uv < 11) return lang === "mr" ? "खूप जास्त" : lang === "hi" ? "बहुत तेज़" : "Very high";
  return lang === "mr" ? "अति तीव्र" : lang === "hi" ? "बेहद तेज़" : "Extreme";
}

/** Which part of today suits field work, derived from real sunrise/sunset and conditions. */
export function bestFarmingWindow(data: Ok, lang: Lang = "en") {
  if (!data.sunrise || !data.sunset) return null;
  const sunrise = istDate(data.sunrise);
  const sunset = istDate(data.sunset);
  const fmt = (d: Date, addHours: number) =>
    formatIstTime(new Date(d.getTime() + addHours * 3600_000), lang);

  const today = data.days[0];
  const hot = (today?.max ?? 0) >= 36;
  const wet = (today?.rainChance ?? 0) >= 60;

  if (wet) {
    return {
      window: `${fmt(sunrise, 0)} – ${fmt(sunrise, 3)}`,
      reason:
        lang === "mr"
          ? "दुपारनंतर पावसाची शक्यता आहे, त्यामुळे शेतातील कामे सकाळीच आटपून घ्या."
          : lang === "hi"
            ? "बाद में बारिश के आसार हैं, इसलिए खेत का काम सुबह ही निपटा लें।"
            : "Rain is likely later today, so finish field work in the early morning window.",
    };
  }
  if (hot || (data.current.uvIndex ?? 0) >= 8) {
    return {
      window: `${fmt(sunrise, 0)} – ${fmt(sunrise, 3.5)} · ${fmt(sunset, -2.5)} – ${fmt(sunset, 0)}`,
      reason:
        lang === "mr"
          ? "दुपारी कडक ऊन राहील — सकाळी लवकर किंवा संध्याकाळी शेतात काम करा."
          : lang === "hi"
            ? "दोपहर में तेज़ धूप और गर्मी रहेगी — सुबह जल्दी या शाम को काम करें।"
            : "Strong midday heat and UV — work early morning and late afternoon.",
    };
  }
  return {
    window: `${fmt(sunrise, 0.5)} – ${fmt(sunrise, 5)}`,
    reason:
      lang === "mr"
        ? "हवामान छान आहे आणि पावसाचा धोका कमी आहे — शेतीच्या कामांसाठी चांगली वेळ आहे."
        : lang === "hi"
          ? "मौसम आरामदायक है और बारिश का खतरा कम है — खेत के काम के लिए बढ़िया समय है।"
          : "Mild conditions with low rain risk — a long, comfortable working window.",
  };
}

/** One-line insight about today's weather, always from live values. */
export function todayInsight(data: Ok, lang: Lang = "en") {
  const today = data.days[0];
  if (!today) return conditionLabel(data.current.code, lang);
  if (today.rainChance !== null && today.rainMm !== null && today.rainChance >= 60) {
    if (lang === "mr") {
      return `${today.rainChance}% पावसाची शक्यता (अंदाजे ${today.rainMm} mm) — कापलेला माल झाकून ठेवा आणि फवारणी पुढे ढकला.`;
    }
    if (lang === "hi") {
      return `${today.rainChance}% बारिश के आसार (करीब ${today.rainMm} mm) — कटी फसल ढककर रखें और छिड़काव टाल दें।`;
    }
    return `${today.rainChance}% chance of rain with up to ${today.rainMm} mm — keep harvested stock covered and delay spraying.`;
  }
  if (today.max !== null && today.max >= 38) {
    if (lang === "mr") {
      return `तापमान ${today.max}°C पर्यंत जाईल — पाण्याची बचत होण्यासाठी सकाळी लवकर पाणी द्या.`;
    }
    if (lang === "hi") {
      return `तापमान ${today.max}°C तक जाएगा — पानी बचाने के लिए सुबह धूप निकलने से पहले सिंचाई करें।`;
    }
    return `Peaking at ${today.max}°C — irrigate before sunrise to cut evaporation loss.`;
  }
  if (data.current.humidity !== null && data.current.humidity >= 80) {
    if (lang === "mr") {
      return `आर्द्रता ${data.current.humidity}% आहे — माल सुकायला वेळ लागेल व बुरशीची शक्यता वाढते, साठवणीत हवा खेळती ठेवा.`;
    }
    if (lang === "hi") {
      return `नमी ${data.current.humidity}% है — फसल सूखने में समय लगेगा और फफूंद का खतरा रहता है, गोदाम में हवा आने दें।`;
    }
    return `Humidity at ${data.current.humidity}% slows drying and raises fungal risk — improve airflow in storage.`;
  }
  if (data.current.wind !== null && data.current.wind >= 25) {
    if (lang === "mr") {
      return `वारा ${data.current.wind} km/h वेगाने वाहत आहे — औषध उडू नये म्हणून फवारणी थांबवा.`;
    }
    if (lang === "hi") {
      return `हवा ${data.current.wind} km/h चल रही है — दवा उड़ने से बचाने के लिए अभी छिड़काव रोक दें।`;
    }
    return `Winds around ${data.current.wind} km/h — postpone spraying to avoid drift.`;
  }
  const cond = conditionLabel(data.current.code, lang);
  if (today.rainChance === null) {
    if (lang === "mr") return `सध्या ${cond}, तापमान ${data.current.temperature}°C.`;
    if (lang === "hi") return `अभी ${cond}, तापमान ${data.current.temperature}°C है।`;
    return `${cond} at ${data.current.temperature}°C for your location.`;
  }
  if (lang === "mr") {
    return `${cond}, ${data.current.temperature}°C आणि ${today.rainChance}% पावसाची शक्यता — कापणी व वाहतुकीसाठी चांगले हवामान आहे.`;
  }
  if (lang === "hi") {
    return `${cond}, ${data.current.temperature}°C और ${today.rainChance}% बारिश के आसार — कटाई और मंडी ले जाने के लिए मौसम सही है।`;
  }
  return `${cond} at ${data.current.temperature}°C with ${today.rainChance}% rain chance — good conditions for harvesting and transport.`;
}

export function farmingTips(data: Ok, lang: Lang = "en") {
  const tips: string[] = [];
  const today = data.days[0];
  const sustainedWind = data.current.wind;
  const windGust = data.current.windGust;

  if (today?.rainMm !== null && today?.rainMm !== undefined && today.rainMm >= 10) {
    tips.push(
      lang === "mr"
        ? `आज सुमारे ${today.rainMm} mm पाऊस होऊ शकतो — पाणी देणे थांबवा आणि शेतातून पाणी निचरा होऊ द्या.`
        : lang === "hi"
          ? `आज करीब ${today.rainMm} mm बारिश हो सकती है — सिंचाई रोक दें और खेत से पानी निकलने दें।`
          : `About ${today.rainMm} mm rain expected today — hold back irrigation and let the field drain before working it.`,
    );
  } else if (today?.rainChance !== null && today?.rainChance !== undefined && today.rainChance >= 50) {
    tips.push(
      lang === "mr"
        ? `${today.rainChance}% पावसाची शक्यता आहे — वाळत घातलेला व पोत्यांतील माल झाकून ठेवा.`
        : lang === "hi"
          ? `${today.rainChance}% बारिश के आसार हैं — सूखती हुई फसल और बोरियाँ ढककर रखें।`
          : `${today.rainChance}% rain chance — cover drying yards and bagged produce, and finish field work early.`,
    );
  }

  if (sustainedWind !== null && sustainedWind >= 20) {
    const gustSuffixMr =
      windGust !== null && windGust > sustainedWind + 4
        ? ` (वाऱ्याचा झोत ${windGust} km/h पर्यंत)`
        : "";
    const gustSuffixHi =
      windGust !== null && windGust > sustainedWind + 4
        ? ` (तेज़ हवा का झोंका ${windGust} km/h तक)`
        : "";
    const gustSuffixEn =
      windGust !== null && windGust > sustainedWind + 4
        ? ` (with wind gusts up to ${windGust} km/h)`
        : "";
    tips.push(
      lang === "mr"
        ? `वारा ${sustainedWind} km/h वेगाने वाहत आहे${gustSuffixMr} — औषध दुसरीकडे उडू शकते, त्यामुळे फवारणी पुढे ढकला.`
        : lang === "hi"
          ? `हवा ${sustainedWind} km/h चल रही है${gustSuffixHi} — दवा उड़ सकती है, इसलिए छिड़काव अभी टाल दें।`
          : `Sustained wind at ${sustainedWind} km/h${gustSuffixEn} can carry spray off target — postpone spraying and follow the product label for wind limits.`,
    );
  } else if (windGust !== null && windGust >= 22) {
    const baseMr =
      sustainedWind !== null ? ` (सध्याचा वारा ${sustainedWind} km/h)` : "";
    const baseHi =
      sustainedWind !== null ? ` (सामान्य हवा ${sustainedWind} km/h)` : "";
    const baseEn =
      sustainedWind !== null ? ` (steady wind ${sustainedWind} km/h)` : "";
    tips.push(
      lang === "mr"
        ? `वाऱ्याचा झोत ${windGust} km/h पर्यंत आहे${baseMr} — झोतामुळे औषध उडू शकते, त्यामुळे फवारणी शांत वेळेत करा.`
        : lang === "hi"
          ? `तेज़ हवा का झोंका ${windGust} km/h तक है${baseHi} — झोंकों से दवा उड़ सकती है, इसलिए शांत समय में छिड़काव करें।`
          : `Wind gusts up to ${windGust} km/h${baseEn} can cause spray drift — wait for calmer conditions before spraying.`,
    );
  }
  if (data.current.humidity !== null && data.current.humidity >= 80) {
    tips.push(
      lang === "mr"
        ? `आर्द्रता ${data.current.humidity}% असल्याने बुरशीजन्य रोगाची शक्यता वाढते — पिकाची पाहणी करा आणि खात्री करूनच औषध मारा.`
        : lang === "hi"
          ? `नमी ${data.current.humidity}% होने से फफूंद रोग का खतरा बढ़ता है — फसल की जाँच करें और पक्का होने पर ही दवा डालें।`
          : `Humidity ${data.current.humidity}% with slow drying favours fungal disease — improve airflow, scout the crop, and confirm any diagnosis before treating.`,
    );
  }
  if (data.current.uvIndex !== null && data.current.uvIndex >= 8) {
    tips.push(
      lang === "mr"
        ? `UV निर्देशांक ${data.current.uvIndex} आहे — सकाळी 11 ते दुपारी 3 दरम्यान उन्हातील काम टाळा.`
        : lang === "hi"
          ? `UV इंडेक्स ${data.current.uvIndex} है — सुबह 11 से दोपहर 3 बजे के बीच धूप में काम करने से बचें।`
          : `UV index ${data.current.uvIndex} — schedule labour work outside 11am–3pm.`,
    );
  }
  if (today?.max !== null && today?.max !== undefined && today.max >= 38) {
    tips.push(
      lang === "mr"
        ? `कमाल तापमान ${today.max}°C आहे — बाष्पीभवन कमी होण्यासाठी सकाळी लवकर किंवा संध्याकाळी पाणी द्या.`
        : lang === "hi"
          ? `तापमान ${today.max}°C तक जाएगा — पानी कम भाप बने इसके लिए सुबह जल्दी या शाम को सिंचाई करें।`
          : `Peak ${today.max}°C — irrigate before sunrise or after sunset to cut evaporation loss.`,
    );
  }
  const hasWeatherSignal =
    (today?.rainChance ?? 0) >= 25 ||
    (data.current.code ?? 0) >= 3 ||
    (windGust ?? 0) >= 25;
  if (
    data.current.pressure !== null &&
    (data.current.pressure < 996 || (data.current.pressure < 1002 && hasWeatherSignal))
  ) {
    tips.push(
      lang === "mr"
        ? "हवेचा दाब कमी आहे, हवामान बदलू शकते — माल बाजारात नेण्याचे काम लवकर आटपून घ्या."
        : lang === "hi"
          ? "हवा का दबाव कम है, मौसम बदल सकता है — मंडी का काम पहले निपटा लें।"
          : "Sea-level air pressure is low, which often precedes unsettled weather — plan market trips earlier.",
    );
  }

  if (tips.length === 0) {
    const cond = conditionLabel(data.current.code, lang);
    tips.push(
      lang === "mr"
        ? `सध्या ${cond}, तापमान ${data.current.temperature}°C — रोजच्या शेती कामांसाठी हवामान योग्य आहे.`
        : lang === "hi"
          ? `अभी ${cond}, तापमान ${data.current.temperature}°C — रोज़ के खेत के काम के लिए मौसम ठीक है।`
          : `${cond} at ${data.current.temperature}°C — current conditions for your location.`,
    );
  }
  return tips.slice(0, 4);
}

export function harvestAdvice(days: WeatherDay[], lang: Lang = "en") {
  const advice: string[] = [];
  const dry = days.filter((d) => d.rainChance !== null && d.rainChance < 25);
  const wet = days.filter((d) => d.rainChance !== null && d.rainChance >= 60);
  const hot = days.filter((d) => d.max !== null && d.max >= 38);

  if (dry.length > 0) {
    const dryDays = dry
      .slice(0, 3)
      .map((d) => formatIstWeekday(d.date, lang))
      .join(", ");
    advice.push(
      lang === "mr"
        ? `${dryDays} रोजी कोरडे हवामान राहील — कापणी आणि माल वाळवण्यासाठी उत्तम दिवस आहेत.`
        : lang === "hi"
          ? `${dryDays} को मौसम सूखा रहेगा — कटाई और फसल सुखाने के लिए बढ़िया दिन हैं।`
          : `Dry window on ${dryDays} — best for harvesting and drying.`,
    );
  }
  if (wet.length > 0) {
    const wetDays = wet.map((d) => formatIstWeekday(d.date, lang)).join(", ");
    const rainTotals = wet
      .map((day) => day.rainMm)
      .filter((value): value is number => value !== null);
    const maxMm = rainTotals.length ? Math.max(...rainTotals) : null;
    advice.push(
      lang === "mr"
        ? `${wetDays} रोजी उघड्यावर माल वाळवू नका${maxMm !== null ? ` (सुमारे ${maxMm} mm पावसाची शक्यता)` : ""}.`
        : lang === "hi"
          ? `${wetDays} को खुले में फसल न सुखाएँ${maxMm !== null ? ` (करीब ${maxMm} mm बारिश के आसार)` : ""}।`
          : `Avoid open-yard drying on ${wetDays}${maxMm !== null ? `; rainfall up to ${maxMm} mm expected` : ""}.`,
    );
  }
  if (hot.length > 0) {
    const hotDays = hot.map((d) => formatIstWeekday(d.date, lang)).join(", ");
    advice.push(
      lang === "mr"
        ? `${hotDays} रोजी तापमान 38°C पेक्षा जास्त असेल — सकाळी लवकर पाणी द्या.`
        : lang === "hi"
          ? `${hotDays} को तापमान 38°C से ऊपर रहेगा — सुबह जल्दी सिंचाई करें।`
          : `Heat above 38°C on ${hotDays} — irrigate early morning.`,
    );
  }
  if (advice.length === 0 && days.some((day) => day.max !== null || day.rainChance !== null)) {
    advice.push(
      lang === "mr"
        ? "आठवडाभर हवामान स्थिर राहील — नेहमीची शेती कामे सुरू ठेवता येतील."
        : lang === "hi"
          ? "इस हफ्ते मौसम स्थिर रहेगा — रोज़ के खेत के काम आराम से कर सकते हैं।"
          : "Conditions are stable through the week — normal field operations can continue.",
    );
  }
  return advice;
}
