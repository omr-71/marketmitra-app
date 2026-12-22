import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BookOpen,
  Calendar,
  ChevronRight,
  Database,
  FileText,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  UserCheck,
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

const PAGE_TITLE = "Privacy Policy | MarketMitra";
const PAGE_DESC =
  "MarketMitra Privacy Policy explaining how phone authentication, district preferences, uploaded crop photos, Mitra Link listings, and push notification tokens are protected under India's DPDP Act 2023 and IT Rules 2021.";

const LEGAL_CARD =
  "w-full rounded-2xl border border-slate-200/85 bg-white shadow-[0_6px_18px_-8px_rgba(15,23,42,0.06)] dark:border-white/[0.08] dark:bg-[#141A17] dark:shadow-none";

export const Route = createFileRoute("/privacy")({
  head: () =>
    buildPageHead({
      title: PAGE_TITLE,
      description: PAGE_DESC,
      path: "/privacy",
      scripts: [
        jsonLdScript(
          buildWebPageJsonLd({
            name: "Privacy Policy — MarketMitra",
            path: "/privacy",
            description: PAGE_DESC,
            datePublished: LEGAL_PUBLISHED_DATE,
            dateModified: LEGAL_LAST_UPDATED,
            breadcrumbs: [
              { name: "Home", path: "/" },
              { name: "Privacy Policy", path: "/privacy" },
            ],
          }),
        ),
      ],
    }),
  component: PrivacyPage,
});

type PrivacySection = {
  number: string;
  id: string;
  shortLabel: string;
  heading: string;
  body: readonly string[];
  bullets?: readonly string[];
  isGrievance?: boolean;
};

type PrivacyCopy = {
  topBarTitle: string;
  crumbHome: string;
  crumbCurrent: string;
  eyebrow: string;
  heading: string;
  effectiveLabel: string;
  complianceBadge: string;
  intro: string;
  summaryCards: readonly {
    icon: typeof Lock;
    title: string;
    body: string;
  }[];
  tocHeading: string;
  sections: readonly PrivacySection[];
  grievanceOfficerLabel: string;
  grievanceEmailLabel: string;
  grievanceAckLabel: string;
  grievanceAckValue: string;
  grievanceResolveLabel: string;
  grievanceResolveValue: string;
  footerTitle: string;
  footerBody: string;
  termsCta: string;
  aboutCta: string;
  homeCta: string;
};

const PRIVACY_COPY: Record<Lang, PrivacyCopy> = {
  en: {
    topBarTitle: "Privacy Policy",
    crumbHome: "Home",
    crumbCurrent: "Privacy Policy",
    eyebrow: "MarketMitra Privacy & Data Protection",
    heading: "Privacy Policy",
    effectiveLabel: "Effective: 22 Dec 2026",
    complianceBadge: "DPDP Act 2023 · DPDP Rules 2025 Ready",
    intro:
      "Your trust matters to us. This Privacy Policy explains in clear terms what information MarketMitra (an Agriculture Intelligence platform developed by viONLY AI) collects, why we collect it, which trusted infrastructure partners process it, and how you can access, correct, or delete your data at any time.",
    summaryCards: [
      {
        icon: Database,
        title: "Minimum Data Only",
        body: "We collect only what powers your chosen features — location/district, saved crops, optional leaf photos, and listings you choose to publish.",
      },
      {
        icon: Lock,
        title: "Never Sold to Brokers",
        body: "MarketMitra does not sell or rent farmer phone numbers, locations, or crop history to third-party advertisers or data brokers.",
      },
      {
        icon: UserCheck,
        title: "You Stay in Control",
        body: "Withdraw consent, update details, disable push alerts, or request account & data deletion anytime via Settings or email.",
      },
    ],
    tocHeading: "Jump to section",
    grievanceOfficerLabel: "Grievance Officer",
    grievanceEmailLabel: "Privacy & Grievance Email",
    grievanceAckLabel: "Acknowledgment",
    grievanceAckValue: "Within 24 hours",
    grievanceResolveLabel: "Resolution",
    grievanceResolveValue: "Within 15 days of receipt",
    sections: [
      {
        number: "01",
        id: "data-collected",
        shortLabel: "Data Collected",
        heading: "Information We Collect",
        body: [
          "Depending on the features you choose to use, MarketMitra may process the following categories of data:",
        ],
        bullets: [
          "Account & Phone OTP Authentication: Your phone number or sign-in email, display name, and language preference needed to secure your account.",
          "Location & District Preferences: State, district, taluka/village name, or GPS coordinates (only when you grant permission) to show nearby APMC markets, transport distance, and local weather.",
          "Saved Crops & App Settings: Selected crops, quantity presets, theme, voice speed, and display preferences.",
          "Crop Disease Photos: Leaf, stem, or fruit photos you voluntarily upload in Diagnose so our AI workflow can generate an informational health check.",
          "Mitra Link Public Listings: Equipment details, village/taluka area, availability, and contact information that you explicitly submit so nearby farmers can reach you.",
          "Push Notification Tokens (FCM): Device Firebase Cloud Messaging token only when you opt in to Android app alerts.",
          "Technical & Security Logs: Basic error logs, feature usage events, and anti-abuse rate-limit records used to keep the platform reliable and secure.",
        ],
      },
      {
        number: "02",
        id: "purpose",
        shortLabel: "How We Use It",
        heading: "How We Use Your Data (Purpose Limitation)",
        body: [
          "We use your information strictly to deliver and improve the features you request: fetching official district APMC rates, estimating road distance and net payout, delivering local weather forecasts, running crop disease analysis on photos you submit, connecting Mitra Link requests, sending opt-in alerts, responding to your Feedback & Support messages, and preventing fraud or spam.",
          "We do not sell your personal data and do not use your private phone number for unsolicited third-party telemarketing.",
        ],
      },
      {
        number: "03",
        id: "processors",
        shortLabel: "Service Providers",
        heading: "Third-Party Service Providers & Processors",
        body: [
          "To keep MarketMitra fast, reliable, and free, we rely on vetted infrastructure and API partners that process only the minimum data needed for their role:",
        ],
        bullets: [
          "Supabase: Account authentication, database storage (profiles, saved crops, Mitra Link posts, diagnosis history, and feedback).",
          "Vercel: Web hosting, serverless API execution, and OTA bundle delivery.",
          "Google / Firebase Cloud Messaging (FCM): Delivery of opt-in push notifications on the Android app.",
          "Open-Meteo (with MET Norway fallback): Regional weather forecast lookups using coordinates only (no personal identity attached).",
          "Groq & AI Inference Providers: Processing Mitra AI chat prompts, market outlook summaries, and uploaded crop diagnosis images strictly to return your requested answer.",
        ],
      },
      {
        number: "04",
        id: "retention-deletion",
        shortLabel: "Retention & Deletion",
        heading: "Data Retention & Account Deletion",
        body: [
          "We keep your profile, saved crops, and history only while your account remains active so the app stays personalized for you. You can delete individual Mitra Link listings or Mitra AI chat sessions directly inside the app.",
          "Security, authentication, and anti-abuse logs may be retained for up to 1 year (or as required by applicable Indian law) to investigate security incidents or comply with legal obligations.",
          "To request complete deletion of your MarketMitra account and associated personal data, email hello.marketmitra@gmail.com from your registered contact or include your account identifier. Verified deletion requests are processed promptly within statutory timelines.",
        ],
      },
      {
        number: "05",
        id: "dpdp-rights",
        shortLabel: "Your DPDP Rights",
        heading: "Your Rights Under India's DPDP Act, 2023 & Rules, 2025",
        body: ["As a Data Principal in India, you have the right to:"],
        bullets: [
          "Access a summary of the personal data we process about you;",
          "Correct or update inaccurate profile, district, or crop information directly in Profile/Settings;",
          "Withdraw consent at any time (for example, turning off location access, push alerts, or deleting your account);",
          "Request erasure of personal data no longer needed for the stated purpose;",
          "Seek timely grievance redressal if you have any concern about how your data is handled.",
        ],
      },
      {
        number: "06",
        id: "children",
        shortLabel: "Children's Privacy",
        heading: "Children's Privacy",
        body: [
          "MarketMitra is designed for adult farmers, agricultural workers, and farm decision-makers. We do not knowingly collect personal data from children under 18 years of age without verifiable parental or guardian consent. If you believe a minor has submitted personal information without consent, please email hello.marketmitra@gmail.com so we can promptly review and remove it.",
        ],
      },
      {
        number: "07",
        id: "security-updates",
        shortLabel: "Security & Updates",
        heading: "Security Measures & Policy Updates",
        body: [
          "We use HTTPS encryption in transit, row-level database access controls, server-side secret isolation for API keys, and verified SHA-256 checks for Android OTA updates to safeguard your account and app integrity. While no online system is 100% immune to risk, we continuously review and harden our safeguards.",
          "When we update this Privacy Policy, we revise the effective date above and provide notice in the app for material changes.",
        ],
      },
      {
        number: "08",
        id: "contact-grievance",
        shortLabel: "Grievance Contact",
        heading: "Grievance Officer & Privacy Contact",
        body: [
          "For any privacy question, data access/deletion request, or grievance under India's IT Rules 2021 and DPDP framework, contact our Grievance Officer below:",
        ],
        isGrievance: true,
      },
    ],
    footerTitle: "Transparent privacy built for Indian agriculture.",
    footerBody:
      "Read our Terms & Conditions to understand platform rules, AI disclaimers, and Mitra Link guidelines.",
    termsCta: "Terms & Conditions",
    aboutCta: "About MarketMitra",
    homeCta: "Back to Home",
  },
  mr: {
    topBarTitle: "गोपनीयता धोरण",
    crumbHome: "मुख्यपृष्ठ",
    crumbCurrent: "गोपनीयता धोरण",
    eyebrow: "MarketMitra गोपनीयता व डेटा संरक्षण",
    heading: "गोपनीयता धोरण",
    effectiveLabel: "लागू दिनांक: 22 डिसेंबर 2026",
    complianceBadge: "DPDP Act 2023 · DPDP Rules 2025 सुसंगत",
    intro:
      "तुमचा विश्वास आमच्यासाठी सर्वोच्च आहे. viONLY AI ने विकसित केलेले MarketMitra कोणती माहिती गोळा करते, ती का वापरली जाते, कोणते विश्वासार्ह तंत्रज्ञान भागीदार ती हाताळतात आणि तुम्ही तुमचा डेटा कधीही कसा पाहू, बदलू किंवा हटवू शकता हे या धोरणात स्पष्ट केले आहे.",
    summaryCards: [
      {
        icon: Database,
        title: "फक्त आवश्यक माहिती",
        body: "फक्त तुम्ही निवडलेल्या सुविधांसाठी आवश्यक माहिती — जिल्हा/स्थान, निवडलेली पिके, अपलोड केलेले पानांचे फोटो व प्रकाशित पोस्ट.",
      },
      {
        icon: Lock,
        title: "डेटा विक्री कधीच नाही",
        body: "MarketMitra शेतकऱ्यांचे फोन नंबर, स्थान किंवा पीक माहिती कधीही जाहिरातदारांना किंवा डेटा ब्रोकर्सना विकत नाही.",
      },
      {
        icon: UserCheck,
        title: "पूर्ण नियंत्रण तुमचे",
        body: "संमती मागे घ्या, अलर्ट बंद करा किंवा सेटिंग्ज / ईमेलद्वारे खाते व डेटा हटवण्याची विनंती कधीही करा.",
      },
    ],
    tocHeading: "विभागावर जा",
    grievanceOfficerLabel: "तक्रार निवारण अधिकारी",
    grievanceEmailLabel: "गोपनीयता व तक्रार ईमेल",
    grievanceAckLabel: "तक्रार पोच",
    grievanceAckValue: "24 तासांच्या आत",
    grievanceResolveLabel: "निवारण कालावधी",
    grievanceResolveValue: "प्राप्तीपासून 15 दिवसांच्या आत",
    sections: [
      {
        number: "01",
        id: "data-collected",
        shortLabel: "गोळा माहिती",
        heading: "आम्ही कोणती माहिती गोळा करतो",
        body: ["तुम्ही वापरत असलेल्या सुविधांनुसार MarketMitra खालील माहिती प्रक्रिया करू शकते:"],
        bullets: [
          "खाते व फोन OTP लॉगिन: खाते सुरक्षित ठेवण्यासाठी फोन नंबर किंवा ईमेल, नाव व भाषा निवड.",
          "स्थान व जिल्हा निवड: जवळच्या बाजार समित्या, अंतर आणि हवामान दाखवण्यासाठी राज्य, जिल्हा, तालुका किंवा GPS स्थान (फक्त तुमच्या परवानगीने).",
          "निवडलेली पिके व सेटिंग्ज: पिके, प्रमाण, थीम, आवाज व डिस्प्ले पर्याय.",
          "पीक रोग तपासणीचे फोटो: निदानासाठी तुम्ही स्वतः अपलोड केलेले पानांचे, फळांचे किंवा खोडाचे फोटो.",
          "Mitra Link सार्वजनिक पोस्ट: जवळच्या शेतकऱ्यांशी संपर्कासाठी तुम्ही स्वतः प्रकाशित केलेली यंत्रे व संपर्क माहिती.",
          "पुश नोटिफिकेशन टोकन (FCM): Android अ‍ॅपवर अलर्ट चालू केल्यासच डिव्हाइस FCM टोकन.",
          "तांत्रिक व सुरक्षा लॉग: अ‍ॅप सुरक्षित व वेगवान ठेवण्यासाठी एरर लॉग व गैरवापर प्रतिबंधक नोंदी.",
        ],
      },
      {
        number: "02",
        id: "purpose",
        shortLabel: "वापर हेतू",
        heading: "आम्ही तुमची माहिती कशी वापरतो",
        body: [
          "तुमची माहिती फक्त तुम्ही मागितलेल्या सुविधा देण्यासाठीच वापरली जाते — जसे की अधिकृत बाजारभाव, वाहतूक व नफा अंदाज, हवामान अंदाज, AI पीक तपासणी, Mitra Link संपर्क, अलर्ट सूचना, अभिप्राय उत्तरे आणि गैरवापर रोखणे.",
          "आम्ही तुमचा वैयक्तिक डेटा कधीही विकत नाही किंवा अनोळखी जाहिरात कॉलसाठी देत नाही.",
        ],
      },
      {
        number: "03",
        id: "processors",
        shortLabel: "सेवा भागीदार",
        heading: "तृतीय-पक्ष तंत्रज्ञान व सेवा भागीदार",
        body: [
          "MarketMitra मोफत व वेगवान चालवण्यासाठी आम्ही विश्वासार्ह तंत्रज्ञान सेवांचा वापर करतो:",
        ],
        bullets: [
          "Supabase: सुरक्षित खाते लॉगिन व डेटाबेस स्टोरेज (प्रोफाइल, पिके, Mitra Link, तपासणी इतिहास, अभिप्राय).",
          "Vercel: वेब होस्टिंग, सर्व्हर API आणि OTA अपडेट वितरण.",
          "Google / Firebase Cloud Messaging (FCM): Android अ‍ॅपवरील पुश अलर्ट पाठवण्यासाठी.",
          "Open-Meteo (व MET Norway बॅकअप): फक्त अक्षांश-रेखांशावरून हवामान अंदाजासाठी (वैयक्तिक ओळखीशिवाय).",
          "Groq व AI सेवा: Mitra AI संवाद, भाव अंदाज व पीक फोटो तपासणीचे उत्तर तयार करण्यासाठी.",
        ],
      },
      {
        number: "04",
        id: "retention-deletion",
        shortLabel: "जतन व हटवणे",
        heading: "डेटा जतन कालावधी आणि खाते हटवणे",
        body: [
          "तुमचे खाते सक्रिय असेपर्यंतच तुमची प्रोफाइल व पिकांची माहिती जतन ठेवली जाते. तुम्ही Mitra Link पोस्ट किंवा Mitra AI संवाद थेट अ‍ॅपमधून हटवू शकता.",
          "खाते सुरक्षा व कायदेशीर पूर्ततेसाठी सुरक्षा लॉग जास्तीत जास्त 1 वर्ष ठेवले जाऊ शकतात.",
          "संपूर्ण खाते व वैयक्तिक डेटा हटवण्यासाठी hello.marketmitra@gmail.com वर ईमेल पाठवा. पडताळणीनंतर तुमची विनंती वेळेत पूर्ण केली जाईल.",
        ],
      },
      {
        number: "05",
        id: "dpdp-rights",
        shortLabel: "DPDP हक्क",
        heading: "भारताच्या DPDP Act 2023 अंतर्गत तुमचे हक्क",
        body: ["वापरकर्ता म्हणून तुम्हाला खालील कायदेशीर हक्क आहेत:"],
        bullets: [
          "तुमच्याबद्दल प्रक्रिया होणाऱ्या वैयक्तिक डेटाचा सारांश पाहण्याचा हक्क;",
          "प्रोफाइल किंवा सेटिंग्जमधून चुकीची माहिती दुरुस्त करण्याचा हक्क;",
          "कधीही संमती मागे घेण्याचा हक्क (लोकेशन, अलर्ट बंद करणे किंवा खाते हटवणे);",
          "आवश्यकता नसलेला वैयक्तिक डेटा हटवण्याची विनंती करण्याचा हक्क;",
          "वेळेत तक्रार निवारण मिळण्याचा हक्क.",
        ],
      },
      {
        number: "06",
        id: "children",
        shortLabel: "मुलांची गोपनीयता",
        heading: "मुलांची गोपनीयता",
        body: [
          "MarketMitra प्रौढ शेतकऱ्यांसाठी बनवले आहे. आम्ही पालकांच्या संमतीशिवाय 18 वर्षांखालील मुलांची वैयक्तिक माहिती जाणूनबुजून गोळा करत नाही. अशी माहिती आढळल्यास hello.marketmitra@gmail.com वर कळवा, ती त्वरित हटवली जाईल.",
        ],
      },
      {
        number: "07",
        id: "security-updates",
        shortLabel: "सुरक्षा व बदल",
        heading: "सुरक्षा उपाय आणि धोरणातील बदल",
        body: [
          "तुमचा डेटा सुरक्षित ठेवण्यासाठी HTTPS एनक्रिप्शन, डेटाबेस अ‍ॅक्सेस नियंत्रण, सर्व्हर-साइड API की सुरक्षा आणि Android OTA साठी SHA-256 पडताळणी वापरली जाते.",
          "या धोरणात बदल झाल्यावर वरील लागू दिनांक अद्ययावत केला जाईल व महत्त्वाच्या बदलांची सूचना अ‍ॅपमध्ये दिली जाईल.",
        ],
      },
      {
        number: "08",
        id: "contact-grievance",
        shortLabel: "तक्रार संपर्क",
        heading: "तक्रार निवारण अधिकारी व गोपनीयता संपर्क",
        body: [
          "गोपनीयता, डेटा हटवणे किंवा कोणत्याही तक्रारीसाठी आमच्या तक्रार निवारण अधिकाऱ्याशी संपर्क साधा:",
        ],
        isGrievance: true,
      },
    ],
    footerTitle: "भारतीय शेतीसाठी पारदर्शक व सुरक्षित गोपनीयता धोरण.",
    footerBody:
      "व्यासपीठाचे नियम, AI सूचना आणि Mitra Link मार्गदर्शक तत्त्वांसाठी आमच्या अटी व शर्ती पहा.",
    termsCta: "अटी आणि शर्ती",
    aboutCta: "MarketMitra बद्दल",
    homeCta: "मुख्यपृष्ठावर जा",
  },
  hi: {
    topBarTitle: "गोपनीयता नीति",
    crumbHome: "होम",
    crumbCurrent: "गोपनीयता नीति",
    eyebrow: "MarketMitra निजता एवं डेटा सुरक्षा",
    heading: "गोपनीयता नीति",
    effectiveLabel: "प्रभावी तिथि: 22 दिसंबर 2026",
    complianceBadge: "DPDP Act 2023 · DPDP Rules 2025 अनुरूप",
    intro:
      "आपका भरोसा हमारे लिए सबसे महत्वपूर्ण है। यह गोपनीयता नीति सरल भाषा में बताती है कि viONLY AI द्वारा निर्मित MarketMitra कौन-सी जानकारी एकत्र करता है, उसका उपयोग क्यों किया जाता है, कौन-सी विश्वसनीय तकनीकी सेवाएँ उसे प्रोसेस करती हैं, और आप अपना डेटा कभी भी कैसे देख, सुधार या हटा सकते हैं।",
    summaryCards: [
      {
        icon: Database,
        title: "केवल ज़रूरी जानकारी",
        body: "केवल आपकी चुनी हुई सुविधाओं के लिए ज़रूरी डेटा — ज़िला/स्थान, चुनी फसलें, अपलोड की गई पत्ते की फ़ोटो और प्रकाशित पोस्ट।",
      },
      {
        icon: Lock,
        title: "डेटा की बिक्री कभी नहीं",
        body: "MarketMitra किसानों के फ़ोन नंबर, स्थान या फसल इतिहास को कभी भी विज्ञापनदाताओं या डेटा ब्रोकर्स को नहीं बेचता।",
      },
      {
        icon: UserCheck,
        title: "पूरा नियंत्रण आपका",
        body: "सहमति वापस लें, अलर्ट बंद करें या सेटिंग्स / ईमेल द्वारा खाता और डेटा हटाने का अनुरोध कभी भी करें।",
      },
    ],
    tocHeading: "सीधे सेक्शन पर जाएँ",
    grievanceOfficerLabel: "शिकायत अधिकारी",
    grievanceEmailLabel: "निजता व शिकायत ईमेल",
    grievanceAckLabel: "पावती समय",
    grievanceAckValue: "24 घंटे के भीतर",
    grievanceResolveLabel: "समाधान समय",
    grievanceResolveValue: "प्राप्ति के 15 दिनों के भीतर",
    sections: [
      {
        number: "01",
        id: "data-collected",
        shortLabel: "एकत्र डेटा",
        heading: "हम कौन-सी जानकारी एकत्र करते हैं",
        body: [
          "आप जिन सुविधाओं का उपयोग करते हैं, उनके आधार पर MarketMitra निम्नलिखित जानकारी प्रोसेस कर सकता है:",
        ],
        bullets: [
          "खाता और फ़ोन OTP लॉगिन: खाते की सुरक्षा के लिए फ़ोन नंबर या ईमेल, नाम और भाषा पसंद।",
          "स्थान और ज़िला पसंद: पास की APMC मंडियाँ, दूरी और मौसम दिखाने के लिए राज्य, ज़िला, तहसील या GPS स्थान (केवल आपकी अनुमति से)।",
          "चुनी फसलें व सेटिंग्स: फसलें, मात्रा, थीम, आवाज़ और डिस्प्ले सेटिंग्स।",
          "फसल रोग जाँच की फ़ोटो: निदान के लिए आपके द्वारा स्वेच्छा से अपलोड की गई पत्ते, फल या तने की फ़ोटो।",
          "Mitra Link सार्वजनिक लिस्टिंग: आसपास के किसानों से संपर्क के लिए आपके द्वारा प्रकाशित मशीन व संपर्क विवरण।",
          "पुश नोटिफिकेशन टोकन (FCM): Android ऐप पर अलर्ट चालू करने पर ही डिवाइस FCM टोकन।",
          "तकनीकी व सुरक्षा लॉग: ऐप को सुरक्षित और तेज़ रखने के लिए एरर लॉग और दुरुपयोग रोकथाम रिकॉर्ड।",
        ],
      },
      {
        number: "02",
        id: "purpose",
        shortLabel: "उपयोग उद्देश्य",
        heading: "हम आपके डेटा का उपयोग कैसे करते हैं",
        body: [
          "आपकी जानकारी का उपयोग केवल आपके द्वारा चुनी गई सेवाएँ देने के लिए किया जाता है — जैसे सरकारी मंडी भाव, ढुलाई व शुद्ध आय अनुमान, स्थानीय मौसम, AI फसल जाँच, Mitra Link संपर्क, अलर्ट, फ़ीडबैक उत्तर और धोखाधड़ी रोकथाम।",
          "हम आपका व्यक्तिगत डेटा कभी नहीं बेचते और न ही अनचाहे टेलीमार्केटिंग के लिए साझा करते हैं।",
        ],
      },
      {
        number: "03",
        id: "processors",
        shortLabel: "सेवा प्रदाता",
        heading: "तृतीय-पक्ष तकनीकी सेवा प्रदाता",
        body: [
          "MarketMitra को तेज़, सुरक्षित और निःशुल्क चलाने के लिए हम विश्वसनीय तकनीकी भागीदारों का उपयोग करते हैं:",
        ],
        bullets: [
          "Supabase: खाता लॉगिन और सुरक्षित डेटाबेस स्टोरेज (प्रोफ़ाइल, फसलें, Mitra Link, जाँच इतिहास, फ़ीडबैक)।",
          "Vercel: वेब होस्टिंग, सर्वर API और OTA अपडेट वितरण।",
          "Google / Firebase Cloud Messaging (FCM): Android ऐप पर ऑप्ट-इन पुश अलर्ट भेजने के लिए।",
          "Open-Meteo (व MET Norway बैकअप): केवल स्थान निर्देशांक से मौसम पूर्वानुमान के लिए (बिना व्यक्तिगत पहचान के)।",
          "Groq व AI सेवाएँ: Mitra AI चैट, भाव अनुमान और फसल फ़ोटो जाँच का उत्तर देने के लिए।",
        ],
      },
      {
        number: "04",
        id: "retention-deletion",
        shortLabel: "अवधि व हटाना",
        heading: "डेटा रखने की अवधि और खाता हटाना",
        body: [
          "आपकी प्रोफ़ाइल और फसल प्राथमिकताएँ केवल तब तक रखी जाती हैं जब तक आपका खाता सक्रिय रहता है। आप Mitra Link पोस्ट और Mitra AI चैट सीधे ऐप के अंदर से हटा सकते हैं।",
          "खाते की सुरक्षा और कानूनी अनुपालन के लिए सुरक्षा लॉग अधिकतम 1 वर्ष तक रखे जा सकते हैं।",
          "अपना पूरा खाता और व्यक्तिगत डेटा हटाने के लिए hello.marketmitra@gmail.com पर ईमेल भेजें। सत्यापन के बाद आपका अनुरोध निर्धारित समय में पूरा किया जाएगा।",
        ],
      },
      {
        number: "05",
        id: "dpdp-rights",
        shortLabel: "DPDP अधिकार",
        heading: "भारत के DPDP Act 2023 के तहत आपके अधिकार",
        body: ["भारत में एक डेटा प्रिंसिपल के रूप में आपको निम्नलिखित अधिकार प्राप्त हैं:"],
        bullets: [
          "अपने व्यक्तिगत डेटा का सारांश जानने का अधिकार;",
          "प्रोफ़ाइल या सेटिंग्स से गलत जानकारी सुधारने का अधिकार;",
          "किसी भी समय सहमति वापस लेने का अधिकार (लोकेशन, अलर्ट बंद करना या खाता हटाना);",
          "अनावश्यक व्यक्तिगत डेटा हटाने का अनुरोध करने का अधिकार;",
          "समयबद्ध शिकायत निवारण का अधिकार।",
        ],
      },
      {
        number: "06",
        id: "children",
        shortLabel: "बच्चों की निजता",
        heading: "बच्चों की निजता",
        body: [
          "MarketMitra वयस्क किसानों और कृषि निर्णयकर्ताओं के लिए बनाया गया है। हम माता-पिता या अभिभावक की सहमति के बिना 18 वर्ष से कम उम्र के बच्चों का व्यक्तिगत डेटा जानबूझकर एकत्र नहीं करते। ऐसा कोई मामला दिखे तो hello.marketmitra@gmail.com पर सूचित करें।",
        ],
      },
      {
        number: "07",
        id: "security-updates",
        shortLabel: "सुरक्षा व अपडेट",
        heading: "सुरक्षा उपाय और नीति में बदलाव",
        body: [
          "आपके डेटा की सुरक्षा के लिए HTTPS एन्क्रिप्शन, डेटाबेस एक्सेस नियंत्रण, सर्वर-साइड API सुरक्षा और Android OTA के लिए SHA-256 जाँच का उपयोग किया जाता है।",
          "इस नीति में अपडेट होने पर ऊपर दी गई प्रभावी तिथि बदली जाएगी और बड़े बदलावों की सूचना ऐप में दी जाएगी।",
        ],
      },
      {
        number: "08",
        id: "contact-grievance",
        shortLabel: "शिकायत संपर्क",
        heading: "शिकायत अधिकारी एवं निजता संपर्क",
        body: [
          "निजता, डेटा एक्सेस/डिलीशन अनुरोध या किसी भी शिकायत के लिए नीचे दिए गए शिकायत अधिकारी से संपर्क करें:",
        ],
        isGrievance: true,
      },
    ],
    footerTitle: "भारतीय कृषि के लिए पारदर्शी और सुरक्षित निजता नीति।",
    footerBody:
      "मंच के नियम, AI अस्वीकरण और Mitra Link दिशानिर्देश जानने के लिए हमारी नियम और शर्तें पढ़ें।",
    termsCta: "नियम और शर्तें",
    aboutCta: "MarketMitra के बारे में",
    homeCta: "होम पर जाएँ",
  },
};

function PrivacyPage() {
  const { lang, setLang } = useLang();
  const c = PRIVACY_COPY[lang];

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

        {/* DOCUMENT HERO (Single H1 + Effective Date) */}
        <header className={`${LEGAL_CARD} p-5 sm:p-6 md:p-8`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-primary dark:text-[#34D399]">
              <Lock className="size-3.5 shrink-0" aria-hidden="true" />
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
              <ShieldCheck
                className="size-3 shrink-0 text-primary dark:text-[#34D399]"
                aria-hidden="true"
              />
              {c.complianceBadge}
            </span>
            <Link
              to="/terms"
              className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/8 px-2.5 py-0.5 font-semibold text-primary transition-colors hover:bg-primary/14 dark:border-[#22C55E]/30 dark:bg-[#10261B] dark:text-[#34D399]"
            >
              <FileText className="size-3 shrink-0" aria-hidden="true" />
              {c.termsCta}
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

        {/* CLEAN WRAPPED TABLE OF CONTENTS */}
        <nav aria-label="Table of Contents" className={`${LEGAL_CARD} p-4 sm:p-5`}>
          <p className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <BookOpen className="size-3.5 text-primary dark:text-[#34D399]" aria-hidden="true" />
            {c.tocHeading}
          </p>
          <div className="flex flex-wrap gap-2">
            {c.sections.map((section) => (
              <a
                key={section.number}
                href={`#privacy-${section.id}`}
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

        {/* ALL 8 PRIVACY SECTIONS VISIBLY RENDERED IN SEMANTIC ARTICLE */}
        <article className="space-y-3.5 md:space-y-4">
          {c.sections.map((section) => (
            <section
              key={section.number}
              id={`privacy-${section.id}`}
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
                        href={`mailto:${CONTACT_EMAIL}?subject=MarketMitra%20Privacy%20Request`}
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
                to="/terms"
                className="press inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground"
              >
                <FileText className="size-3.5" aria-hidden="true" />
                <span>{c.termsCta}</span>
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
      </main>
    </Screen>
  );
}
