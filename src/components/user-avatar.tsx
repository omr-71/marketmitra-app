import { useEffect, useState } from "react";
import { User } from "lucide-react";

function getInitials(name?: string | null): string {
  const cleaned = name?.trim() ?? "";
  if (!cleaned) return "";
  return cleaned
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

export function UserAvatar({
  src,
  name,
  className = "size-16 rounded-2xl sm:size-20 sm:rounded-3xl",
  textClassName = "text-xl sm:text-2xl",
}: {
  src?: string | null | undefined;
  seed?: string | null | undefined;
  name?: string | null | undefined;
  className?: string;
  textClassName?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const initials = getInitials(name);
  const showImage = Boolean(src && !imgFailed);

  return (
    <div
      className={`relative grid shrink-0 place-items-center overflow-hidden select-none border border-emerald-600/15 bg-emerald-50 text-emerald-900 shadow-2xs dark:border-emerald-400/20 dark:bg-emerald-500/15 dark:text-emerald-200 ${className}`}
      aria-hidden={!showImage}
    >
      {showImage ? (
        <img
          src={src!}
          alt={name?.trim() || "Profile photo"}
          onError={() => setImgFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <span className={`font-display font-bold tracking-tight ${textClassName}`}>
          {initials || <User className="size-6 sm:size-7" />}
        </span>
      )}
    </div>
  );
}
