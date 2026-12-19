import { useLang } from "@/lib/i18n";

export function UnavailableState({
  onRetry,
  title,
  message,
}: {
  onRetry?: () => void;
  title?: string;
  message?: string;
}) {
  const { t, lang } = useLang();

  const resolvedTitle =
    title ??
    (lang === "mr"
      ? "अधिकृत बाजारभाव उपलब्ध नाहीत"
      : lang === "hi"
        ? "प्रमाणित मंडी भाव उपलब्ध नहीं हैं"
        : "No verified market price available");

  const resolvedMessage =
    message ??
    (lang === "mr"
      ? "या पिकाचे आणि जिल्ह्याचे आजचे अधिकृत बाजारभाव सध्या उपलब्ध नाहीत. MarketMitra कधीही अंदाजे किंवा खोटे भाव दाखवत नाही."
      : lang === "hi"
        ? "इस फसल और ज़िले के ताज़ा सरकारी मंडी भाव अभी उपलब्ध नहीं हैं। MarketMitra कभी भी अनुमानित या गलत भाव नहीं दिखाता।"
        : "No official market record is available for this crop and location right now. MarketMitra never shows an estimated or generated price.");

  return (
    <div className="card-surface p-5">
      <p className="text-sm font-bold text-foreground">{resolvedTitle}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{resolvedMessage}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="press mt-3 rounded-full bg-muted px-4 py-2 text-xs font-bold text-foreground"
        >
          {t("retry")}
        </button>
      )}
    </div>
  );
}
