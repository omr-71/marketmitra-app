import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  ChevronRight,
  CloudSun,
  FileText,
  Handshake,
  Lock,
  Mail,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { Screen, TopBar } from "@/components/app-shell";
import { useLang, type Lang } from "@/lib/i18n";
import {
  buildPageHead,
  buildWebPageJsonLd,
  CONTACT_EMAIL,
  GRIEVANCE_OFFICER_NAME,
  jsonLdScript,
  LEGAL_LAST_UPDATED,
  LEGAL_PUBLISHED_DATE,
  VIONLY_AI_NAME,
} from "@/lib/seo";

const PAGE_TITLE = "Terms & Conditions | MarketMitra";
const PAGE_DESC =
  "Official Terms and Conditions for MarketMitra Agriculture Intelligence covering APMC market prices, net payout transport estimates, farm weather, AI tools (Mitra AI & crop checks), Mitra Link intermediary rules (India IT Rules 2021), DPDP Act 2023 data rights, and grievance redressal.";

const LEGAL_CARD =
  "w-full rounded-2xl border border-slate-200/85 bg-white shadow-[0_6px_18px_-8px_rgba(15,23,42,0.06)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none";

export const Route = createFileRoute("/terms")({
  head: () =>
    buildPageHead({
      title: PAGE_TITLE,
      description: PAGE_DESC,
      path: "/terms",
      scripts: [
        jsonLdScript(
          buildWebPageJsonLd({
            name: "Terms & Conditions — MarketMitra",
            path: "/terms",
            description: PAGE_DESC,
            datePublished: LEGAL_PUBLISHED_DATE,
            dateModified: LEGAL_LAST_UPDATED,
            breadcrumbs: [
              { name: "Home", path: "/" },
              { name: "Terms & Conditions", path: "/terms" },
            ],
          }),
        ),
      ],
    }),
  component: TermsPage,
});

type LegalClause = {
  number: string;
  id: string;
  shortLabel: string;
  heading: string;
  body: readonly string[];
  bullets?: readonly string[];
  linkToPrivacy?: boolean;
  isGrievance?: boolean;
};

type TermsCopy = {
  topBarTitle: string;
  crumbHome: string;
  crumbCurrent: string;
  eyebrow: string;
  heading: string;
  effectiveLabel: string;
  complianceBadge: string;
  intro: string;
  summaryCards: readonly {
    icon: typeof BarChart3;
    title: string;
    body: string;
  }[];
  tocHeading: string;
  sections: readonly LegalClause[];
  privacyLinkLabel: string;
  grievanceOfficerLabel: string;
  grievanceEmailLabel: string;
  grievanceAckLabel: string;
  grievanceAckValue: string;
  grievanceResolveLabel: string;
  grievanceResolveValue: string;
  footerTitle: string;
  footerBody: string;
  aboutCta: string;
  privacyCta: string;
  homeCta: string;
};

const TERMS_COPY: Record<Lang, TermsCopy> = {
  en: {
    topBarTitle: "Terms & Conditions",
    crumbHome: "Home",
    crumbCurrent: "Terms & Conditions",
    eyebrow: "MarketMitra Legal & Platform Terms",
    heading: "Terms & Conditions",
    effectiveLabel: "Effective: 22 Dec 2026",
    complianceBadge: "India IT Rules 2021 · DPDP Act 2023 Ready",
    intro:
      "Welcome to MarketMitra, an agricultural intelligence platform built by viONLY AI for Indian farmers. By opening or using MarketMitra on the web or Android app, you agree to these plain-language Terms & Conditions. Please also read our Privacy Policy to understand how your information is handled.",
    summaryCards: [
      {
        icon: BarChart3,
        title: "Free Informational Platform",
        body: "APMC rates, net payout estimates, weather forecasts, schemes, and Mitra AI are provided free for planning — always verify locally before selling or spraying.",
      },
      {
        icon: Handshake,
        title: "Peer-to-Peer Mitra Link",
        body: "Mitra Link connects nearby farmers and equipment owners directly. MarketMitra is an intermediary board and does not handle payments or guarantees.",
      },
      {
        icon: ShieldCheck,
        title: "Data Rights & Redressal",
        body: "Designed around India's IT Rules 2021 and DPDP Act 2023 principles, with 24-hour grievance acknowledgment and 15-day resolution.",
      },
    ],
    tocHeading: "Jump to section",
    privacyLinkLabel: "Read full Privacy Policy",
    grievanceOfficerLabel: "Grievance Officer",
    grievanceEmailLabel: "Official Grievance Email",
    grievanceAckLabel: "Acknowledgment",
    grievanceAckValue: "Within 24 hours",
    grievanceResolveLabel: "Resolution",
    grievanceResolveValue: "Within 15 days of receipt",
    sections: [
      {
        number: "01",
        id: "overview",
        shortLabel: "Overview",
        heading: "Overview & About MarketMitra",
        body: [
          "MarketMitra (developed and operated under viONLY AI) is a free digital Agriculture Intelligence platform built in India. It brings together published APMC market prices, net-payout transport calculators, localized farm weather guidance, AI-assisted crop health checks, Mitra AI voice/chat help, Mitra Link local farm-resource sharing, and summaries of government agricultural schemes.",
          "MarketMitra is strictly an informational and discovery platform. We are not a market commission agent, commodity broker, financial advisor, licensed agronomist, insurer, or equipment rental operator.",
        ],
      },
      {
        number: "02",
        id: "eligibility",
        shortLabel: "Eligibility",
        heading: "Eligibility & Account Rules",
        body: [
          "You may browse public pages without signing in. Creating an account lets you save preferred crops, location, disease check history, feedback replies, and Mitra Link listings.",
          "You agree to provide accurate phone, district, and profile details and to keep your account credentials and device secure. You are responsible for activity carried out through your signed-in account.",
          "In line with India's Digital Personal Data Protection (DPDP) Act, 2023 principles, users under 18 years of age should only create accounts or share personal data with verifiable parental or guardian consent and supervision.",
        ],
      },
      {
        number: "03",
        id: "market-prices",
        shortLabel: "Market Prices",
        heading: "APMC Market Prices, Transport & Profit Estimates",
        body: [
          "Market minimum, modal, and maximum rates shown in MarketMitra are sourced from publicly available official market reporting feeds such as AGMARKNET and state APMC reporting committees.",
          "Auction prices change rapidly by quality grade, moisture, variety, lot size, and daily arrival volume. Transport fuel costs, road distances, mileage, and APMC market commission fees in our Net-in-Hand calculator are estimates for planning only.",
          "MarketMitra does not guarantee that you will receive any displayed price or net return at a market yard. Always confirm live auction rates and market fees directly with the APMC committee or buyer before dispatching produce.",
        ],
      },
      {
        number: "04",
        id: "weather",
        shortLabel: "Weather",
        heading: "Weather Forecasts & Farming Advisories",
        body: [
          "Local temperature, rain probability, humidity, wind gusts, sea-level pressure, UV index, and 7-day outlooks are derived from regional meteorological models including Open-Meteo (with MET Norway fallback).",
          "Automated farming windows, irrigation tips, and harvest suggestions are rule-based guidance generated from forecast values. Micro-climate conditions vary across villages and plots — verify sky, soil, and wind conditions locally before spraying, harvesting, or transporting produce.",
        ],
      },
      {
        number: "05",
        id: "ai-disclaimer",
        shortLabel: "AI Tools",
        heading: "AI Tools Disclaimer (Mitra AI, Crop Diagnosis & Price Forecast)",
        body: [
          "MarketMitra provides automated AI-assisted features including Mitra AI chat/voice guidance, photo-based crop disease checks, and 3–7 day market price outlooks.",
          "Automated AI models can make mistakes, misread blurry or poorly lit crop photos, or miss local pests, nutrient deficiencies, and sudden policy/supply shocks.",
          "AI responses are strictly informational and are NOT a substitute for certified agronomists, Krishi Vigyan Kendra (KVK) experts, state agriculture officers, approved pesticide product labels, or licensed financial advisors. Always read chemical safety labels and dosage instructions before applying any crop treatment.",
        ],
      },
      {
        number: "06",
        id: "mitra-link",
        shortLabel: "Mitra Link",
        heading: "Mitra Link — User Listings & Intermediary Rules (IT Rules, 2021)",
        body: [
          "Mitra Link is a peer-to-peer local discovery board where farmers can post equipment availability (tractors, sprayers, rotavators, harvesters, transport) or submit service requests.",
          "MarketMitra acts solely as a neutral intermediary under the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021. We do not verify machinery ownership, inspect equipment safety, hold or process payments, or guarantee performance between users. All rates, timing, safety, and payments are agreed directly between farmers.",
          "Under Rule 3(1)(b) of the IT Rules, 2021, you must NOT post, upload, or share any content that:",
        ],
        bullets: [
          "Is fraudulent, misleading, deceptive, spam, or impersonates another person or APMC official;",
          "Infringes copyright, trademark, privacy, or other legal rights of any third party;",
          "Is obscene, defamatory, hateful, harassing, abusive, or harms minors;",
          "Promotes illegal activity, banned chemicals, malware, or violates any Indian law.",
        ],
      },
      {
        number: "07",
        id: "privacy-dpdp",
        shortLabel: "Data & DPDP",
        heading: "Data Protection, Privacy & User Rights (DPDP Act 2023 & Rules 2025 Ready)",
        body: [
          "We collect only the personal data needed to operate MarketMitra features you choose to use — such as phone OTP authentication, district/location preferences, saved crops, leaf photos uploaded for diagnosis, Mitra Link listing details you publish, and Firebase Cloud Messaging (FCM) push tokens when alerts are enabled.",
          "We apply purpose limitation and never sell your personal information to data brokers. Security and diagnostic logs may be retained for up to 1 year (or longer if required by applicable Indian law) to protect accounts and prevent abuse.",
          "Aligned with India's Digital Personal Data Protection (DPDP) Act, 2023 and DPDP Rules, 2025 principles, you have the right to withdraw consent, access and correct your profile data, and request erasure/account deletion at any time via Settings or by emailing hello.marketmitra@gmail.com.",
        ],
        linkToPrivacy: true,
      },
      {
        number: "08",
        id: "ip-acceptable-use",
        shortLabel: "IP & Use",
        heading: "Intellectual Property & Acceptable Use",
        body: [
          "The MarketMitra brand name, logo, interface design, custom icons, software code, and curated content are protected intellectual property of MarketMitra / viONLY AI. Official government market data and third-party weather feeds remain the property of their respective providers.",
          "You may use MarketMitra for personal agricultural planning and lawful community sharing. You must not scrape, bulk-harvest, clone, resell, reverse-engineer, bypass security controls, or disrupt our servers or APIs.",
        ],
      },
      {
        number: "09",
        id: "liability",
        shortLabel: "Liability",
        heading: "Limitation of Liability & Platform Availability",
        body: [
          "MarketMitra is provided on an “as is” and “as available” basis. Third-party APMC feeds, weather APIs, telecom networks, or AI gateways may experience delays, gaps, or temporary downtime.",
          "To the maximum extent permitted by applicable Indian law, MarketMitra and viONLY AI shall not be liable for any direct, indirect, incidental, or consequential agricultural, trading, crop-loss, or rental-dispute damages arising from reliance on estimates, forecasts, AI outputs, or peer-to-peer Mitra Link arrangements.",
        ],
      },
      {
        number: "10",
        id: "grievance",
        shortLabel: "Grievance",
        heading: "Grievance Redressal Mechanism (IT Rules, 2021 Rule 3(2))",
        body: [
          "If you have any complaint regarding platform content, Mitra Link listings, account access, privacy, or suspected misuse, please write to our designated Grievance Officer. Include your registered email/district (never share passwords or OTPs) and clear details of the issue.",
        ],
        isGrievance: true,
      },
      {
        number: "11",
        id: "governing-law",
        shortLabel: "Law & Updates",
        heading: "Changes, Annual Notice & Governing Law",
        body: [
          "We may update these Terms as MarketMitra adds features or as Indian digital regulations evolve. When material updates are made, we update the effective date at the top of this page and follow periodic user-notice practices consistent with Indian intermediary rules. Continued use after an update means you accept the revised Terms.",
          "These Terms & Conditions are governed by and construed in accordance with the laws of India. Any disputes arising out of or relating to MarketMitra shall be subject to the exclusive jurisdiction of the competent courts in Maharashtra, India.",
        ],
      },
    ],
    footerTitle: "Clear terms, built for Indian farmers.",
    footerBody:
      "Have a question about these Terms, privacy, or a listing? Reach our team anytime at hello.marketmitra@gmail.com.",
    aboutCta: "About MarketMitra",
    privacyCta: "Privacy Policy",
    homeCta: "Back to Home",
  },
  mr: {
    topBarTitle: "अटी आणि शर्ती",
    crumbHome: "मुख्यपृष्ठ",
    crumbCurrent: "अटी आणि शर्ती",
    eyebrow: "MarketMitra कायदेशीर व वापर अटी",
    heading: "अटी आणि शर्ती",
    effectiveLabel: "लागू दिनांक: 22 डिसेंबर 2026",
    complianceBadge: "भारत IT Rules 2021 · DPDP Act 2023 सुसंगत",
    intro:
      "viONLY AI ने भारतीय शेतकऱ्यांसाठी बनवलेल्या MarketMitra कृषी व्यासपीठावर आपले स्वागत आहे. वेब किंवा Android अ‍ॅप वापरताना तुम्ही या सोप्या व पारदर्शक अटी व शर्तींना सहमती देता. तुमची माहिती कशी जतन केली जाते हे समजून घेण्यासाठी कृपया आमचे गोपनीयता धोरणही वाचा.",
    summaryCards: [
      {
        icon: BarChart3,
        title: "मोफत माहिती व्यासपीठ",
        body: "बाजारभाव, वाहतूक खर्च अंदाज, हवामान, योजना व Mitra AI हे फक्त नियोजनासाठी आहेत — विक्री किंवा फवारणीपूर्वी स्थानिक खात्री नक्की करा.",
      },
      {
        icon: Handshake,
        title: "शेतकरी-ते-शेतकरी Mitra Link",
        body: "Mitra Link जवळच्या शेतकऱ्यांना व यंत्रमालकांना जोडतो. MarketMitra फक्त मध्यस्थ व्यासपीठ आहे — पैसे किंवा यंत्राची हमी आम्ही घेत नाही.",
      },
      {
        icon: ShieldCheck,
        title: "डेटा हक्क व तक्रार निवारण",
        body: "भारताच्या IT Rules 2021 व DPDP Act 2023 तत्त्वांनुसार रचलेले — तक्रारीची पोच 24 तासांत व निवारण 15 दिवसांत.",
      },
    ],
    tocHeading: "विभागावर जा",
    privacyLinkLabel: "संपूर्ण गोपनीयता धोरण वाचा",
    grievanceOfficerLabel: "तक्रार निवारण अधिकारी",
    grievanceEmailLabel: "अधिकृत तक्रार ईमेल",
    grievanceAckLabel: "तक्रार पोच",
    grievanceAckValue: "24 तासांच्या आत",
    grievanceResolveLabel: "निवारण कालावधी",
    grievanceResolveValue: "प्राप्तीपासून 15 दिवसांच्या आत",
    sections: [
      {
        number: "01",
        id: "overview",
        shortLabel: "ओळख",
        heading: "ओळख आणि MarketMitra बद्दल",
        body: [
          "MarketMitra (viONLY AI द्वारे विकसित व संचालित) हे भारतीय शेतकऱ्यांसाठी मोफत डिजिटल कृषी माहिती व्यासपीठ आहे. यात अधिकृत APMC बाजारभाव, वाहतूक व नफा अंदाज, स्थानिक हवामान, AI पीक रोग तपासणी, Mitra AI सहाय्यक, Mitra Link शेती साधने शेअरिंग आणि शासकीय योजनांची माहिती एकाच ठिकाणी मिळते.",
          "MarketMitra हे केवळ माहिती व संपर्क व्यासपीठ आहे. आम्ही अडते, दलाल, आर्थिक सल्लागार, प्रमाणित कृषी तज्ज्ञ किंवा भाडेतत्त्वावर यंत्रे देणारी कंपनी नाही.",
        ],
      },
      {
        number: "02",
        id: "eligibility",
        shortLabel: "पात्रता व खाते",
        heading: "पात्रता आणि खात्याचे नियम",
        body: [
          "सार्वजनिक माहिती तुम्ही लॉगिन न करता पाहू शकता. खाते तयार केल्यास तुमची पिके, जिल्हा, पीक तपासणी इतिहास, अभिप्राय आणि Mitra Link पोस्ट सेव्ह राहतात.",
          "तुम्ही अचूक फोन नंबर, जिल्हा व प्रोफाइल माहिती देण्यास आणि तुमचे खाते व डिव्हाइस सुरक्षित ठेवण्यास सहमत आहात.",
          "भारताच्या DPDP Act 2023 च्या तत्त्वांनुसार 18 वर्षांखालील वापरकर्त्यांनी पालकांच्या संमती व मार्गदर्शनाखालीच खाते किंवा वैयक्तिक माहिती वापरावी.",
        ],
      },
      {
        number: "03",
        id: "mandi-prices",
        shortLabel: "बाजारभाव",
        heading: "APMC बाजारभाव, वाहतूक आणि नफा अंदाज",
        body: [
          "MarketMitra मधील किमान, सर्वसाधारण व कमाल भाव AGMARKNET व अधिकृत APMC बाजार समित्यांच्या सार्वजनिक डेटावरून दाखवले जातात.",
          "लिलावाचे प्रत्यक्ष भाव मालाचा दर्जा, ओलावा, वाण आणि आवकेनुसार बदलतात. हातात येणारी रक्कम, अंतर, इंधन खर्च व बाजार शुल्क हे केवळ नियोजनाचे अंदाज आहेत.",
          "कोणत्याही बाजार समितीत तोच ठराविक भाव मिळेल याची हमी MarketMitra देत नाही. माल पाठवण्यापूर्वी प्रत्यक्ष बाजारभाव व शुल्क बाजार समितीत खात्री करून घ्या.",
        ],
      },
      {
        number: "04",
        id: "weather",
        shortLabel: "हवामान",
        heading: "हवामान अंदाज आणि शेती सल्ला",
        body: [
          "तापमान, पावसाची शक्यता, आर्द्रता, वाऱ्याचा झोत, समुद्रसपाटीचा दाब, UV व 7 दिवसांचा अंदाज Open-Meteo (व MET Norway बॅकअप) या प्रादेशिक हवामान मॉडेलवरून दिला जातो.",
          "फवारणी, पाणी देणे किंवा कापणीचा सल्ला स्वयंचलित नियमांवर आधारित असतो. गावोगावी प्रत्यक्ष हवामान वेगळे असू शकते — शेतातील कामापूर्वी स्थानिक परिस्थिती स्वतः तपासा.",
        ],
      },
      {
        number: "05",
        id: "ai-disclaimer",
        shortLabel: "AI सूचना",
        heading: "AI साधनांबद्दल महत्त्वाची सूचना (Mitra AI, पीक तपासणी व भाव अंदाज)",
        body: [
          "Mitra AI संवाद/आवाज मदत, फोटोवरून पीक रोग तपासणी आणि 3–7 दिवसांचा भाव अंदाज ही स्वयंचलित AI साधने आहेत.",
          "AI प्रणालीकडून चुका होऊ शकतात, धूसर फोटो चुकीचा ओळखला जाऊ शकतो किंवा स्थानिक कीड, अन्नद्रव्याची कमतरता व अचानक बदलणारी बाजार स्थिती लक्षात न येण्याची शक्यता असते.",
          "AI सल्ला हा प्रमाणित कृषी तज्ज्ञ, कृषी विज्ञान केंद्र (KVK), कृषी अधिकारी किंवा औषधाच्या लेबलवरील सूचनांचा पर्याय नाही. कोणतीही फवारणी करण्यापूर्वी औषधाचे लेबल व तज्ज्ञांचा सल्ला अवश्य घ्या.",
        ],
      },
      {
        number: "06",
        id: "mitra-link",
        shortLabel: "Mitra Link",
        heading: "Mitra Link — वापरकर्ता पोस्ट व मध्यस्थ नियम (IT Rules, 2021)",
        body: [
          "Mitra Link हे जवळच्या शेतकऱ्यांना ट्रॅक्टर, फवारणी यंत्र, रोटाव्हेटर किंवा वाहतुकीसाठी एकमेकांशी जोडणारे व्यासपीठ आहे.",
          "भारत सरकारच्या IT Rules, 2021 अंतर्गत MarketMitra केवळ एक तटस्थ मध्यस्थ (Intermediary) म्हणून कार्य करते. आम्ही यंत्राची मालकी, सुरक्षितता, दर किंवा आर्थिक व्यवहारांची हमी घेत नाही. भाडे, वेळ आणि पैसे थेट दोन्ही पक्षांनी ठरवावेत.",
          "IT Rules, 2021 नियम 3(1)(b) नुसार तुम्ही पुढील प्रकारचा मजकूर पोस्ट करू नये:",
        ],
        bullets: [
          "फसवे, खोटे, स्पॅम किंवा दुसऱ्या व्यक्तीची / बाजार समितीची खोटी ओळख सांगणारे मजकूर;",
          "इतरांचे कॉपीराइट, ट्रेडमार्क किंवा गोपनीयतेचे उल्लंघन करणारी माहिती;",
          "अश्लील, बदनामीकारक, द्वेषपूर्ण, त्रासदायक किंवा लहान मुलांना हानी पोहोचवणारा मजकूर;",
          "बेकायदेशीर कृत्ये, बंदी असलेली औषधे, मालवेअर किंवा भारतीय कायद्याचे उल्लंघन करणारी माहिती.",
        ],
      },
      {
        number: "07",
        id: "privacy-dpdp",
        shortLabel: "डेटा व DPDP",
        heading: "डेटा संरक्षण, गोपनीयता व वापरकर्ता हक्क (DPDP Act 2023 व Rules 2025)",
        body: [
          "आम्ही फक्त तुम्ही वापरत असलेल्या सुविधांसाठी आवश्यक माहितीच गोळा करतो — जसे की फोन OTP लॉगिन, जिल्हा/स्थान निवड, निवडलेली पिके, रोग तपासणीसाठी अपलोड केलेले पानांचे फोटो, Mitra Link वर प्रकाशित पोस्ट आणि सूचना चालू असल्यास FCM पुश टोकन.",
          "आम्ही तुमचा वैयक्तिक डेटा कधीही विकत नाही. खात्याच्या सुरक्षिततेसाठी व गैरवापर रोखण्यासाठी सुरक्षा लॉग जास्तीत जास्त 1 वर्ष (किंवा कायद्यानुसार आवश्यक कालावधी) ठेवले जाऊ शकतात.",
          "DPDP Act 2023 च्या तत्त्वांनुसार तुम्हाला संमती मागे घेण्याचा, तुमचा डेटा पाहण्याचा व दुरुस्त करण्याचा, तसेच खाते व डेटा कायमचा हटवण्याची विनंती करण्याचा पूर्ण हक्क आहे.",
        ],
        linkToPrivacy: true,
      },
      {
        number: "08",
        id: "ip-acceptable-use",
        shortLabel: "हक्क व वापर",
        heading: "बौद्धिक संपदा आणि योग्य वापर",
        body: [
          "MarketMitra चे नाव, लोगो, डिझाइन, आयकॉन आणि सॉफ्टवेअर हे MarketMitra / viONLY AI चे कायदेशीर हक्क आहेत. अधिकृत बाजारभाव व हवामान डेटा त्यांच्या मूळ स्रोतांचा राहतो.",
          "तुम्ही वैयक्तिक शेती नियोजनासाठी अ‍ॅप वापरू शकता. परवानगीशिवाय डेटा स्क्रॅपिंग, क्लोनिंग, रिव्हर्स-इंजिनिअरिंग किंवा सुरक्षा यंत्रणा तोडण्यास सक्त मनाई आहे.",
        ],
      },
      {
        number: "09",
        id: "liability",
        shortLabel: "जबाबदारी",
        heading: "जबाबदारीची मर्यादा आणि सेवा उपलब्धता",
        body: [
          "ही सेवा उपलब्धतेनुसार (“as is”) दिली जाते. बाह्य बाजारभाव फीड, हवामान सर्व्हर, नेटवर्क किंवा AI सेवांमध्ये तात्पुरता व्यत्यय येऊ शकतो.",
          "भारतीय कायद्यानुसार अनुमत मर्यादेपर्यंत, भाव अंदाज, हवामान माहिती, AI सल्ला किंवा Mitra Link मधील खाजगी व्यवहारातून होणाऱ्या कोणत्याही प्रत्यक्ष किंवा अप्रत्यक्ष नुकसानीस MarketMitra व viONLY AI जबाबदार राहणार नाहीत.",
        ],
      },
      {
        number: "10",
        id: "grievance",
        shortLabel: "तक्रार निवारण",
        heading: "तक्रार निवारण यंत्रणा (IT Rules, 2021 नियम 3(2))",
        body: [
          "अ‍ॅपमधील मजकूर, Mitra Link पोस्ट, खाते, गोपनीयता किंवा गैरवापराबाबत कोणतीही तक्रार असल्यास आमच्या तक्रार निवारण अधिकाऱ्याला ईमेल करा. कृपया ईमेलमध्ये तुमचा जिल्हा व तक्रारीचा तपशील द्या (पासवर्ड किंवा OTP कधीही पाठवू नका).",
        ],
        isGrievance: true,
      },
      {
        number: "11",
        id: "governing-law",
        shortLabel: "कायदा व बदल",
        heading: "अटींमधील बदल, वार्षिक सूचना आणि लागू कायदा",
        body: [
          "नवीन सुविधा जोडताना किंवा कायदेशीर बदलांनुसार या अटी अद्ययावत केल्या जाऊ शकतात. बदल झाल्यावर वरील लागू दिनांक अद्ययावत केला जाईल व नियमानुसार वापरकर्त्यांना वेळोवेळी कळवले जाईल.",
          "या अटी आणि शर्ती भारताच्या कायद्यांनुसार लागू होतील. MarketMitra शी संबंधित कोणत्याही वादाचे न्यायक्षेत्र महाराष्ट्र, भारत येथील सक्षम न्यायालयांच्या अखत्यारीत राहील.",
        ],
      },
    ],
    footerTitle: "भारतीय शेतकऱ्यांसाठी स्पष्ट व पारदर्शक अटी.",
    footerBody:
      "अटी, गोपनीयता किंवा कोणत्याही पोस्टबद्दल प्रश्न असल्यास hello.marketmitra@gmail.com वर संपर्क साधा.",
    aboutCta: "MarketMitra बद्दल",
    privacyCta: "गोपनीयता धोरण",
    homeCta: "मुख्यपृष्ठावर जा",
  },
  hi: {
    topBarTitle: "नियम और शर्तें",
    crumbHome: "होम",
    crumbCurrent: "नियम और शर्तें",
    eyebrow: "MarketMitra कानूनी एवं उपयोग की शर्तें",
    heading: "नियम और शर्तें",
    effectiveLabel: "प्रभावी तिथि: 22 दिसंबर 2026",
    complianceBadge: "भारत IT Rules 2021 · DPDP Act 2023 अनुरूप",
    intro:
      "viONLY AI द्वारा भारतीय किसानों के लिए बनाए गए MarketMitra कृषि मंच पर आपका स्वागत है। वेब या Android ऐप का उपयोग करके आप इन सरल और पारदर्शी नियम व शर्तों से सहमत होते हैं। आपका डेटा कैसे सुरक्षित रखा जाता है, यह जानने के लिए हमारी गोपनीयता नीति भी पढ़ें।",
    summaryCards: [
      {
        icon: BarChart3,
        title: "निःशुल्क जानकारी मंच",
        body: "APMC मंडी भाव, ढुलाई-मुनाफा अनुमान, मौसम, योजनाएँ और Mitra AI योजना बनाने के लिए हैं — बिक्री या छिड़काव से पहले स्थानीय पुष्टि ज़रूर करें।",
      },
      {
        icon: Handshake,
        title: "किसान-से-किसान Mitra Link",
        body: "Mitra Link आसपास के किसानों और मशीन मालिकों को जोड़ता है। MarketMitra केवल मध्यस्थ मंच है — भुगतान या मशीन की गारंटी हम नहीं देते।",
      },
      {
        icon: ShieldCheck,
        title: "डेटा अधिकार और शिकायत निवारण",
        body: "भारत के IT Rules 2021 और DPDP Act 2023 सिद्धांतों पर आधारित — शिकायत की पावती 24 घंटे में और समाधान 15 दिनों में।",
      },
    ],
    tocHeading: "सीधे सेक्शन पर जाएँ",
    privacyLinkLabel: "पूरी गोपनीयता नीति पढ़ें",
    grievanceOfficerLabel: "शिकायत अधिकारी",
    grievanceEmailLabel: "आधिकारिक शिकायत ईमेल",
    grievanceAckLabel: "पावती समय",
    grievanceAckValue: "24 घंटे के भीतर",
    grievanceResolveLabel: "समाधान समय",
    grievanceResolveValue: "प्राप्ति के 15 दिनों के भीतर",
    sections: [
      {
        number: "01",
        id: "overview",
        shortLabel: "परिचय",
        heading: "परिचय और MarketMitra के बारे में",
        body: [
          "MarketMitra (viONLY AI द्वारा निर्मित एवं संचालित) भारत में किसानों के लिए एक निःशुल्क डिजिटल कृषि सूचना मंच है। यह प्रकाशित APMC मंडी भाव, ढुलाई व शुद्ध आय अनुमान, स्थानीय मौसम, AI फसल रोग जाँच, Mitra AI सहायक, Mitra Link कृषि संसाधन साझाकरण और सरकारी योजनाओं की जानकारी एक जगह देता है।",
          "MarketMitra केवल सूचना और संपर्क मंच है। हम मंडी आढ़ती, ब्रोकर, वित्तीय सलाहकार, प्रमाणित कृषि वैज्ञानिक या मशीन किराए पर देने वाली कंपनी नहीं हैं।",
        ],
      },
      {
        number: "02",
        id: "eligibility",
        shortLabel: "पात्रता व खाता",
        heading: "पात्रता और खाते के नियम",
        body: [
          "आप बिना लॉगिन किए सार्वजनिक पृष्ठ देख सकते हैं। खाता बनाने पर आपकी फसलें, ज़िला, फसल जाँच इतिहास, फ़ीडबैक और Mitra Link पोस्ट सहेजी रहती हैं।",
          "आप सही फ़ोन नंबर, ज़िला व प्रोफ़ाइल जानकारी देने और अपने खाते व डिवाइस को सुरक्षित रखने के लिए सहमत हैं।",
          "भारत के DPDP Act 2023 के सिद्धांतों के अनुसार 18 वर्ष से कम उम्र के उपयोगकर्ताओं को केवल माता-पिता या अभिभावक की सहमति और देखरेख में ही खाता या व्यक्तिगत डेटा साझा करना चाहिए।",
        ],
      },
      {
        number: "03",
        id: "mandi-prices",
        shortLabel: "मंडी भाव",
        heading: "APMC मंडी भाव, ढुलाई और मुनाफ़ा अनुमान",
        body: [
          "MarketMitra पर दिखाए जाने वाले न्यूनतम, मॉडल और अधिकतम भाव AGMARKNET व राज्य APMC समितियों की सार्वजनिक रिपोर्ट से लिए जाते हैं।",
          "नीलामी के असली भाव फसल की गुणवत्ता, नमी, किस्म और दैनिक आवक के अनुसार बदलते रहते हैं। किराया, दूरी और मंडी शुल्क का हिसाब केवल योजना बनाने का अनुमान है।",
          "MarketMitra किसी भी मंडी में वही भाव मिलने की गारंटी नहीं देता। माल भेजने से पहले मंडी समिति या खरीदार से ताज़ा भाव और शुल्क की पुष्टि ज़रूर करें।",
        ],
      },
      {
        number: "04",
        id: "weather",
        shortLabel: "मौसम",
        heading: "मौसम पूर्वानुमान और खेती की सलाह",
        body: [
          "तापमान, बारिश के आसार, नमी, हवा के झोंके, समुद्र-तल दबाव, UV और 7 दिन का अनुमान Open-Meteo (व MET Norway बैकअप) के क्षेत्रीय मॉडल से दिया जाता है।",
          "खेती के समय, सिंचाई और कटाई की सलाह स्वचालित नियमों पर आधारित होती है। गाँव-गाँव में मौसम अलग हो सकता है — छिड़काव या कटाई से पहले स्थानीय स्थिति खुद जाँचें।",
        ],
      },
      {
        number: "05",
        id: "ai-disclaimer",
        shortLabel: "AI सूचना",
        heading: "AI सुविधाओं का अस्वीकरण (Mitra AI, फसल जाँच और भाव अनुमान)",
        body: [
          "Mitra AI चैट/आवाज़ सहायता, फ़ोटो से फसल रोग जाँच और 3–7 दिन का भाव अनुमान स्वचालित AI तकनीक पर आधारित हैं।",
          "AI मॉडल से गलती हो सकती है, धुंधली फ़ोटो गलत पढ़ी जा सकती है या स्थानीय कीट, पोषक तत्वों की कमी और अचानक बाज़ार बदलाव छूट सकते हैं।",
          "AI जवाब केवल जानकारी के लिए हैं और प्रमाणित कृषि विशेषज्ञ, कृषि विज्ञान केंद्र (KVK), कृषि अधिकारी, दवा के लेबल या वित्तीय सलाहकार का विकल्प नहीं हैं। किसी भी दवा के उपयोग से पहले लेबल और विशेषज्ञ सलाह ज़रूर लें।",
        ],
      },
      {
        number: "06",
        id: "mitra-link",
        shortLabel: "Mitra Link",
        heading: "Mitra Link — उपयोगकर्ता पोस्ट व मध्यस्थ नियम (IT Rules, 2021)",
        body: [
          "Mitra Link आसपास के किसानों को ट्रैक्टर, स्प्रेयर, रोटावेटर या ढुलाई के लिए आपस में जोड़ने वाला बोर्ड है।",
          "भारत के IT Rules, 2021 के अंतर्गत MarketMitra केवल एक तटस्थ मध्यस्थ (Intermediary) है। हम मशीन के स्वामित्व, सुरक्षा, किराए या भुगतान की गारंटी नहीं देते। सभी शर्तें और भुगतान दोनों पक्ष आपस में तय करें।",
          "IT Rules, 2021 नियम 3(1)(b) के तहत आप निम्नलिखित सामग्री पोस्ट नहीं कर सकते:",
        ],
        bullets: [
          "धोखाधड़ी, भ्रामक, स्पैम या किसी अन्य व्यक्ति / मंडी अधिकारी की झूठी पहचान वाली पोस्ट;",
          "किसी तीसरे पक्ष के कॉपीराइट, ट्रेडमार्क या निजता का उल्लंघन करने वाली सामग्री;",
          "अश्लील, मानहानिकारक, नफ़रत फैलाने वाली, परेशान करने वाली या बच्चों को नुकसान पहुँचाने वाली सामग्री;",
          "गैर-कानूनी गतिविधि, प्रतिबंधित रसायन, मैलवेयर या भारतीय कानून का उल्लंघन करने वाली पोस्ट।",
        ],
      },
      {
        number: "07",
        id: "privacy-dpdp",
        shortLabel: "डेटा व DPDP",
        heading: "डेटा सुरक्षा, निजता और उपयोगकर्ता अधिकार (DPDP Act 2023 व Rules 2025)",
        body: [
          "हम केवल वही जानकारी एकत्र करते हैं जो आपकी चुनी हुई सेवाओं के लिए ज़रूरी है — जैसे फ़ोन OTP लॉगिन, ज़िला/स्थान पसंद, चुनी हुई फसलें, रोग जाँच के लिए अपलोड की गई पत्ते की फ़ोटो, Mitra Link पर प्रकाशित लिस्टिंग और अलर्ट चालू होने पर FCM पुश टोकन।",
          "हम आपका व्यक्तिगत डेटा कभी नहीं बेचते। खाते की सुरक्षा और दुरुपयोग रोकने के लिए सुरक्षा लॉग 1 वर्ष तक (या भारतीय कानून के अनुसार आवश्यक अवधि) रखे जा सकते हैं।",
          "DPDP Act 2023 के सिद्धांतों के अनुरूप आपको सहमति वापस लेने, अपना डेटा देखने व सुधारने तथा खाता व डेटा हटाने का अनुरोध करने का पूरा अधिकार है।",
        ],
        linkToPrivacy: true,
      },
      {
        number: "08",
        id: "ip-acceptable-use",
        shortLabel: "बौद्धिक संपदा",
        heading: "बौद्धिक संपदा और स्वीकार्य उपयोग",
        body: [
          "MarketMitra का नाम, लोगो, डिज़ाइन, आइकन और सॉफ़्टवेयर MarketMitra / viONLY AI की संरक्षित संपत्ति हैं। सरकारी मंडी डेटा और मौसम फ़ीड उनके मूल प्रदाताओं की संपत्ति रहते हैं।",
          "आप व्यक्तिगत कृषि योजना के लिए ऐप का उपयोग कर सकते हैं। बिना अनुमति स्क्रैपिंग, क्लोनिंग, रिवर्स-इंजीनियरिंग या सुरक्षा प्रणाली से छेड़छाड़ सख़्त मना है।",
        ],
      },
      {
        number: "09",
        id: "liability",
        shortLabel: "दायित्व सीमा",
        heading: "दायित्व की सीमा और सेवा उपलब्धता",
        body: [
          "MarketMitra “जैसा है” और “उपलब्धता के आधार पर” प्रदान किया जाता है। बाहरी मंडी फ़ीड, मौसम API, नेटवर्क या AI सेवाओं में अस्थायी बाधा आ सकती है।",
          "भारतीय कानून द्वारा अनुमत अधिकतम सीमा तक, भाव अनुमान, मौसम, AI सलाह या Mitra Link के निजी लेन-देन से होने वाले किसी भी प्रत्यक्ष या अप्रत्यक्ष नुकसान के लिए MarketMitra और viONLY AI उत्तरदायी नहीं होंगे।",
        ],
      },
      {
        number: "10",
        id: "grievance",
        shortLabel: "शिकायत निवारण",
        heading: "शिकायत निवारण तंत्र (IT Rules, 2021 नियम 3(2))",
        body: [
          "सामग्री, Mitra Link लिस्टिंग, खाता, निजता या दुरुपयोग से जुड़ी किसी भी शिकायत के लिए हमारे नामित शिकायत अधिकारी को ईमेल करें। कृपया अपना ज़िला व समस्या का स्पष्ट विवरण लिखें (पासवर्ड या OTP कभी साझा न करें)।",
        ],
        isGrievance: true,
      },
      {
        number: "11",
        id: "governing-law",
        shortLabel: "कानून व अपडेट",
        heading: "बदलाव, वार्षिक सूचना और लागू कानून",
        body: [
          "नई सुविधाएँ जुड़ने या भारतीय डिजिटल नियमों के अनुसार इन शर्तों को अपडेट किया जा सकता है। अपडेट होने पर ऊपर दी गई प्रभावी तिथि बदली जाएगी और नियमानुसार समय-समय पर सूचना दी जाएगी।",
          "ये नियम और शर्तें भारत के कानूनों द्वारा शासित होंगी। MarketMitra से जुड़े किसी भी विवाद का विशेष न्यायक्षेत्र महाराष्ट्र, भारत के सक्षम न्यायालयों के अधीन होगा।",
        ],
      },
    ],
    footerTitle: "भारतीय किसानों के लिए साफ़ और पारदर्शी शर्तें।",
    footerBody:
      "इन शर्तों, गोपनीयता या किसी पोस्ट से जुड़े सवाल के लिए hello.marketmitra@gmail.com पर लिखें।",
    aboutCta: "MarketMitra के बारे में",
    privacyCta: "गोपनीयता नीति",
    homeCta: "होम पर जाएँ",
  },
};

function TermsPage() {
  const { lang, setLang } = useLang();
  const c = TERMS_COPY[lang];

  return (
    <Screen className="!px-3 sm:!px-6 lg:!px-4">
      <TopBar title={c.topBarTitle} back="/settings" />

      <main className="mx-auto w-full max-w-4xl space-y-5 pb-10 pt-3 md:space-y-6 md:pb-14 md:pt-6">
        {/* Visible Semantic Breadcrumb Navigation */}
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-medium text-muted-foreground"
        >
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link
                to="/"
                className="transition-colors hover:text-foreground hover:underline underline-offset-4"
              >
                {c.crumbHome}
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="size-3.5 opacity-60" />
            </li>
            <li aria-current="page" className="font-semibold text-foreground">
              {c.crumbCurrent}
            </li>
          </ol>

          <div
            className="inline-flex items-center rounded-full border border-border/70 bg-white p-0.5 dark:border-white/10 dark:bg-[#141A17]"
            role="group"
            aria-label="Language"
          >
            {(
              [
                ["en", "EN"],
                ["mr", "मराठी"],
                ["hi", "हिंदी"],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                  lang === code
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </nav>

        {/* AUTHORITATIVE DOCUMENT HERO (Single H1 + Effective Date + Compliance Badge) */}
        <header className={`${LEGAL_CARD} p-5 sm:p-6 md:p-8`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-primary dark:text-[#34D399]">
              <FileText className="size-3.5 shrink-0" aria-hidden="true" />
              {c.eyebrow}
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-800/15 bg-emerald-50/90 px-2.5 py-1 text-[11px] font-semibold text-[#14532d] dark:border-[#22C55E]/25 dark:bg-[#10261B] dark:text-[#34D399]">
              <Calendar className="size-3 shrink-0" aria-hidden="true" />
              {c.effectiveLabel}
            </span>
          </div>

          <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl md:text-4xl">
            {c.heading}
          </h1>

          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/60 px-2.5 py-0.5 font-medium text-muted-foreground dark:border-white/10 dark:bg-[#1C2420] dark:text-[#9AA8A0]">
              <Scale
                className="size-3 shrink-0 text-primary dark:text-[#34D399]"
                aria-hidden="true"
              />
              {c.complianceBadge}
            </span>
            <Link
              to="/privacy"
              className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/8 px-2.5 py-0.5 font-semibold text-primary transition-colors hover:bg-primary/14 dark:border-[#22C55E]/30 dark:bg-[#10261B] dark:text-[#34D399]"
            >
              <Lock className="size-3 shrink-0" aria-hidden="true" />
              {c.privacyCta}
            </Link>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-muted-foreground md:text-[15px] md:leading-7">
            {c.intro}
          </p>
        </header>

        {/* EXECUTIVE SUMMARY CARDS */}
        <section aria-label={c.heading} className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {c.summaryCards.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className={`${LEGAL_CARD} flex items-start gap-3 p-4 md:flex-col md:gap-2.5 md:p-5`}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-emerald-800/15 bg-emerald-50 text-[#14532d] dark:border-[#22C55E]/25 dark:bg-[#10261B] dark:text-[#34D399]">
                  <Icon className="size-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-sm font-extrabold leading-snug text-foreground">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.body}</p>
                </div>
              </div>
            );
          })}
        </section>

        {/* CLEAN WRAPPED TABLE OF CONTENTS (No Clipped Horizontal Scroll) */}
        <nav aria-label="Table of Contents" className={`${LEGAL_CARD} p-4 sm:p-5`}>
          <p className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <BookOpen className="size-3.5 text-primary dark:text-[#34D399]" aria-hidden="true" />
            {c.tocHeading}
          </p>
          <div className="flex flex-wrap gap-2">
            {c.sections.map((section) => (
              <a
                key={section.number}
                href={`#terms-${section.id}`}
                className="press inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-slate-50/80 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/8 hover:text-primary dark:border-white/10 dark:bg-[#1C2420] dark:text-[#F2F5F3] dark:hover:border-[#22C55E]/40 dark:hover:text-[#34D399]"
              >
                <span className="font-mono text-[10.5px] font-bold text-primary dark:text-[#34D399]">
                  {section.number}
                </span>
                <span>{section.shortLabel}</span>
              </a>
            ))}
          </div>
        </nav>

        {/* ALL 11 LEGAL CLAUSES VISIBLY RENDERED IN SEMANTIC ARTICLE */}
        <article className="space-y-3.5 md:space-y-4">
          {c.sections.map((section) => (
            <section
              key={section.number}
              id={`terms-${section.id}`}
              className={`${LEGAL_CARD} scroll-mt-24 p-4 sm:p-5 md:p-6`}
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-emerald-800/15 bg-emerald-50 font-mono text-xs font-extrabold text-[#14532d] dark:border-[#22C55E]/25 dark:bg-[#10261B] dark:text-[#34D399]">
                  {section.number}
                </span>
                <h2 className="min-w-0 font-display text-base font-extrabold leading-snug tracking-tight text-foreground md:text-lg">
                  {section.heading}
                </h2>
              </div>

              <div className="mt-3 space-y-2.5 pl-0 sm:pl-11">
                {section.body.map((paragraph, idx) => (
                  <p
                    key={idx}
                    className="text-[13.5px] leading-relaxed text-muted-foreground md:text-[14.5px] md:leading-7"
                  >
                    {paragraph}
                  </p>
                ))}

                {section.bullets && section.bullets.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[13.5px] leading-relaxed text-muted-foreground md:text-[14px]">
                    {section.bullets.map((bullet, idx) => (
                      <li key={idx}>{bullet}</li>
                    ))}
                  </ul>
                )}

                {section.linkToPrivacy && (
                  <div className="pt-1.5">
                    <Link
                      to="/privacy"
                      className="press inline-flex items-center gap-1.5 rounded-xl border border-primary/25 bg-primary/8 px-3.5 py-2 text-xs font-bold text-primary transition-colors hover:bg-primary/14 dark:border-[#22C55E]/30 dark:bg-[#10261B] dark:text-[#34D399]"
                    >
                      <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{c.privacyLinkLabel}</span>
                      <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                )}

                {section.isGrievance && (
                  <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-xl border border-border/70 bg-muted/35 p-3.5 text-xs dark:border-white/10 dark:bg-[#1C2420] sm:grid-cols-2">
                    <div>
                      <p className="font-semibold text-muted-foreground">
                        {c.grievanceOfficerLabel}
                      </p>
                      <p className="mt-0.5 font-display text-sm font-bold text-foreground">
                        {GRIEVANCE_OFFICER_NAME} ({VIONLY_AI_NAME})
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-muted-foreground">{c.grievanceEmailLabel}</p>
                      <a
                        href={`mailto:${CONTACT_EMAIL}?subject=MarketMitra%20Grievance`}
                        className="mt-0.5 inline-flex items-center gap-1.5 font-display text-sm font-bold text-primary hover:underline dark:text-[#34D399]"
                      >
                        <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>{CONTACT_EMAIL}</span>
                      </a>
                    </div>
                    <div>
                      <p className="font-semibold text-muted-foreground">{c.grievanceAckLabel}</p>
                      <p className="mt-0.5 font-semibold text-foreground">{c.grievanceAckValue}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-muted-foreground">
                        {c.grievanceResolveLabel}
                      </p>
                      <p className="mt-0.5 font-semibold text-foreground">
                        {c.grievanceResolveValue}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </section>
          ))}
        </article>

        {/* INTERLINKED LEGAL FOOTER */}
        <footer className={`${LEGAL_CARD} p-5 sm:p-6`}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <p className="flex items-center gap-1.5 text-xs font-bold text-primary dark:text-[#34D399]">
                <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                MarketMitra · {VIONLY_AI_NAME}
              </p>
              <h2 className="font-display text-base font-extrabold text-foreground">
                {c.footerTitle}
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground">{c.footerBody}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/privacy"
                className="press inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground"
              >
                <Lock className="size-3.5" aria-hidden="true" />
                <span>{c.privacyCta}</span>
              </Link>
              <Link
                to="/agriculture-intelligence"
                className="press inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-muted/50 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted dark:border-white/10 dark:bg-[#1C2420]"
              >
                <span>Agriculture Intelligence</span>
              </Link>
              <Link
                to="/compare"
                className="press inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-muted/50 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted dark:border-white/10 dark:bg-[#1C2420]"
              >
                <span>Compare</span>
              </Link>
              <Link
                to="/about"
                className="press inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-muted/50 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted dark:border-white/10 dark:bg-[#1C2420]"
              >
                <span>{c.aboutCta}</span>
              </Link>
              <Link
                to="/"
                className="press inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-muted/50 px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted dark:border-white/10 dark:bg-[#1C2420]"
              >
                <span>{c.homeCta}</span>
              </Link>
            </div>
          </div>
        </footer>

        <p className="px-2 pt-1 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Built under viONLY AI (
          <a
            href="https://vionly-ai.web.app"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-slate-400/60 underline-offset-2 transition-colors hover:text-slate-700 dark:hover:text-slate-200"
          >
            vionly-ai.web.app
          </a>
          ) — Om Labhade (Founder &amp; Lead Builder,{" "}
          <a
            href="https://om-labhade.web.app"
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-slate-400/60 underline-offset-2 transition-colors hover:text-slate-700 dark:hover:text-slate-200"
          >
            om-labhade.web.app
          </a>
          ), Sarthak Shinde (Co-Founder).
        </p>
      </main>
    </Screen>
  );
}
