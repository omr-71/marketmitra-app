import { createFileRoute, Link } from "@tanstack/react-router";
import { Screen, TopBar } from "@/components/app-shell";
import { LogoMark, PoweredByViOnly } from "@/components/brand";
import { Reveal } from "@/components/reveal";
import { useLang, type Lang } from "@/lib/i18n";
import {
  APK_DOWNLOAD_PATH,
  buildPageHead,
  buildWebPageJsonLd,
  FOUNDER_NAME,
  FOUNDER_URL,
  jsonLdScript,
  LEGAL_LAST_UPDATED,
  LEGAL_PUBLISHED_DATE,
  VIONLY_AI_CANONICAL_URL,
  VIONLY_AI_NAME,
} from "@/lib/seo";
import {
  ArrowRight,
  BarChart3,
  CloudSun,
  ExternalLink,
  Leaf,
  Mail,
  MapPinned,
  ShieldCheck,
  Sprout,
  Target,
  Wallet,
} from "lucide-react";

const ABOUT_DESC =
  "Learn about MarketMitra — an Agriculture Intelligence platform founded by Om Labhade under viONLY AI, bringing transport-adjusted APMC market prices, 24-hour farm weather spray windows, crop diagnosis, and farmer sharing together for Indian farmers.";

export const Route = createFileRoute("/about")({
  head: () =>
    buildPageHead({
      title: "About MarketMitra | Agriculture Intelligence by viONLY AI",
      description: ABOUT_DESC,
      path: "/about",
      scripts: [
        jsonLdScript(
          buildWebPageJsonLd({
            name: "About MarketMitra",
            path: "/about",
            description: ABOUT_DESC,
            datePublished: LEGAL_PUBLISHED_DATE,
            dateModified: LEGAL_LAST_UPDATED,
            breadcrumbs: [
              { name: "Home", path: "/" },
              { name: "About MarketMitra", path: "/about" },
            ],
            includeSoftwareApp: true,
          }),
        ),
      ],
    }),
  component: AboutPage,
});

type AboutCopy = {
  topTitle: string;
  heroBadge: string;
  heroLead: string;
  heroAccent: string;
  heroBody: string;
  heroCta: string;
  tagline: string;
  ideaEyebrow: string;
  ideaLead: string;
  ideaAccent: string;
  ideaBody: string;
  beforeEyebrow: string;
  beforeQuote: string;
  questions: readonly { label: string; text: string }[];
  afterEyebrow: string;
  afterQuote: string;
  answers: readonly { icon: typeof BarChart3; title: string; body: string }[];
  platformEyebrow: string;
  platformHeading: string;
  platformBody: string;
  decisions: readonly {
    number: string;
    icon: typeof Wallet;
    label: string;
    title: string;
    body: string;
  }[];
  whyEyebrow: string;
  whyLead: string;
  whyAccent: string;
  whyBody: string;
  pillars: readonly { icon: typeof BarChart3; title: string; body: string }[];
  principleEyebrow: string;
  principleHeading: string;
  principleBody: string;
  aboutEyebrow: string;
  aboutSub: string;
  aboutBody: string;
  quoteBlock: string;
  tags: readonly string[];
  finalEyebrow: string;
  finalLead: string;
  finalAccent: string;
  finalBody: string;
  finalCta: string;
};

const COPY: Record<Lang, AboutCopy> = {
  en: {
    topTitle: "About us",
    heroBadge: "Built around the farmer",
    heroLead: "The farmer has the crop.",
    heroAccent: "The question is what to do next.",
    heroBody:
      "MarketMitra brings important agricultural information into one place — so farmers can understand the situation before making the next decision.",
    heroCta: "Explore MarketMitra",
    tagline: "Sell Smarter. Earn Better.",
    ideaEyebrow: "The idea",
    ideaLead: "Information already exists.",
    ideaAccent: "The timing is what matters.",
    ideaBody:
      "A farmer can have a good harvest and still face difficult decisions. Which market? What is happening with the weather? Does the crop need attention? MarketMitra is built around those moments.",
    beforeEyebrow: "Without the right information",
    beforeQuote: "“Should I sell here?”",
    questions: [
      { label: "Market", text: "Is there a better option nearby?" },
      { label: "Journey", text: "Will the extra distance make sense?" },
      { label: "Conditions", text: "What could change today's plan?" },
    ],
    afterEyebrow: "With MarketMitra",
    afterQuote: "“Now I can check before I decide.”",
    answers: [
      {
        icon: BarChart3,
        title: "Compare markets",
        body: "Understand published APMC market rates across nearby markets.",
      },
      {
        icon: MapPinned,
        title: "Consider the journey",
        body: "Put transport distance and selling decisions together.",
      },
      {
        icon: CloudSun,
        title: "Check the conditions",
        body: "See local weather and rain chances before planning.",
      },
    ],
    platformEyebrow: "One platform",
    platformHeading: "Three decisions. One place.",
    platformBody:
      "MarketMitra is not designed to make agriculture more complicated. It is designed to make the next decision clearer.",
    decisions: [
      {
        number: "01",
        icon: Wallet,
        label: "Sell",
        title: "Know where your crop makes sense.",
        body: "Market information should reach you before the journey begins — not after you arrive at the market.",
      },
      {
        number: "02",
        icon: ShieldCheck,
        label: "Protect",
        title: "Notice crop problems earlier.",
        body: "When something looks wrong in the field, getting useful guidance early can matter more than getting it later.",
      },
      {
        number: "03",
        icon: CloudSun,
        label: "Plan",
        title: "Know what the day looks like.",
        body: "Weather and field conditions can change the plan. MarketMitra puts that information where the decision happens.",
      },
    ],
    whyEyebrow: "Why MarketMitra",
    whyLead: "Not another dashboard.",
    whyAccent: "A clearer next move.",
    whyBody:
      "Agricultural information can be difficult to navigate when it is spread across different places. MarketMitra brings the pieces together around the decisions farmers actually make.",
    pillars: [
      {
        icon: BarChart3,
        title: "Market awareness",
        body: "Understand published APMC rates before deciding where to sell.",
      },
      {
        icon: CloudSun,
        title: "Field weather",
        body: "Keep local weather and rain outlook visible when planning the day.",
      },
      {
        icon: Leaf,
        title: "Crop guidance",
        body: "Get practical information when your crop needs attention.",
      },
    ],
    principleEyebrow: "Our principle",
    principleHeading: "Useful information beats more information.",
    principleBody:
      "Every feature has to earn its place. If it does not help a farmer understand the market, protect the crop, plan the day, or make the next decision, it does not belong in the experience.",
    aboutEyebrow: "About",
    aboutSub: "Agriculture Intelligence Platform",
    aboutBody:
      "MarketMitra is an Indian Agriculture Intelligence platform built under viONLY AI to make official APMC market rates, transport-deducted Net in Hand profit, local weather spray windows, and practical crop guidance easy to act on.",
    quoteBlock: "“Build technology that makes the next decision easier.”",
    tags: ["Agriculture", "Technology", "Real-world decisions"],
    finalEyebrow: "The next decision",
    finalLead: "Don't just know what is happening.",
    finalAccent: "Know what to look at next.",
    finalBody:
      "MarketMitra is built to bring the right information closer to the moment it becomes useful.",
    finalCta: "Open MarketMitra",
  },
  mr: {
    topTitle: "MarketMitra बद्दल",
    heroBadge: "शेतकऱ्यांसाठी तयार केलेले",
    heroLead: "शेतकऱ्याकडे चांगला माल आहे.",
    heroAccent: "खरा प्रश्न म्हणजे पुढचे पाऊल काय उचलावे.",
    heroBody:
      "बाजार समितीचे ताजे भाव, हवामान, पीक सल्ला आणि शेतीची साधने एकाच ठिकाणी — म्हणजे कोणताही निर्णय घेण्याआधी संपूर्ण चित्र तुमच्यासमोर स्पष्ट असेल.",
    heroCta: "बाजारभाव पहा",
    tagline: "योग्य भावात विका. जास्त कमवा.",
    ideaEyebrow: "मूळ विचार",
    ideaLead: "माहिती सगळीकडे आहे.",
    ideaAccent: "पण योग्य वेळी मिळणे जास्त महत्त्वाचे आहे.",
    ideaBody:
      "उत्तम पीक येऊनही शेतकऱ्यासमोर रोज मोठे प्रश्न असतात — कोणत्या बाजार समितीत माल न्यावा? आज पाऊस येईल का? पिकावरचा रोग कसा ओळखावा? अशाच क्षणी उपयोगी पडावे म्हणून MarketMitra तयार केले आहे.",
    beforeEyebrow: "योग्य माहितीशिवाय",
    beforeQuote: "“माल इथेच विकावा का?”",
    questions: [
      { label: "बाजार समिती", text: "जवळच्या दुसऱ्या बाजारात चांगला भाव आहे का?" },
      { label: "वाहतूक भाडे", text: "दूर गेल्यावर भाडे वजा जाता हातात जास्त रक्कम उरेल का?" },
      { label: "हवामान", text: "आज पाऊस किंवा उन्हामुळे कामाचे नियोजन बदलावे लागेल का?" },
    ],
    afterEyebrow: "MarketMitra सोबत",
    afterQuote: "“आता निर्णय घेण्याआधी सगळे तपासता येते.”",
    answers: [
      {
        icon: BarChart3,
        title: "बाजार समित्यांची तुलना",
        body: "जवळच्या सर्व बाजार समित्यांमधील अधिकृत किमान, सर्वसाधारण व कमाल भाव एकाच जागी पहा.",
      },
      {
        icon: MapPinned,
        title: "हातात येणाऱ्या रकमेचा हिशोब",
        body: "अंतर, वाहतूक भाडे आणि बाजार शुल्क वजा जाता नक्की किती रक्कम हातात येईल ते आधीच पहा.",
      },
      {
        icon: CloudSun,
        title: "हवामानाचा अंदाज",
        body: "कापणी, फवारणी किंवा माल वाहतुकीपूर्वी स्थानिक हवामान व पावसाची शक्यता तपासा.",
      },
    ],
    platformEyebrow: "एकच व्यासपीठ",
    platformHeading: "तीन मोठे निर्णय. एकाच ठिकाणी.",
    platformBody:
      "MarketMitra शेतीला अवघड करण्यासाठी नाही, तर पुढचा निर्णय सोपा आणि स्पष्ट करण्यासाठी बनवले आहे.",
    decisions: [
      {
        number: "01",
        icon: Wallet,
        label: "विक्री",
        title: "माल कुठे विकल्यास फायदा होईल ते आधीच जाणा.",
        body: "बाजारभावाची माहिती गाडी भरण्याआधी हातात हवी — बाजार समितीत पोहोचल्यावर नाही.",
      },
      {
        number: "02",
        icon: ShieldCheck,
        label: "पीक संरक्षण",
        title: "पिकावरील रोग वेळीच ओळखा.",
        body: "शेतात पानांवर किंवा फळावर काही बदल दिसताच योग्य मार्गदर्शन लवकर मिळाल्यास मोठे नुकसान टळते.",
      },
      {
        number: "03",
        icon: CloudSun,
        label: "नियोजन",
        title: "आजचे हवामान कसे राहील ते जाणून घ्या.",
        body: "पाऊस, वारा किंवा कडक उन्हामुळे शेतीचे नियोजन बदलते. MarketMitra ही माहिती थेट तुमच्या समोर ठेवते.",
      },
    ],
    whyEyebrow: "MarketMitra का वापरावे",
    whyLead: "फक्त आकडेवारी नाही.",
    whyAccent: "स्पष्ट पुढची दिशा.",
    whyBody:
      "बाजारभाव एका ठिकाणी, हवामान दुसरीकडे आणि पीक सल्ला तिसरीकडे असल्यास निर्णय घेणे कठीण जाते. MarketMitra शेतकऱ्याच्या खऱ्या गरजेनुसार सर्व माहिती एकत्र आणते.",
    pillars: [
      {
        icon: BarChart3,
        title: "अधिकृत बाजारभाव",
        body: "माल विकण्याआधी जवळच्या बाजार समित्यांमधील ताजे अधिकृत भाव तपासा.",
      },
      {
        icon: CloudSun,
        title: "शेतीसाठी अचूक हवामान",
        body: "दिवसभराच्या कामाचे नियोजन करताना पावसाचा अंदाज व तापमान नजरेसमोर ठेवा.",
      },
      {
        icon: Leaf,
        title: "व्यावहारिक पीक सल्ला",
        body: "पिकाची काळजी व रोगांवर वेळेत सोपे मार्गदर्शन मिळवा.",
      },
    ],
    principleEyebrow: "आमचे तत्त्व",
    principleHeading: "भरपूर माहितीपेक्षा कामाची अचूक माहिती महत्त्वाची.",
    principleBody:
      "अ‍ॅपमधील प्रत्येक गोष्ट शेतकऱ्याच्या प्रत्यक्ष उपयोगाची असली पाहिजे. बाजार समजणे, पीक वाचवणे आणि दिवसाचे योग्य नियोजन करणे — याच गोष्टींना आम्ही प्राधान्य देतो.",
    aboutEyebrow: "ओळख",
    aboutSub: "शेतीसाठी तंत्रज्ञान",
    aboutBody:
      "MarketMitra हे भारतीय शेतकऱ्यांसाठी बनवलेले डिजिटल कृषी व्यासपीठ आहे — जेणेकरून उपयुक्त माहिती समजणे आणि त्यावर योग्य निर्णय घेणे सोपे व्हावे.",
    quoteBlock: "“असे तंत्रज्ञान घडवायचे जे शेतकऱ्याचा पुढचा निर्णय सोपा करेल.”",
    tags: ["शेती", "तंत्रज्ञान", "अचूक निर्णय"],
    finalEyebrow: "पुढचे पाऊल",
    finalLead: "फक्त काय चालले आहे तेच नाही,",
    finalAccent: "पुढे काय करायचे तेही स्पष्ट दिसावे.",
    finalBody:
      "ज्या क्षणी निर्णय घ्यायचा आहे, त्याच क्षणी योग्य माहिती तुमच्या हातात पोहोचवण्यासाठी MarketMitra तयार केले आहे.",
    finalCta: "MarketMitra उघडा",
  },
  hi: {
    topTitle: "MarketMitra के बारे में",
    heroBadge: "किसानों के लिए बनाया गया",
    heroLead: "किसान के पास उपज है।",
    heroAccent: "असली सवाल है कि अगला कदम क्या हो।",
    heroBody:
      "कृषि उपज मंडी के ताज़ा भाव, मौसम की जानकारी, फसल सलाह और खेती के साधन एक ही जगह — ताकि कोई भी फैसला लेने से पहले पूरी स्थिति साफ़ हो।",
    heroCta: "मंडी भाव देखें",
    tagline: "सही भाव पर बेचें। ज़्यादा कमाएँ।",
    ideaEyebrow: "हमारी सोच",
    ideaLead: "जानकारी पहले से मौजूद है।",
    ideaAccent: "लेकिन सही समय पर मिलना सबसे ज़रूरी है।",
    ideaBody:
      "अच्छी फसल होने के बाद भी किसान के सामने कई बड़े सवाल होते हैं — किस मंडी में बेचें? आज मौसम कैसा रहेगा? फसल को किस देखभाल की ज़रूरत है? MarketMitra इन्हीं फ़ैसलों को आसान बनाने के लिए बना है।",
    beforeEyebrow: "सही जानकारी के बिना",
    beforeQuote: "“क्या माल यहीं बेच दूँ?”",
    questions: [
      { label: "मंडी भाव", text: "क्या पास की किसी दूसरी मंडी में बेहतर भाव है?" },
      { label: "किराया / ढुलाई", text: "दूर जाने पर किराया घटाकर हाथ में ज़्यादा रकम बचेगी?" },
      { label: "मौसम", text: "क्या आज बारिश या धूप से खेत की योजना बदलनी पड़ेगी?" },
    ],
    afterEyebrow: "MarketMitra के साथ",
    afterQuote: "“अब फ़ैसला लेने से पहले सब कुछ जाँच सकते हैं।”",
    answers: [
      {
        icon: BarChart3,
        title: "मंडियों की तुलना करें",
        body: "आसपास की कृषि उपज मंडियों के सरकारी न्यूनतम, मॉडल और अधिकतम भाव एक जगह देखें।",
      },
      {
        icon: MapPinned,
        title: "हाथ में मिलने वाली रकम का हिसाब",
        body: "दूरी, किराया और मंडी शुल्क घटाकर असली बचत पहले ही समझ लें।",
      },
      {
        icon: CloudSun,
        title: "मौसम की स्थिति देखें",
        body: "कटाई, छिड़काव या मंडी ले जाने से पहले स्थानीय मौसम और बारिश के आसार जाँचें।",
      },
    ],
    platformEyebrow: "एक ही मंच",
    platformHeading: "तीन बड़े फ़ैसले। एक ही जगह।",
    platformBody:
      "MarketMitra खेती को उलझाने के लिए नहीं, बल्कि अगला कदम आसान और स्पष्ट बनाने के लिए बनाया गया है।",
    decisions: [
      {
        number: "01",
        icon: Wallet,
        label: "बिक्री",
        title: "जानें आपकी फसल कहाँ बेहतर बिकेगी।",
        body: "मंडी भाव की जानकारी गाड़ी लोड करने से पहले मिलनी चाहिए — मंडी पहुँचने के बाद नहीं।",
      },
      {
        number: "02",
        icon: ShieldCheck,
        label: "फसल सुरक्षा",
        title: "फसल की समस्या समय रहते पहचानें।",
        body: "खेत में पत्ते या फल पर लक्षण दिखते ही सही सलाह मिल जाए तो बड़ा नुकसान रोका जा सकता है।",
      },
      {
        number: "03",
        icon: CloudSun,
        label: "योजना",
        title: "जानें आज का दिन कैसा रहेगा।",
        body: "बारिश, हवा या तेज़ धूप से खेती की योजना बदलती है। MarketMitra यह जानकारी समय पर सामने रखता है।",
      },
    ],
    whyEyebrow: "MarketMitra क्यों",
    whyLead: "सिर्फ़ आँकड़े नहीं।",
    whyAccent: "अगले कदम की साफ़ राह।",
    whyBody:
      "जब मंडी भाव, मौसम और फसल की जानकारी अलग-अलग जगह बिखरी हो, तो सही निर्णय लेना मुश्किल होता है। MarketMitra किसान की असली ज़रूरत के हिसाब से सबको एक साथ लाता है।",
    pillars: [
      {
        icon: BarChart3,
        title: "सटीक मंडी जानकारी",
        body: "बेचने का फ़ैसला करने से पहले आसपास की मंडियों के ताज़ा सरकारी भाव समझें।",
      },
      {
        icon: CloudSun,
        title: "खेत का मौसम",
        body: "दिन के काम की योजना बनाते समय स्थानीय मौसम और बारिश के आसार सामने रखें।",
      },
      {
        icon: Leaf,
        title: "व्यावहारिक फसल सलाह",
        body: "फसल को जब ध्यान की ज़रूरत हो, तब साफ़ और उपयोगी जानकारी पाएँ।",
      },
    ],
    principleEyebrow: "हमारा सिद्धांत",
    principleHeading: "ढेर सारी जानकारी से बेहतर है काम की सही जानकारी।",
    principleBody:
      "ऐप की हर सुविधा किसान के सीधे काम आनी चाहिए — मंडी समझना, फसल बचाना और दिन की सही योजना बनाना, यही हमारा मुख्य लक्ष्य है।",
    aboutEyebrow: "परिचय",
    aboutSub: "कृषि तकनीक",
    aboutBody:
      "MarketMitra भारतीय किसानों के लिए बनाया गया डिजिटल कृषि प्लेटफ़ॉर्म है, ताकि ज़रूरी जानकारी समझना और उस पर सही फ़ैसला लेना आसान हो।",
    quoteBlock: "“ऐसी तकनीक बनाना जो किसान का अगला फ़ैसला आसान कर दे।”",
    tags: ["कृषि", "तकनीक", "सही फ़ैसले"],
    finalEyebrow: "अगला कदम",
    finalLead: "सिर्फ़ यह नहीं कि क्या हो रहा है,",
    finalAccent: "यह भी जानें कि आगे क्या करना है।",
    finalBody:
      "MarketMitra इसलिए बनाया गया है ताकि जिस वक्त आपको फ़ैसला लेना हो, सही जानकारी आपके हाथ में हो।",
    finalCta: "MarketMitra खोलें",
  },
};

const CARD_BASE =
  "w-full rounded-2xl border border-slate-900/[0.08] bg-white shadow-[0_10px_25px_-6px_rgba(15,23,42,0.07),0_4px_10px_-4px_rgba(20,83,45,0.05),inset_0_1px_0_rgba(255,255,255,0.95)] dark:border-white/10 dark:bg-card dark:shadow-[0_12px_28px_-8px_rgba(0,0,0,0.45)]";

function AboutPage() {
  const { lang } = useLang();
  const c = COPY[lang];

  return (
    <Screen className="!px-3.5 sm:!px-6 lg:!px-4">
      <TopBar title={c.topTitle} subtitle="MarketMitra" back="/home" />

      <div className="mx-auto w-full max-w-5xl space-y-5 pb-4 pt-3 md:space-y-10 md:pt-6 lg:space-y-12 lg:pt-8">
        {/* HERO */}
        <Reveal>
          <section
            className="relative w-full overflow-hidden rounded-2xl p-5 text-ink-foreground shadow-[0_18px_40px_-14px_rgba(11,46,27,0.45)] md:rounded-[2rem] md:p-10 lg:p-12"
            style={{
              backgroundImage: "var(--gradient-ink)",
            }}
          >
            <div className="pointer-events-none absolute -right-24 -top-24 size-[360px] rounded-full bg-primary/20 blur-[90px]" />
            <div className="pointer-events-none absolute -bottom-28 -left-20 size-[260px] rounded-full bg-primary/10 blur-[80px]" />

            <div className="relative flex flex-col justify-between gap-6 md:gap-10">
              <div>
                <span className="glass-dark inline-flex items-center gap-2 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em]">
                  <Sprout className="size-3.5" aria-hidden="true" />
                  {c.heroBadge}
                </span>

                <h1 className="mt-4 max-w-3xl font-display text-[26px] font-extrabold leading-[1.14] tracking-tight sm:text-4xl md:mt-6 lg:text-6xl">
                  {c.heroLead} <span className="text-primary-glow">{c.heroAccent}</span>
                </h1>

                <p className="mt-3.5 max-w-2xl text-sm leading-relaxed opacity-85 md:mt-5 md:text-base lg:text-lg">
                  {c.heroBody}
                </p>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <Link
                  to="/crops"
                  className="press grad-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold text-primary-foreground shadow-[var(--shadow-float)] md:h-12 md:rounded-2xl md:px-6"
                >
                  {c.heroCta}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>

                <div className="glass-dark inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold md:h-12 md:rounded-2xl md:px-5">
                  <Target className="size-4 shrink-0 text-primary-glow" aria-hidden="true" />
                  {c.tagline}
                </div>
              </div>
            </div>
          </section>
        </Reveal>

        {/* THE CORE IDEA */}
        <Reveal>
          <section className="flex w-full flex-col gap-3 px-0.5 md:flex-row md:items-end md:justify-between md:gap-6">
            <div className="max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                {c.ideaEyebrow}
              </p>

              <h2 className="mt-1.5 font-display text-2xl font-extrabold leading-tight text-foreground sm:text-3xl lg:text-4xl">
                {c.ideaLead} <span className="text-muted-foreground">{c.ideaAccent}</span>
              </h2>
            </div>

            <p className="max-w-md text-sm leading-relaxed text-muted-foreground md:text-[15px]">
              {c.ideaBody}
            </p>
          </section>
        </Reveal>

        {/* BEFORE / AFTER */}
        <Reveal>
          <section className={`${CARD_BASE} overflow-hidden md:rounded-[2rem]`}>
            <div className="grid grid-cols-1 lg:grid-cols-2">
              {/* BEFORE */}
              <div className="bg-slate-50/80 p-4 dark:bg-white/[0.03] sm:p-5 md:p-8 lg:border-r lg:border-slate-200/80 dark:lg:border-white/10 lg:p-10">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  {c.beforeEyebrow}
                </p>

                <h3 className="mt-2 font-display text-xl font-extrabold leading-tight text-foreground md:mt-3 md:text-2xl lg:text-3xl">
                  {c.beforeQuote}
                </h3>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:mt-6 lg:grid-cols-1 lg:gap-3">
                  {c.questions.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-background/60 md:rounded-2xl md:p-4"
                    >
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        {item.label}
                      </p>
                      <p className="mt-1 text-sm font-bold leading-snug text-foreground">
                        {item.text}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* WITH MARKETMITRA */}
              <div className="border-t border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-card sm:p-5 md:p-8 lg:border-t-0 lg:p-10">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
                  {c.afterEyebrow}
                </p>

                <h3 className="mt-2 font-display text-xl font-extrabold leading-tight text-foreground md:mt-3 md:text-2xl lg:text-3xl">
                  {c.afterQuote}
                </h3>

                <div className="mt-4 space-y-2.5 lg:mt-6 lg:space-y-3">
                  {c.answers.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="flex items-center gap-3 rounded-xl border border-emerald-800/12 bg-emerald-50/55 p-3.5 dark:border-emerald-400/20 dark:bg-emerald-500/10 md:gap-4 md:rounded-2xl md:p-4"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary dark:bg-emerald-500/20 dark:text-emerald-300 md:size-10">
                          <Icon className="size-4.5 md:size-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold leading-snug text-foreground">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                            {item.body}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        </Reveal>

        {/* THREE DECISIONS */}
        <Reveal>
          <section className="w-full">
            <div className="flex flex-col gap-2 px-0.5 md:flex-row md:items-end md:justify-between md:gap-6">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                  {c.platformEyebrow}
                </p>

                <h2 className="mt-1 font-display text-2xl font-extrabold text-foreground sm:text-3xl lg:text-4xl">
                  {c.platformHeading}
                </h2>
              </div>

              <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
                {c.platformBody}
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:mt-6 md:grid-cols-3 md:gap-4">
              {c.decisions.map((item, index) => {
                const Icon = item.icon;
                return (
                  <Reveal key={item.number} delay={index * 70}>
                    <article
                      className={`${CARD_BASE} hover-lift group relative flex h-full flex-col overflow-hidden p-4 transition-all duration-200 hover:-translate-y-0.5 md:p-6`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary transition-transform duration-200 group-hover:scale-105 md:size-11 md:rounded-2xl">
                            <Icon className="size-4.5 md:size-5" aria-hidden="true" />
                          </span>
                          <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-primary">
                            {item.label}
                          </span>
                        </div>

                        <span className="font-mono text-xs font-bold text-muted-foreground">
                          {item.number}
                        </span>
                      </div>

                      <h3 className="mt-3.5 font-display text-lg font-extrabold leading-snug text-foreground md:mt-5 md:text-xl">
                        {item.title}
                      </h3>

                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {item.body}
                      </p>

                      <div className="absolute bottom-0 left-0 h-0.5 w-full origin-left scale-x-0 bg-primary transition-transform duration-300 group-hover:scale-x-100" />
                    </article>
                  </Reveal>
                );
              })}
            </div>
          </section>
        </Reveal>

        {/* WHY MARKETMITRA */}
        <Reveal>
          <section
            className="relative w-full overflow-hidden rounded-2xl p-5 shadow-[0_18px_40px_-14px_rgba(11,46,27,0.4)] md:rounded-[2rem] md:p-10 lg:p-12"
            style={{
              backgroundImage: "var(--gradient-ink)",
            }}
          >
            <div className="pointer-events-none absolute -right-32 -top-32 size-80 rounded-full bg-primary/15 blur-[90px]" />

            <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
              <div className="max-w-xl">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary-glow">
                  {c.whyEyebrow}
                </p>

                <h2 className="mt-2 font-display text-2xl font-extrabold leading-tight text-ink-foreground sm:text-3xl lg:text-5xl">
                  {c.whyLead} <span className="opacity-65">{c.whyAccent}</span>
                </h2>

                <p className="mt-3 max-w-lg text-sm leading-relaxed text-ink-foreground/75 md:mt-4 lg:text-base">
                  {c.whyBody}
                </p>
              </div>

              <div className="grid w-full grid-cols-1 gap-2.5 lg:max-w-md lg:gap-3">
                {c.pillars.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="glass-dark flex items-center gap-3 rounded-xl p-3.5 transition-transform duration-200 hover:translate-x-0.5 md:gap-4 md:rounded-2xl md:p-4"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary-glow">
                        <Icon className="size-4.5 md:size-5" aria-hidden="true" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-ink-foreground">{item.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-ink-foreground/65">
                          {item.body}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </Reveal>

        {/* OUR PRINCIPLE */}
        <Reveal>
          <section
            className={`${CARD_BASE} flex items-start gap-3.5 p-4 sm:p-5 md:items-center md:gap-6 md:rounded-[2rem] md:p-8 lg:p-10`}
          >
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 md:size-16 md:rounded-2xl">
              <Target className="size-5 text-primary md:size-7" aria-hidden="true" />
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                {c.principleEyebrow}
              </p>

              <h2 className="mt-1 font-display text-lg font-extrabold leading-snug text-foreground md:mt-2 md:text-2xl lg:text-3xl">
                {c.principleHeading}
              </h2>

              <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted-foreground md:mt-2.5">
                {c.principleBody}
              </p>
            </div>
          </section>
        </Reveal>

        {/* ABOUT MARKETMITRA + POWERED BY VIONLY AI & CONTACT EMAIL */}
        <Reveal>
          <section className={`${CARD_BASE} overflow-hidden md:rounded-[2rem]`}>
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="p-4 sm:p-5 md:p-8 lg:col-span-7 lg:border-r lg:border-slate-200/80 dark:lg:border-white/10 lg:p-10">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                  {c.aboutEyebrow}
                </p>

                <div className="mt-3.5 flex items-center gap-3.5 md:mt-5 md:gap-4">
                  <LogoMark className="size-12 md:size-14" />

                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-extrabold text-foreground md:text-2xl">
                      MarketMitra
                    </h2>
                    <p className="mt-0.5 text-xs font-semibold text-muted-foreground">
                      {c.aboutSub}
                    </p>
                  </div>
                </div>

                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground md:mt-5 lg:text-[15px]">
                  {c.aboutBody}
                </p>

                {/* Founded by Om Labhade + Powered by viONLY AI + contact email */}
                <div className="mt-5 space-y-3 border-t border-slate-200/75 pt-4 dark:border-white/10">
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {lang === "mr" ? "संस्थापक: " : lang === "hi" ? "संस्थापक: " : "Founded by "}
                    <a
                      href={FOUNDER_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                    >
                      {FOUNDER_NAME}
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                    {" · "}
                    <a
                      href={VIONLY_AI_CANONICAL_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                    >
                      {VIONLY_AI_NAME}
                    </a>
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                    <PoweredByViOnly variant="card" />

                    <a
                      href="mailto:hello.marketmitra@gmail.com"
                      className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-xl border border-emerald-900/12 bg-emerald-50/80 px-3 py-2 text-xs font-semibold text-[#14532d] transition-colors hover:bg-emerald-100/80 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                    >
                      <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">hello.marketmitra@gmail.com</span>
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-center border-t border-slate-200/80 bg-slate-50/75 p-4 dark:border-white/10 dark:bg-white/[0.03] sm:p-5 md:p-8 lg:col-span-5 lg:border-t-0 lg:p-10">
                <p className="font-display text-xl font-extrabold leading-tight text-foreground md:text-2xl lg:text-[26px]">
                  {c.quoteBlock}
                </p>

                <div className="mt-4 flex flex-wrap gap-2 md:mt-6">
                  {c.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-2xs dark:border-white/12 dark:bg-card dark:text-slate-200"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </Reveal>

        {/* FINAL CTA */}
        <Reveal>
          <section className="px-1 py-4 text-center md:py-8">
            <div className="mx-auto max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                {c.finalEyebrow}
              </p>

              <h2 className="mt-2 font-display text-2xl font-extrabold leading-tight text-foreground sm:text-3xl lg:text-5xl">
                {c.finalLead} <span className="text-muted-foreground">{c.finalAccent}</span>
              </h2>

              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground md:mt-4">
                {c.finalBody}
              </p>

              <Link
                to="/home"
                className="press grad-primary mt-5 inline-flex h-11 items-center gap-2 rounded-xl px-6 text-sm font-bold text-primary-foreground shadow-[var(--shadow-float)] md:mt-7 md:h-12 md:rounded-2xl"
              >
                {c.finalCta}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>

              <nav
                aria-label="Legal & platform links"
                className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-medium text-muted-foreground"
              >
                <Link
                  to="/agriculture-intelligence"
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  Agriculture Intelligence
                </Link>
                <span aria-hidden="true">·</span>
                <Link
                  to="/compare"
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  Compare
                </Link>
                <span aria-hidden="true">·</span>
                <Link
                  to="/markets-guide"
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  Markets Guide
                </Link>
                <span aria-hidden="true">·</span>
                <a
                  href={APK_DOWNLOAD_PATH}
                  download="MarketMitra.apk"
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  Android App
                </a>
                <span aria-hidden="true">·</span>
                <Link
                  to="/terms"
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {lang === "mr"
                    ? "अटी आणि शर्ती"
                    : lang === "hi"
                      ? "नियम और शर्तें"
                      : "Terms & Conditions"}
                </Link>
                <span aria-hidden="true">·</span>
                <Link
                  to="/privacy"
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {lang === "mr"
                    ? "गोपनीयता धोरण"
                    : lang === "hi"
                      ? "गोपनीयता नीति"
                      : "Privacy Policy"}
                </Link>
                <span aria-hidden="true">·</span>
                <a
                  href="mailto:hello.marketmitra@gmail.com"
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  hello.marketmitra@gmail.com
                </a>
              </nav>
            </div>
          </section>
        </Reveal>
      </div>
    </Screen>
  );
}
