import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CloudSun,
  FileText,
  Handshake,
  Mail,
  ShieldCheck,
} from "lucide-react";

import { Screen, TopBar } from "@/components/app-shell";
import { useLang, type Lang } from "@/lib/i18n";
import { buildPageHead } from "@/lib/seo";

const TITLE = "Terms of Use | MarketMitra";
const DESC =
  "Plain-English Terms of Use for MarketMitra covering APMC market rates, farm weather guidance, crop checks, Mitra Link community rules, and account usage.";

const TACTILE_CARD_CLASS =
  "w-full rounded-2xl border border-slate-900/[0.07] bg-white shadow-[0_10px_25px_-5px_rgba(15,23,42,0.07),0_4px_10px_-4px_rgba(20,83,45,0.05),inset_0_1px_0_rgba(255,255,255,0.95)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-6px_rgba(15,23,42,0.10),0_6px_14px_-4px_rgba(20,83,45,0.08),inset_0_1px_0_rgba(255,255,255,1)] active:scale-[0.99] dark:border-white/10 dark:bg-card dark:shadow-[0_10px_28px_-8px_rgba(0,0,0,0.45)] dark:hover:border-white/15";

export const Route = createFileRoute("/terms")({
  head: () =>
    buildPageHead({
      title: TITLE,
      description: DESC,
      path: "/terms",
    }),
  component: TermsPage,
});

type TermsCopy = {
  topTitle: string;
  lastUpdatedLine: string;
  legalEyebrow: string;
  effectiveLine: string;
  heading: string;
  intro: string;
  principles: readonly { icon: typeof BarChart3; title: string; body: string }[];
  sections: readonly {
    number: string;
    shortLabel: string;
    heading: string;
    body: readonly string[];
  }[];
  closingEyebrow: string;
  closingHeading: string;
  closingBody: string;
  aboutCta: string;
};

const TERMS_COPY: Record<Lang, TermsCopy> = {
  en: {
    topTitle: "Terms of Use",
    lastUpdatedLine: "Last updated 23 September 2026",
    legalEyebrow: "Legal · MarketMitra",
    effectiveLine: "Effective: 23 September 2026",
    heading: "Terms of Use",
    intro:
      "Clear, plain-English terms explaining how MarketMitra works, where market and weather data comes from, what automated crop guidance can and cannot do, and how farmers coordinate safely on Mitra Link.",
    principles: [
      {
        icon: BarChart3,
        title: "Reported rates, not offers",
        body: "Published APMC figures reflect reported market conditions—not a guaranteed price at the market.",
      },
      {
        icon: CloudSun,
        title: "Guidance is advisory",
        body: "Weather forecasts and crop checks assist planning and should always be checked against real field conditions.",
      },
      {
        icon: Handshake,
        title: "Farmer-to-farmer agreements",
        body: "Mitra Link helps neighbours connect; pricing, payments, and safety stay between the farmers involved.",
      },
    ],
    sections: [
      {
        number: "01",
        shortLabel: "Purpose",
        heading: "Platform purpose",
        body: [
          "MarketMitra is an agricultural information and local coordination platform built for Indian farmers. By creating an account or using MarketMitra, you agree to use the service responsibly and in accordance with these Terms of Use.",
          "MarketMitra brings together published market rates, farm weather updates, crop health guidance, government scheme details, and local equipment sharing in one place. It is an information and coordination tool—not a broker, buyer, or guarantee of any agricultural or financial outcome.",
        ],
      },
      {
        number: "02",
        shortLabel: "APMC Rates",
        heading: "APMC market rate information",
        body: [
          "MarketMitra displays market price records sourced from public agricultural reporting networks such as AGMARKNET and government-published datasets where available. Always review the market name, commodity variety, reporting date, and freshness status shown alongside each rate.",
          "A displayed rate is a reported historical or daily figure, not a binding offer or guaranteed selling price. Actual market realizations vary based on crop quality, variety, grade, moisture, daily arrivals, local demand, commissions, and negotiation.",
          "MarketMitra does not promise that a listed rate will be available when you reach a market or that acting on published figures will result in a specific profit or income.",
        ],
      },
      {
        number: "03",
        shortLabel: "Weather",
        heading: "Weather and farming guidance",
        body: [
          "Local weather data and field-window indicators are provided to support day-to-day farm planning. Weather patterns can shift rapidly, and micro-climate conditions on your farm may differ from regional forecasts.",
          "Any spraying, irrigation, harvesting, or field-planning suggestions are strictly advisory. Before making major crop or input decisions, weigh real field observations, crop growth stage, and advice from a qualified local agricultural specialist.",
        ],
      },
      {
        number: "04",
        shortLabel: "Crop Checks",
        heading: "Crop diagnosis and automated guidance",
        body: [
          "Photo-based crop checks and chat assistance generate automated suggestions from the photos and details you provide. Automated guidance can be incomplete or inaccurate and must never be treated as a confirmed agronomic diagnosis.",
          "Automated tools inside MarketMitra are meant to help you ask better questions—not replace a qualified agronomist, Krishi Vigyan Kendra (KVK) specialist, or local agriculture officer.",
          "Never rely on an automated suggestion to override an official product label, legal restriction, or expert recommendation. Always follow registered product labels, approved doses, protective safety directions, and pre-harvest waiting periods.",
        ],
      },
      {
        number: "05",
        shortLabel: "Mitra Link",
        heading: "Mitra Link community rules",
        body: [
          "Mitra Link helps farmers discover and coordinate tractors, harvesters, crates, and other farm resources with nearby neighbours. MarketMitra only provides the discovery and matching tool; it does not create a rental contract or guarantee the condition, safety, or availability of any listed item.",
          "The farmers involved are solely responsible for agreeing on rental pricing, schedules, payments, machine condition, operation, and safety. MarketMitra is not a party to private arrangements made through Mitra Link.",
          "You must only list resources that you genuinely own or are authorized to share, keep pricing and availability accurate, and provide truthful contact details. Unsafe, misleading, or prohibited listings may be removed.",
          "Contact numbers shared through Mitra Link may only be used for the legitimate farming request for which they were shared. Harassment, spam, fraud, or misuse of another farmer's details is strictly prohibited.",
        ],
      },
      {
        number: "06",
        shortLabel: "Account",
        heading: "Account usage and permissions",
        body: [
          "You are responsible for keeping your profile information accurate and safeguarding your login credentials. Do not allow another person to use your account in a way that misrepresents your identity on the platform.",
          "If you notice unauthorized access or incorrect account details, contact us promptly so we can review and help secure your account.",
          "Device permissions such as location or notifications are requested only for features that rely on them. You may change or revoke permissions at any time through your phone or browser settings, though location-based prices and weather may require manual district selection instead.",
        ],
      },
      {
        number: "07",
        shortLabel: "Acceptable Use",
        heading: "Acceptable use",
        body: [
          "Use MarketMitra only for lawful agricultural information and community coordination. Do not attempt to bypass access controls, disrupt service availability, upload malicious files, or overload platform infrastructure.",
          "Do not scrape, copy, resell, or republish MarketMitra data or original software in violation of applicable laws or rights. Do not impersonate another farmer, market official, government agency, or MarketMitra representative.",
          "Accounts or listings that violate these rules or pose a safety or fraud risk to other users may be restricted or removed without prior notice.",
        ],
      },
      {
        number: "08",
        shortLabel: "Liability",
        heading: "Service availability and limitation of liability",
        body: [
          "MarketMitra relies on third-party market feeds, weather services, mobile networks, and device permissions. Data may occasionally be delayed, incomplete, or temporarily unavailable.",
          'MarketMitra is provided on an "as-is" and "as-available" basis. To the fullest extent permitted by applicable law, MarketMitra is not liable for direct or indirect losses arising from reliance on reported market rates, weather forecasts, automated crop suggestions, farmer-to-farmer rentals, equipment use, or service interruptions.',
          "You remain responsible for evaluating decisions in light of your own farm conditions and independently verifying information whenever significant financial, crop-health, or safety consequences are involved.",
        ],
      },
      {
        number: "09",
        shortLabel: "Contact",
        heading: "Updates, intellectual property, and contact",
        body: [
          "We may update these Terms of Use as MarketMitra adds new tools, datasets, or workflows. Whenever material updates are made, we will publish the revised terms and update the effective date at the top of this page.",
          "MarketMitra's name, logo, interface design, software, and original content remain protected under applicable intellectual-property laws. You may use the app as intended, but you may not copy or present MarketMitra's materials as your own.",
          "For questions, corrections, or grievances regarding MarketMitra or these Terms of Use, write to hello.marketmitra@gmail.com.",
        ],
      },
    ],
    closingEyebrow: "Honest by design",
    closingHeading: "Sell smarter. Earn better.",
    closingBody:
      "Market rates, weather forecasts, and crop guidance are here to support your planning—not replace your judgment. Always confirm critical selling, input, and safety decisions against local market and field conditions.",
    aboutCta: "About MarketMitra",
  },
  mr: {
    topTitle: "अटी आणि शर्ती",
    lastUpdatedLine: "शेवटचे अपडेट: 23 सप्टेंबर 2026",
    legalEyebrow: "नियम व अटी · MarketMitra",
    effectiveLine: "लागू दिनांक: 23 सप्टेंबर 2026",
    heading: "अटी आणि शर्ती",
    intro:
      "MarketMitra कसे काम करते, बाजारभाव व हवामानाची माहिती कुठून येते, पीक रोग तपासणीची मर्यादा काय आहे आणि मित्र लिंकवर सुरक्षित व्यवहार कसे करावेत याची सोप्या भाषेत माहिती खाली दिली आहे.",
    principles: [
      {
        icon: BarChart3,
        title: "प्रसिद्ध भाव, हमीभाव नाहीत",
        body: "दिसणारे बाजारभाव अधिकृत नोंदींवर आधारित असतात — बाजारात प्रत्यक्ष विक्रीचा हमीभाव नसतो.",
      },
      {
        icon: CloudSun,
        title: "सल्ला केवळ मार्गदर्शनासाठी",
        body: "हवामान अंदाज व पीक तपासणी नियोजनासाठी आहे; प्रत्यक्ष शेतातील स्थिती पाहूनच निर्णय घ्यावा.",
      },
      {
        icon: Handshake,
        title: "शेतकऱ्यांमधील थेट व्यवहार",
        body: "मित्र लिंक फक्त जोडण्याचे काम करते; भाडे, पैसे आणि सुरक्षितता संबंधित शेतकऱ्यांची जबाबदारी आहे.",
      },
    ],
    sections: [
      {
        number: "01",
        shortLabel: "उद्देश",
        heading: "व्यासपीठाचा उद्देश",
        body: [
          "MarketMitra हे भारतीय शेतकऱ्यांसाठी बनवलेले शेती माहिती आणि स्थानिक समन्वयाचे व्यासपीठ आहे. खाते तयार करून किंवा अ‍ॅप वापरून तुम्ही या अटी व शर्तींशी सहमत होता.",
          "अ‍ॅपमध्ये बाजार समितीचे भाव, हवामान, पीक मार्गदर्शन, सरकारी योजना आणि शेती साधनांची माहिती एकाच ठिकाणी दिली जाते. MarketMitra हे केवळ माहितीचे साधन आहे — कोणताही दलाल, खरेदीदार किंवा नफ्याची हमी देणारी संस्था नाही.",
        ],
      },
      {
        number: "02",
        shortLabel: "बाजारभाव",
        heading: "बाजार समिती भावांची माहिती",
        body: [
          "MarketMitra वर दाखवलेले बाजारभाव AGMARKNET, MSAMB आणि शासकीय स्रोतांवरून घेतले जातात. भाव पाहताना बाजार समितीचे नाव, पिकाचा वाण आणि तारीख नक्की तपासा.",
          "दिसणारा दर हा नोंदवलेला दैनंदिन बाजारभाव असतो, प्रत्यक्ष विक्रीची हमी नसते. मालाचा दर्जा, ओलावा, आवक, मागणी आणि लिलावाच्या वेळेनुसार प्रत्यक्ष पट्टीचा भाव बदलू शकतो.",
          "बाजारात पोहोचल्यावर तोच दर मिळेल किंवा ठराविक नफा होईल याची हमी MarketMitra देत नाही.",
        ],
      },
      {
        number: "03",
        shortLabel: "हवामान",
        heading: "हवामान आणि शेती मार्गदर्शन",
        body: [
          "स्थानिक हवामान व कामाच्या योग्य वेळेचे अंदाज रोजच्या नियोजनासाठी दिले जातात. हवामान अचानक बदलू शकते आणि तुमच्या शेतातील परिस्थिती थोडी वेगळी असू शकते.",
          "फवारणी, पाणी देणे किंवा कापणीचे सल्ले केवळ मार्गदर्शक आहेत. मोठा निर्णय घेताना शेतातील प्रत्यक्ष अवस्था आणि स्थानिक कृषी तज्ज्ञांचा सल्ला लक्षात घ्या.",
        ],
      },
      {
        number: "04",
        shortLabel: "पीक तपासणी",
        heading: "फोटोवरून पीक तपासणी आणि सल्ला",
        body: [
          "फोटोवरून रोग तपासणी आणि चॅट मार्गदर्शन हे स्वयंचलित प्रणालीद्वारे तयार केले जाते. ते नेहमी 100% अचूक असेलच असे नाही, त्यामुळे त्याला अंतिम निदान समजू नये.",
          "ही सुविधा तुम्हाला योग्य माहिती शोधण्यासाठी मदत करते — कृषी विज्ञान केंद्र (KVK) किंवा कृषी अधिकाऱ्यांचा पर्याय नाही.",
          "कोणतेही औषध किंवा फवारणी करताना उत्पादनावरील अधिकृत लेबल, शिफारस केलेली मात्रा आणि सुरक्षिततेचे नियम नेहमी पाळा.",
        ],
      },
      {
        number: "05",
        shortLabel: "मित्र लिंक",
        heading: "मित्र लिंक वापरण्याचे नियम",
        body: [
          "मित्र लिंकमुळे तालुक्यातील शेतकऱ्यांना ट्रॅक्टर, फवारणी पंप, वाहतूक किंवा इतर साधने शोधणे व शेअर करणे सोपे होते. MarketMitra फक्त संपर्काचे माध्यम आहे; यंत्राची अवस्था, उपलब्धता किंवा सुरक्षिततेची हमी देत नाही.",
          "भाडे ठरवणे, कामाची वेळ, पैसे देवाणघेवाण आणि यंत्राची सुरक्षितता ही दोन्ही शेतकऱ्यांची वैयक्तिक जबाबदारी राहील.",
          "फक्त स्वतःच्या मालकीची किंवा परवानगी असलेली साधनेच लिस्ट करा आणि खरी माहिती द्या. चुकीच्या किंवा दिशाभूल करणाऱ्या पोस्ट काढून टाकल्या जाऊ शकतात.",
          "मित्र लिंकवर मिळालेला मोबाइल नंबर फक्त त्या शेतीकामापुरताच वापरावा. त्रास देणे, स्पॅम किंवा फसवणूक पूर्णपणे निषिद्ध आहे.",
        ],
      },
      {
        number: "06",
        shortLabel: "खाते",
        heading: "खाते वापर आणि परवानग्या",
        body: [
          "तुमची प्रोफाइल माहिती अचूक ठेवणे आणि लॉगिन सुरक्षित ठेवणे ही तुमची जबाबदारी आहे. चुकीच्या ओळखीने खाते वापरू नये.",
          "खात्याचा अनधिकृत वापर आढळल्यास कृपया तात्काळ आमच्याशी संपर्क साधा.",
          "लोकेशन आणि नोटिफिकेशन परवानग्या फक्त अचूक भाव, हवामान व अलर्टसाठी घेतल्या जातात. तुम्ही फोनच्या सेटिंग्जमधून कधीही या परवानग्या बदलू शकता.",
        ],
      },
      {
        number: "07",
        shortLabel: "योग्य वापर",
        heading: "अ‍ॅपचा योग्य वापर",
        body: [
          "MarketMitra फक्त कायदेशीर शेती माहिती व शेतकरी समन्वयासाठी वापरावे. सुरक्षा प्रणालीला धक्का पोहोचवणे किंवा चुकीच्या फाइल्स अपलोड करणे निषिद्ध आहे.",
          "अ‍ॅपमधील माहितीची बेकायदेशीर नक्कल, विक्री किंवा दुसऱ्या व्यक्तीची खोटी ओळख वापरणे गुन्हा आहे.",
          "नियमांचे उल्लंघन करणाऱ्या खात्यांवर किंवा पोस्टवर पूर्वसूचनेशिवाय कारवाई केली जाऊ शकते.",
        ],
      },
      {
        number: "08",
        shortLabel: "जबाबदारी",
        heading: "सेवा उपलब्धता आणि मर्यादा",
        body: [
          "MarketMitra शासकीय बाजार नोंदी, हवामान सेवा आणि मोबाईल नेटवर्कवर अवलंबून असते. काही वेळा माहिती येण्यास उशीर होऊ शकतो किंवा तात्पुरती खंडित होऊ शकते.",
          "ही सेवा उपलब्धतेनुसार दिली जाते. बाजारभाव, हवामान अंदाज, पीक सल्ला किंवा मित्र लिंकमधील खाजगी व्यवहारातून होणाऱ्या कोणत्याही आर्थिक किंवा शेती नुकसानीसाठी MarketMitra जबाबदार राहणार नाही.",
          "मोठ्या आर्थिक किंवा शेती निर्णयांपूर्वी स्थानिक पातळीवर स्वतः खात्री करून घ्यावी.",
        ],
      },
      {
        number: "09",
        shortLabel: "संपर्क",
        heading: "बदल, हक्क आणि संपर्क",
        body: [
          "नवीन सुविधा जोडताना या अटींमध्ये वेळोवेळी बदल केला जाऊ शकतो. नवीन बदल केल्यावर वरील तारीख अपडेट केली जाईल.",
          "MarketMitra चे नाव, लोगो, डिझाइन आणि सॉफ्टवेअर हे कायदेशीर हक्कांनी संरक्षित आहेत.",
          "कोणत्याही प्रश्नासाठी, दुरुस्तीसाठी किंवा तक्रारीसाठी आम्हाला hello.marketmitra@gmail.com वर ईमेल करा.",
        ],
      },
    ],
    closingEyebrow: "पारदर्शक आणि विश्वासार्ह",
    closingHeading: "योग्य भावात विका. जास्त कमवा.",
    closingBody:
      "बाजारभाव, हवामान आणि पीक मार्गदर्शन हे तुमच्या निर्णयाला मदत करण्यासाठी आहेत. विक्री व शेतीचे महत्त्वाचे निर्णय नेहमी प्रत्यक्ष परिस्थिती पाहूनच घ्या.",
    aboutCta: "MarketMitra बद्दल",
  },
  hi: {
    topTitle: "नियम और शर्तें",
    lastUpdatedLine: "आखिरी अपडेट: 23 सितंबर 2026",
    legalEyebrow: "नियम और शर्तें · MarketMitra",
    effectiveLine: "लागू तिथि: 23 सितंबर 2026",
    heading: "नियम और शर्तें",
    intro:
      "सरल भाषा में वे नियम जो बताते हैं कि MarketMitra कैसे काम करता है, मंडी भाव और मौसम की जानकारी कहाँ से आती है, फसल जाँच की सीमाएँ क्या हैं और मित्र लिंक पर सुरक्षित तालमेल कैसे करें।",
    principles: [
      {
        icon: BarChart3,
        title: "रिपोर्ट किए गए भाव, पक्का ऑफर नहीं",
        body: "दिखाए गए मंडी भाव सरकारी रिपोर्ट पर आधारित हैं — मंडी में पक्की खरीद की गारंटी नहीं।",
      },
      {
        icon: CloudSun,
        title: "सलाह केवल मार्गदर्शन के लिए",
        body: "मौसम अनुमान और फसल जाँच योजना बनाने में मदद करते हैं; खेत की असली स्थिति देखकर ही फ़ैसला लें।",
      },
      {
        icon: Handshake,
        title: "किसानों के बीच सीधा समझौता",
        body: "मित्र लिंक सिर्फ़ जोड़ने का माध्यम है; किराया, भुगतान और सुरक्षा संबंधित किसानों के बीच ही तय होती है।",
      },
    ],
    sections: [
      {
        number: "01",
        shortLabel: "उद्देश्य",
        heading: "प्लेटफ़ॉर्म का उद्देश्य",
        body: [
          "MarketMitra भारतीय किसानों के लिए बनाया गया कृषि जानकारी और स्थानीय समन्वय मंच है। अकाउंट बनाकर या ऐप का उपयोग करके आप इन नियम और शर्तों से सहमत होते हैं।",
          "यहाँ मंडी भाव, मौसम, फसल स्वास्थ्य सलाह, सरकारी योजनाएँ और स्थानीय कृषि मशीनें एक ही जगह मिलती हैं। यह केवल जानकारी और तालमेल का माध्यम है — कोई दलाल, खरीदार या मुनाफे की गारंटी देने वाली संस्था नहीं।",
        ],
      },
      {
        number: "02",
        shortLabel: "मंडी भाव",
        heading: "कृषि उपज मंडी भाव की जानकारी",
        body: [
          "MarketMitra पर मंडी भाव AGMARKNET व सरकारी कृषि पोर्टल से लिए जाते हैं। भाव देखते समय मंडी का नाम, फसल की किस्म और तारीख ज़रूर जाँचें।",
          "दिखाया गया भाव दर्ज किया गया दैनिक भाव है, बिक्री की पक्की गारंटी नहीं। फसल की गुणवत्ता, नमी, आवक, स्थानीय मांग और बोली के हिसाब से असली दाम अलग हो सकता है।",
          "MarketMitra यह गारंटी नहीं देता कि मंडी पहुँचने पर वही भाव मिलेगा या किसी तय मुनाफे की प्राप्ति होगी।",
        ],
      },
      {
        number: "03",
        shortLabel: "मौसम",
        heading: "मौसम और खेती की सलाह",
        body: [
          "स्थानीय मौसम और काम के सही समय के संकेत रोज़मर्रा की योजना के लिए दिए जाते हैं। मौसम तेज़ी से बदल सकता है और आपके खेत की स्थिति क्षेत्रीय अनुमान से अलग हो सकती है।",
          "छिड़काव, सिंचाई या कटाई के सुझाव केवल सलाह हैं। बड़े फ़ैसलों से पहले खेत की प्रत्यक्ष स्थिति और स्थानीय कृषि विशेषज्ञ की राय ज़रूर लें।",
        ],
      },
      {
        number: "04",
        shortLabel: "फसल जाँच",
        heading: "फसल रोग जाँच और स्वचालित मार्गदर्शन",
        body: [
          "फ़ोटो आधारित फसल जाँच और चैट सहायता आपकी दी गई तस्वीर और जानकारी के आधार पर स्वचालित सुझाव देती है। यह अधूरा या अलग हो सकता है, इसलिए इसे पक्का निदान न मानें।",
          "यह सुविधा सही सवाल पूछने में मदद करती है — कृषि विज्ञान केंद्र (KVK) या कृषि अधिकारी का विकल्प नहीं है।",
          "दवा या छिड़काव करते समय हमेशा आधिकारिक उत्पाद लेबल, तय मात्रा और सुरक्षा निर्देशों का पालन करें।",
        ],
      },
      {
        number: "05",
        shortLabel: "मित्र लिंक",
        heading: "मित्र लिंक समुदाय के नियम",
        body: [
          "मित्र लिंक किसानों को अपने तालुका में ट्रैक्टर, स्प्रेयर, ट्रांसपोर्ट और अन्य साधन खोजने व साझा करने में मदद करता है। MarketMitra केवल संपर्क का साधन है; मशीन की हालत, सुरक्षा या उपलब्धता की गारंटी नहीं लेता।",
          "किराया, समय, भुगतान और मशीन संचालन की सुरक्षा पूरी तरह संबंधित किसानों की जिम्मेदारी होगी।",
          "केवल वही साधन लिस्ट करें जो आपके अपने हों या जिन्हें साझा करने का अधिकार आपके पास हो। गलत या भ्रामक पोस्ट हटाई जा सकती है।",
          "मित्र लिंक पर मिला मोबाइल नंबर केवल उसी खेती के काम के लिए उपयोग करें। परेशान करना, स्पैम या धोखाधड़ी सख्त मना है।",
        ],
      },
      {
        number: "06",
        shortLabel: "खाता",
        heading: "अकाउंट उपयोग और अनुमतियाँ",
        body: [
          "अपनी प्रोफ़ाइल की जानकारी सही रखना और लॉगिन सुरक्षित रखना आपकी जिम्मेदारी है। किसी दूसरे की गलत पहचान से अकाउंट न चलाएँ।",
          "यदि अनधिकृत उपयोग दिखे तो तुरंत हमें ईमेल द्वारा सूचित करें।",
          "लोकेशन और नोटिफिकेशन की अनुमति केवल सही भाव, मौसम और अलर्ट देने के लिए ली जाती है। आप फ़ोन सेटिंग्स से कभी भी इसे बदल सकते हैं।",
        ],
      },
      {
        number: "07",
        shortLabel: "सही उपयोग",
        heading: "स्वीकार्य उपयोग",
        body: [
          "MarketMitra का उपयोग केवल कानूनी कृषि जानकारी और किसान समन्वय के लिए करें। सुरक्षा प्रणाली को नुकसान पहुँचाना या हानिकारक फ़ाइलें अपलोड करना प्रतिबंधित है।",
          "ऐप के डेटा या सॉफ़्टवेयर की बिना अनुमति नकल या बिक्री करना मना है। किसी अन्य किसान या अधिकारी का रूप धारण न करें।",
          "नियम तोड़ने वाले अकाउंट या लिस्टिंग को बिना पूर्व सूचना के रोका या हटाया जा सकता है।",
        ],
      },
      {
        number: "08",
        shortLabel: "सीमाएँ",
        heading: "सेवा उपलब्धता और दायित्व की सीमा",
        body: [
          "MarketMitra बाहरी मंडी डेटा, मौसम सेवाओं और मोबाइल नेटवर्क पर निर्भर करता है। कभी-कभी डेटा में देरी या अस्थायी रुकावट हो सकती है।",
          "यह सेवा उपलब्धता के आधार पर दी जाती है। मंडी भाव, मौसम अनुमान, फसल सुझाव या किसानों के बीच निजी किराए के लेन-देन से होने वाले किसी भी नुकसान के लिए MarketMitra उत्तरदायी नहीं होगा।",
          "बड़े आर्थिक या फसल संबंधी फ़ैसले से पहले स्थानीय स्तर पर स्वयं पुष्टि अवश्य करें।",
        ],
      },
      {
        number: "09",
        shortLabel: "संपर्क",
        heading: "अपडेट, बौद्धिक संपदा और संपर्क",
        body: [
          "नई सुविधाएँ जोड़ने पर इन नियमों में बदलाव किया जा सकता है। बदलाव होने पर ऊपर दी गई तारीख अपडेट कर दी जाएगी।",
          "MarketMitra का नाम, लोगो, डिज़ाइन और सॉफ़्टवेयर कानूनी रूप से सुरक्षित हैं।",
          "किसी भी प्रश्न, सुधार या शिकायत के लिए hello.marketmitra@gmail.com पर लिखें।",
        ],
      },
    ],
    closingEyebrow: "ईमानदार और पारदर्शी",
    closingHeading: "सही भाव पर बेचें। ज़्यादा कमाएँ।",
    closingBody:
      "मंडी भाव, मौसम और फसल सलाह आपकी योजना में मदद के लिए हैं। बिक्री और खेती के ज़रूरी फ़ैसले हमेशा स्थानीय मंडी और खेत की स्थिति देखकर लें।",
    aboutCta: "MarketMitra के बारे में",
  },
};

function TermsPage() {
  const { lang } = useLang();
  const c = TERMS_COPY[lang];

  return (
    <Screen className="!px-3 sm:!px-6 lg:!px-4">
      <TopBar title={c.topTitle} subtitle={c.lastUpdatedLine} back="/settings" />

      <main className="mx-auto w-full max-w-4xl space-y-4 pb-6 pt-3 md:space-y-6 md:pb-12 md:pt-8">
        {/* DOCUMENT HEADER CARD */}
        <header className={`${TACTILE_CARD_CLASS} p-4 sm:p-5 md:p-7`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#14532d] dark:text-emerald-400">
              <FileText className="size-3.5 shrink-0" aria-hidden="true" />
              {c.legalEyebrow}
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-800/15 bg-emerald-50/90 px-2.5 py-1 text-[11px] font-semibold text-[#14532d] dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300">
              <Calendar className="size-3 shrink-0" aria-hidden="true" />
              {c.effectiveLine}
            </span>
          </div>

          <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-foreground md:text-3xl">
            {c.heading}
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-muted-foreground md:text-[15px] md:leading-7">
            {c.intro}
          </p>
        </header>

        {/* KEY PRINCIPLES — 3 TACTILE 3D CARDS */}
        <section
          aria-label={c.heading}
          className="grid grid-cols-1 gap-3 md:grid-cols-3"
        >
          {c.principles.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className={`${TACTILE_CARD_CLASS} flex items-start gap-3 p-4 md:flex-col md:gap-2.5 md:p-5`}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-emerald-800/15 bg-emerald-50 text-[#14532d] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:shadow-none">
                  <Icon className="size-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-sm font-extrabold leading-snug text-slate-900 dark:text-foreground">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-muted-foreground">
                    {item.body}
                  </p>
                </div>
              </div>
            );
          })}
        </section>

        {/* COMPACT HORIZONTAL SCROLLABLE CONTENTS RAIL */}
        <nav aria-label={c.topTitle} className="w-full">
          <div
            data-no-tab-swipe="true"
            className="no-scrollbar flex items-center gap-2 overflow-x-auto py-1 md:flex-wrap md:overflow-visible"
          >
            {c.sections.map((section) => (
              <a
                key={section.number}
                href={`#terms-${section.number}`}
                className="press inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-900/[0.08] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-[0_3px_10px_-3px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.95)] transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-800/30 hover:bg-emerald-50/70 hover:text-[#14532d] dark:border-white/10 dark:bg-card dark:text-slate-200 dark:shadow-none dark:hover:border-emerald-400/35 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-300"
              >
                <span className="font-mono text-[10.5px] font-bold text-[#14532d] dark:text-emerald-400">
                  {section.number}
                </span>
                <span>{section.shortLabel}</span>
              </a>
            ))}
          </div>
        </nav>

        {/* NUMBERED LEGAL SECTIONS — FULL-WIDTH TACTILE 3D CARDS */}
        <div className="space-y-3 md:space-y-4">
          {c.sections.map((section) => (
            <section
              key={section.number}
              id={`terms-${section.number}`}
              className={`${TACTILE_CARD_CLASS} scroll-mt-24 p-4 sm:p-5 md:p-6`}
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-emerald-800/15 bg-emerald-50 font-mono text-xs font-extrabold text-[#14532d] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:shadow-none">
                  {section.number}
                </span>
                <h2 className="min-w-0 font-display text-base font-extrabold leading-snug tracking-tight text-slate-900 dark:text-foreground md:text-lg">
                  {section.heading}
                </h2>
              </div>

              <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3 text-sm leading-relaxed text-slate-600 dark:border-white/10 dark:text-muted-foreground md:text-[15px] md:leading-7">
                {section.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>

        {/* GROUNDED DEEP-EMERALD 3D CLOSING CARD */}
        <section className="relative w-full overflow-hidden rounded-2xl border border-emerald-950/20 bg-gradient-to-br from-[#14532d] via-[#114526] to-[#0b2e1b] p-5 text-white shadow-[0_18px_38px_-12px_rgba(20,83,45,0.45),0_6px_16px_-6px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,0.18)] dark:border-emerald-400/20 md:p-7">
          {/* Subtle top specular glass sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/[0.08] to-transparent"
          />

          <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-6">
            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200">
                <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                {c.closingEyebrow}
              </span>

              <h2 className="mt-1.5 font-display text-xl font-extrabold tracking-tight text-white md:text-2xl">
                {c.closingHeading}
              </h2>

              <p className="mt-1.5 text-xs leading-relaxed text-emerald-50/85 md:text-sm">
                {c.closingBody}
              </p>

              <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-emerald-100/80">
                <Mail className="size-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                <a
                  href="mailto:hello.marketmitra@gmail.com"
                  className="underline decoration-emerald-200/40 underline-offset-4 transition-colors hover:text-white"
                >
                  hello.marketmitra@gmail.com
                </a>
              </p>
            </div>

            <Link
              to="/about"
              className="press inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-extrabold text-[#14532d] shadow-[0_6px_16px_-4px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,1)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-emerald-50 dark:bg-emerald-500 dark:text-emerald-950 dark:shadow-none dark:hover:bg-emerald-400 md:h-11 md:px-5 md:text-sm"
            >
              <span>{c.aboutCta}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>
    </Screen>
  );
}
