import { memo, useState, type ReactNode } from "react";
import { isDiagnoseAssetAvailable } from "@/lib/diagnose-assets";
import { resolveCropStudioSlug } from "@/lib/crop-assets";

/** Verified static `.webp` crop cutouts physically present in `public/assets/diagnose/`. */
const VERIFIED_STUDIO_SLUGS: ReadonlySet<string> = new Set([
  "crop-cotton",
  "crop-grapes",
  "crop-onion",
  "crop-potato",
  "crop-soybean",
  "crop-tomato",
  "crop-wheat",
]);

/** Runtime circuit-breaker so any failed image never re-requests and logs a 404. */
const failedStudioSlugs = new Set<string>();

/**
 * Rich, plump, multi-stop shaded 3D-style studio vector illustrations used ONLY when
 * a crop's raster `.webp` cutout is not yet present in `public/assets/diagnose/`.
 * Designed to match the optical weight, soft top-left studio lighting, matte-satin
 * botanical finish, and rounded silhouette of `crop-onion.webp` / `crop-tomato.webp`.
 *
 * Gradient IDs are prefixed with `mm-cg-` and unique per crop so multiple icons can
 * coexist cleanly in the same DOM without `<defs>` collisions.
 */
export const CropGlyphFallback = memo(function CropGlyphFallback({
  id,
  emoji,
}: {
  id: string;
  emoji?: string;
}) {
  switch (id) {
    case "chilli":
      // Unmistakable plump pair of vibrant EMERALD-GREEN chillies (matches "Green Chilli"!)
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <linearGradient id="mm-cg-chilli-back" x1="20%" y1="10%" x2="85%" y2="95%">
              <stop offset="0%" stopColor="#16A34A" />
              <stop offset="55%" stopColor="#15803D" />
              <stop offset="100%" stopColor="#064E3B" />
            </linearGradient>
            <linearGradient id="mm-cg-chilli-front" x1="15%" y1="10%" x2="80%" y2="95%">
              <stop offset="0%" stopColor="#4ADE80" />
              <stop offset="40%" stopColor="#16A34A" />
              <stop offset="100%" stopColor="#065F46" />
            </linearGradient>
            <linearGradient id="mm-cg-chilli-stem" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#22C55E" />
              <stop offset="100%" stopColor="#14532D" />
            </linearGradient>
          </defs>
          {/* Back angled green chilli */}
          <g transform="rotate(14 36 32)">
            <path
              d="M36 12c-1-3.2 1.2-6 4.2-6.5"
              fill="none"
              stroke="url(#mm-cg-chilli-stem)"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M32 13c2.8-1.5 6.4-1 8 1.5 2.4 3.6 2.8 11.4-.4 19.6-3.2 8.2-9.6 15.6-16 19.2-1.8 1-3.4-.2-2.6-2 3.2-7.2 5.4-13.2 6.8-19.6 1.4-6.4 1.2-16.8 4.2-18.7Z"
              fill="url(#mm-cg-chilli-back)"
            />
            <path d="M31.5 14c1.8-2.2 6.8-2 8.6.4-2.2 2.4-6.2 2.8-8.6-.4Z" fill="#065F46" />
          </g>
          {/* Front vibrant glossy-satin green chilli */}
          <g>
            <path
              d="M27 14c-1.8-3.8-.2-7.6 3.2-8.5"
              fill="none"
              stroke="url(#mm-cg-chilli-stem)"
              strokeWidth="3.6"
              strokeLinecap="round"
            />
            <path
              d="M24 15.5c3.5-2.2 8-1.2 10 2.2 2.6 4.4 1.6 14-3.8 23.2-5.4 9.2-14 15-21.5 16-2.2.3-3.2-1.8-1.8-3.4 5.2-5.8 9.2-11.4 11.6-18.4 2.2-6.4 1.8-17.2 5.5-19.6Z"
              fill="url(#mm-cg-chilli-front)"
            />
            {/* Calyx cap */}
            <path
              d="M22.8 16.5c2.2-3.4 8.6-3.4 11.4.2-1.8 2.8-3.4 3.6-5.2 2.8-1.4-.6-2.2 1-3.2 1.2-1.2.2-2.2-1.4-3-4.2Z"
              fill="#065F46"
            />
            {/* Soft studio specular highlight */}
            <path
              d="M24.8 23c1 4.2-.2 10.6-3.6 17.2-1.8 3.5-4.2 6.8-6.6 9.4"
              fill="none"
              stroke="#BBF7D0"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeOpacity="0.6"
            />
          </g>
        </svg>
      );

    case "paddy":
      // Lush drooping golden-amber rice panicle on crisp emerald stalk
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <linearGradient id="mm-cg-paddy-grain" x1="15%" y1="0%" x2="90%" y2="100%">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="50%" stopColor="#EAB308" />
              <stop offset="100%" stopColor="#A16207" />
            </linearGradient>
            <linearGradient id="mm-cg-paddy-leaf" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>
          {/* Sweeping emerald stalk & leaf */}
          <path
            d="M15 56c1-18 8-35 26-41"
            fill="none"
            stroke="#059669"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path d="M17 48c7-6 15-8 23-5-6 6-14 8-23 5Z" fill="url(#mm-cg-paddy-leaf)" />
          <path d="M15 54c-4-9-4-18 2-26 3 9 2 18-2 26Z" fill="#10B981" />
          {/* Plump arched golden rice grains */}
          {[
            [33, 18, 34, 4.8, 8.2],
            [40, 15, 58, 4.8, 8.2],
            [47, 18, 78, 4.8, 8],
            [51, 25, 96, 4.6, 8],
            [50, 33, 112, 4.4, 7.8],
            [45, 39, 128, 4.2, 7.5],
            [36, 25, 48, 4.6, 7.8],
            [42, 30, 72, 4.5, 7.8],
            [30, 26, 24, 4.4, 7.6],
          ].map(([cx, cy, rot, rx, ry], i) => (
            <ellipse
              key={i}
              cx={cx}
              cy={cy}
              rx={rx}
              ry={ry}
              transform={`rotate(${rot} ${cx} ${cy})`}
              fill="url(#mm-cg-paddy-grain)"
              stroke="#B45309"
              strokeWidth="0.9"
              strokeOpacity="0.45"
            />
          ))}
        </svg>
      );

    case "maize":
      // Sculptural plump golden corn cob half-peeled in soft matte emerald husks
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <linearGradient id="mm-cg-maize-cob" x1="20%" y1="0%" x2="85%" y2="100%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="45%" stopColor="#FACC15" />
              <stop offset="100%" stopColor="#CA8A04" />
            </linearGradient>
            <linearGradient id="mm-cg-maize-husk-l" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
            <linearGradient id="mm-cg-maize-husk-r" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#10B981" />
              <stop offset="100%" stopColor="#065F46" />
            </linearGradient>
          </defs>
          <ellipse cx="32" cy="27" rx="13" ry="20" fill="url(#mm-cg-maize-cob)" />
          {/* Kernel rows */}
          {[14, 21, 28, 35, 42].map((y) => (
            <path
              key={y}
              d={`M${y === 14 || y === 42 ? 23 : 20} ${y}h${y === 14 || y === 42 ? 18 : 24}`}
              stroke="#B45309"
              strokeWidth="1.2"
              strokeOpacity="0.32"
            />
          ))}
          {[26, 32, 38].map((x) => (
            <path
              key={x}
              d={`M${x} 9v34`}
              stroke="#B45309"
              strokeWidth="1.2"
              strokeOpacity="0.28"
            />
          ))}
          {/* Studio highlight down left side of cob */}
          <ellipse cx="26" cy="22" rx="3.2" ry="10" fill="#FEF9C3" fillOpacity="0.55" />
          {/* Left & right sculpted matte emerald husks */}
          <path d="M32 57c-13-4-20-16-19-31 7 2 14 10 19 31Z" fill="url(#mm-cg-maize-husk-l)" />
          <path d="M32 57c13-4 20-16 19-31-7 2-14 10-19 31Z" fill="url(#mm-cg-maize-husk-r)" />
          <path d="M32 58c-5-8-8-16-8-24 4 4 7 12 8 24Z" fill="#047857" fillOpacity="0.3" />
        </svg>
      );

    case "bajra":
      // Chunky angled pearl-millet cob with warm olive-sage grain texture + bold emerald leaf
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <linearGradient id="mm-cg-bajra-cob" x1="18%" y1="10%" x2="88%" y2="90%">
              <stop offset="0%" stopColor="#D6D3B8" />
              <stop offset="45%" stopColor="#9A9670" />
              <stop offset="100%" stopColor="#5D5A3D" />
            </linearGradient>
            <linearGradient id="mm-cg-bajra-leaf" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>
          <g transform="rotate(-14 32 32)">
            {/* Thick emerald stem */}
            <path d="M32 45v14" stroke="#059669" strokeWidth="5" strokeLinecap="round" />
            {/* Bold wrapping emerald base leaf */}
            <path d="M31 53c-11-2-17-9-19-18 8 1 15 6 19 18Z" fill="url(#mm-cg-bajra-leaf)" />
            <path d="M33 52c9-2 14-8 16-15-7 1-13 5-16 15Z" fill="#059669" />
            {/* Chunky plump cylindrical pearl-millet cob */}
            <rect x="20" y="7" width="24" height="41" rx="12" fill="url(#mm-cg-bajra-cob)" />
            {/* Tactile pearl grain highlights */}
            {[13, 19, 25, 31, 37, 42].map((y, rowIdx) =>
              [25.5, 32, 38.5].map((x, colIdx) => (
                <circle
                  key={`${rowIdx}-${colIdx}`}
                  cx={x + (rowIdx % 2 === 0 ? 0 : colIdx === 2 ? -1 : 0.6)}
                  cy={y}
                  r="2.4"
                  fill={colIdx === 0 ? "#EAE7D1" : colIdx === 1 ? "#C4C09E" : "#78744F"}
                  fillOpacity={colIdx === 0 ? 0.78 : 0.62}
                />
              )),
            )}
            {/* Subtle soft specular rim */}
            <rect x="23.5" y="10" width="4" height="28" rx="2" fill="#FFFFFF" fillOpacity="0.22" />
          </g>
        </svg>
      );

    case "jowar":
      // Sculpted dense warm ivory-amber sorghum grain head with matte emerald stem
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <radialGradient id="mm-cg-jowar-ivory" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#FFFBEB" />
              <stop offset="60%" stopColor="#FDE68A" />
              <stop offset="100%" stopColor="#D97706" />
            </radialGradient>
            <radialGradient id="mm-cg-jowar-amber" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#FCD34D" />
              <stop offset="60%" stopColor="#D97706" />
              <stop offset="100%" stopColor="#92400E" />
            </radialGradient>
          </defs>
          <path d="M32 42v17" stroke="#059669" strokeWidth="5" strokeLinecap="round" />
          <path d="M32 51c-10-1-17-6-20-14 8 1 15 5 20 14Z" fill="#10B981" />
          <path d="M32 49c10-1 16-6 18-13-7 1-14 5-18 13Z" fill="#047857" />
          {[
            [32, 12, 6.8, true],
            [24, 17, 6.4, false],
            [40, 17, 6.4, true],
            [32, 20, 7, false],
            [19, 25, 6.2, true],
            [45, 25, 6.2, false],
            [27, 28, 6.8, false],
            [37, 28, 6.8, true],
            [23, 36, 6.4, true],
            [41, 36, 6.4, false],
            [32, 37, 7, true],
          ].map(([cx, cy, r, ivory], i) => (
            <circle
              key={i}
              cx={cx as number}
              cy={cy as number}
              r={r as number}
              fill={ivory ? "url(#mm-cg-jowar-ivory)" : "url(#mm-cg-jowar-amber)"}
            />
          ))}
        </svg>
      );

    case "tur":
      // Rich saffron-ochre pigeon-pea (Tur / Arhar) pod slightly opened showing golden lentils
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <linearGradient id="mm-cg-tur-pod" x1="15%" y1="10%" x2="85%" y2="95%">
              <stop offset="0%" stopColor="#F59E0B" />
              <stop offset="55%" stopColor="#D97706" />
              <stop offset="100%" stopColor="#92400E" />
            </linearGradient>
            <radialGradient id="mm-cg-tur-seed" cx="32%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="48%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </radialGradient>
            <linearGradient id="mm-cg-tur-leaf" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>
          {/* Crisp botanical emerald accent leaf */}
          <path d="M42 42c8-2 14 2 16 10-8 2-15-2-16-10Z" fill="url(#mm-cg-tur-leaf)" />
          <path
            d="M44 44c5 2 9 4 12 7"
            fill="none"
            stroke="#A7F3D0"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeOpacity="0.65"
          />
          {/* Rich curved open Tur pod */}
          <path
            d="M11 46c2-19 16-33 36-35 3 2 3 6 0 11-4 14-16 26-30 29-4 1-6-1-6-5Z"
            fill="url(#mm-cg-tur-pod)"
          />
          {/* Inner cream-amber pod cavity */}
          <path
            d="M16 42c4-13 14-22 28-24-3 11-12 20-24 25-2.5 1-4.8-.1-4-1Z"
            fill="#78350F"
            fillOpacity="0.45"
          />
          {/* Three glossy golden-amber pigeon peas */}
          <circle cx="22.5" cy="36.5" r="7" fill="url(#mm-cg-tur-seed)" />
          <circle cx="32.5" cy="27.5" r="7.2" fill="url(#mm-cg-tur-seed)" />
          <circle cx="42" cy="19.5" r="6.3" fill="url(#mm-cg-tur-seed)" />
          {/* Specular pops */}
          <ellipse
            cx="20.2"
            cy="34"
            rx="2.1"
            ry="1.4"
            transform="rotate(-25 20.2 34)"
            fill="#FFFBEB"
            fillOpacity="0.72"
          />
          <ellipse
            cx="30"
            cy="25"
            rx="2.2"
            ry="1.5"
            transform="rotate(-25 30 25)"
            fill="#FFFBEB"
            fillOpacity="0.72"
          />
          <ellipse
            cx="39.8"
            cy="17.2"
            rx="1.9"
            ry="1.3"
            transform="rotate(-25 39.8 17.2)"
            fill="#FFFBEB"
            fillOpacity="0.72"
          />
        </svg>
      );

    case "gram":
      // 3 plump sculptural warm golden-tan chickpeas with clean 3D highlights + emerald sprig
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <radialGradient id="mm-cg-gram-1" cx="32%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="50%" stopColor="#D99B52" />
              <stop offset="100%" stopColor="#92581E" />
            </radialGradient>
            <radialGradient id="mm-cg-gram-2" cx="32%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#FEF3C7" />
              <stop offset="48%" stopColor="#E0A458" />
              <stop offset="100%" stopColor="#854D0E" />
            </radialGradient>
            <linearGradient id="mm-cg-gram-leaf" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>
          {/* Crisp small emerald leaf sprig */}
          <path d="M34 15c6-7 15-7 19-2-4 6-12 8-19 2Z" fill="url(#mm-cg-gram-leaf)" />
          <path
            d="M36 15c5-1 10-1 14-1"
            fill="none"
            stroke="#A7F3D0"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeOpacity="0.7"
          />
          {/* Back right chickpea */}
          <path
            d="M38 19c8 0 14 6 14 14s-5 13-13 13c-6 0-12-4-13-11-1-4 1-8 4-11 2-2 5-5 8-5Z"
            fill="url(#mm-cg-gram-1)"
          />
          {/* Back left chickpea */}
          <path
            d="M21 18c8 0 13 6 13 13s-5 13-13 13c-7 0-12-5-12-12 0-6 5-14 12-14Z"
            fill="url(#mm-cg-gram-2)"
          />
          {/* Front center chickpea */}
          <path
            d="M32 29c8 0 13 6 13 13s-5 13-13 13c-7 0-13-5-13-12 0-5 4-9 8-11 1.5-.8 3-3 5-3Z"
            fill="url(#mm-cg-gram-1)"
            stroke="#78350F"
            strokeWidth="0.9"
            strokeOpacity="0.3"
          />
          {/* Characteristic chickpea beak creases & glossy specular highlights */}
          <path
            d="M29 33c1.5 2 3.5 3.5 5 5.5"
            stroke="#78350F"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeOpacity="0.35"
            fill="none"
          />
          <ellipse
            cx="18"
            cy="24.5"
            rx="3.4"
            ry="2.2"
            transform="rotate(-24 18 24.5)"
            fill="#FFFBEB"
            fillOpacity="0.58"
          />
          <ellipse
            cx="42"
            cy="25"
            rx="3.2"
            ry="2.1"
            transform="rotate(-20 42 25)"
            fill="#FFFBEB"
            fillOpacity="0.52"
          />
          <ellipse
            cx="27"
            cy="36"
            rx="3.6"
            ry="2.3"
            transform="rotate(-22 27 36)"
            fill="#FFFBEB"
            fillOpacity="0.62"
          />
        </svg>
      );

    case "groundnut":
      // Sculpted pair of matte golden-tan peanut pods
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <linearGradient id="mm-cg-gn-main" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#E6C296" />
              <stop offset="55%" stopColor="#C99762" />
              <stop offset="100%" stopColor="#8C5E35" />
            </linearGradient>
            <linearGradient id="mm-cg-gn-back" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#D7AE7E" />
              <stop offset="100%" stopColor="#7C502B" />
            </linearGradient>
          </defs>
          {/* Back angled pod */}
          <g transform="rotate(28 40 36)">
            <path
              d="M40 16c6.5 0 11 4.5 11 10.5 0 3.2-1.8 5.8-1.8 8.5s1.8 5.2 1.8 8.5c0 6-4.5 10.5-11 10.5s-11-4.5-11-10.5c0-3.3 1.8-5.8 1.8-8.5s-1.8-5.3-1.8-8.5C29 20.5 33.5 16 40 16Z"
              fill="url(#mm-cg-gn-back)"
            />
          </g>
          {/* Front textured pod */}
          <g transform="rotate(-32 28 32)">
            <path
              d="M28 11c7.2 0 12 5 12 11.5 0 3.8-2.2 6.8-2.2 9.5s2.2 5.7 2.2 9.5C40 48 35.2 53 28 53s-12-5-12-11.5c0-3.8 2.2-6.8 2.2-9.5s-2.2-5.7-2.2-9.5C16 16 20.8 11 28 11Z"
              fill="url(#mm-cg-gn-main)"
            />
            <path
              d="M22 20h12M23 26h10M24 32h8M23 38h10M22 44h12"
              stroke="#7C502B"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeOpacity="0.32"
            />
            <ellipse cx="23.5" cy="21" rx="3" ry="5.5" fill="#FDEFD8" fillOpacity="0.4" />
            <ellipse cx="23.5" cy="40" rx="2.8" ry="5" fill="#FDEFD8" fillOpacity="0.32" />
          </g>
        </svg>
      );

    case "sugarcane":
      // Two thick glossy-satin segmented light-emerald & golden-green sugarcane stalks at ~25 deg
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <linearGradient id="mm-cg-sc-a" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#A3E635" />
              <stop offset="45%" stopColor="#4D7C0F" />
              <stop offset="100%" stopColor="#365314" />
            </linearGradient>
            <linearGradient id="mm-cg-sc-b" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#D9F99D" />
              <stop offset="45%" stopColor="#65A30D" />
              <stop offset="100%" stopColor="#3F6212" />
            </linearGradient>
          </defs>
          {/* Back leaf tuft */}
          <path d="M37 14c8-6 16-6 21-1-8 1-14 4-18 8Z" fill="#059669" />
          <path d="M27 11c-8-6-16-5-20 1 7 1 13 3 18 7Z" fill="#10B981" />
          {/* Back thicker stalk */}
          <g transform="rotate(24 38 35)">
            <rect x="31" y="9" width="13" height="48" rx="6" fill="url(#mm-cg-sc-a)" />
            <path
              d="M31 22h13M31 35h13M31 47h13"
              stroke="#ECFCCB"
              strokeWidth="2.8"
              strokeOpacity="0.82"
            />
            <path
              d="M31 23.5h13M31 36.5h13M31 48.5h13"
              stroke="#365314"
              strokeWidth="1.2"
              strokeOpacity="0.55"
            />
            <rect
              x="33.5"
              y="12"
              width="2.8"
              height="42"
              rx="1.4"
              fill="#FFFFFF"
              fillOpacity="0.22"
            />
          </g>
          {/* Front thicker stalk */}
          <g transform="rotate(14 25 34)">
            <rect x="17" y="7" width="14.5" height="50" rx="6.5" fill="url(#mm-cg-sc-b)" />
            <path
              d="M17 20h14.5M17 34h14.5M17 47h14.5"
              stroke="#F7FEE7"
              strokeWidth="3"
              strokeOpacity="0.88"
            />
            <path
              d="M17 21.8h14.5M17 35.8h14.5M17 48.8h14.5"
              stroke="#3F6212"
              strokeWidth="1.3"
              strokeOpacity="0.55"
            />
            <rect
              x="20"
              y="10"
              width="3.2"
              height="44"
              rx="1.6"
              fill="#FFFFFF"
              fillOpacity="0.28"
            />
          </g>
        </svg>
      );

    case "banana":
      // Curved lush bunch of satin yellow-gold bananas with emerald tips
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <linearGradient id="mm-cg-bn-1" x1="10%" y1="0%" x2="90%" y2="100%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="55%" stopColor="#FACC15" />
              <stop offset="100%" stopColor="#CA8A04" />
            </linearGradient>
            <linearGradient id="mm-cg-bn-2" x1="10%" y1="0%" x2="90%" y2="100%">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="65%" stopColor="#EAB308" />
              <stop offset="100%" stopColor="#A16207" />
            </linearGradient>
          </defs>
          {/* Back banana */}
          <path
            d="M44 12c4 15-4 32-24 40-3 1.2-5-2-2.5-4.2C31 36 37 25 38 12c.3-2.5 5.2-2.5 6 0Z"
            fill="url(#mm-cg-bn-2)"
          />
          {/* Middle banana */}
          <path
            d="M39 11c5 16-3 34-26 42-3.2 1.1-5.5-2.2-2.6-4.4C25 37 32 25 33 11c.3-2.8 5.2-2.8 6 0Z"
            fill="url(#mm-cg-bn-1)"
          />
          {/* Front bright banana */}
          <path
            d="M48 15c3 15-6 31-26 36-3.2.8-4.8-2.4-2.2-4.2 13-9 20-19 22-32 .4-2.4 5.7-2 6.2.4Z"
            fill="url(#mm-cg-bn-1)"
          />
          {/* Soft highlight */}
          <path
            d="M38 20c-1 10-7 20-18 27"
            fill="none"
            stroke="#FFFBEB"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeOpacity="0.65"
          />
          {/* Emerald crown stem */}
          <path d="M35 12c1-4 4-6 8-5l3 8-11-3Z" fill="#059669" />
        </svg>
      );

    case "turmeric":
      // Sculpted turmeric rhizome cluster with warm saffron-amber cut slice + emerald leaf
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <linearGradient id="mm-cg-tm-root" x1="10%" y1="15%" x2="90%" y2="85%">
              <stop offset="0%" stopColor="#FBBF24" />
              <stop offset="55%" stopColor="#D97706" />
              <stop offset="100%" stopColor="#92400E" />
            </linearGradient>
            <radialGradient id="mm-cg-tm-cut" cx="40%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="45%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#C2410C" />
            </radialGradient>
          </defs>
          <path d="M14 27c2-11 10-18 21-19-2 11-10 18-21 19Z" fill="#10B981" />
          {/* Main horizontal rhizome body */}
          <rect
            x="9"
            y="26"
            width="38"
            height="19"
            rx="9.5"
            transform="rotate(-12 28 35)"
            fill="url(#mm-cg-tm-root)"
          />
          {/* Secondary finger */}
          <rect
            x="21"
            y="38"
            width="28"
            height="14"
            rx="7"
            transform="rotate(8 35 45)"
            fill="url(#mm-cg-tm-root)"
          />
          {/* Growth ring lines */}
          <path
            d="M18 29l2 14M26 27l2 14M34 25l2 14"
            stroke="#78350F"
            strokeWidth="1.5"
            strokeOpacity="0.32"
            strokeLinecap="round"
          />
          {/* Vibrant saffron cut cross-section */}
          <ellipse cx="47" cy="31" rx="9" ry="10.5" fill="#B45309" />
          <ellipse cx="46.5" cy="31" rx="7.2" ry="8.5" fill="url(#mm-cg-tm-cut)" />
          <ellipse cx="46.5" cy="31" rx="3.4" ry="4" fill="#FDE047" fillOpacity="0.7" />
        </svg>
      );

    case "pomegranate":
      // Plump deep ruby-matte pomegranate fruit with sculpted crown & emerald leaf
      return (
        <svg viewBox="0 0 64 64" className="size-full" aria-hidden="true">
          <defs>
            <radialGradient id="mm-cg-pom-body" cx="34%" cy="30%" r="72%">
              <stop offset="0%" stopColor="#FB7185" />
              <stop offset="40%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#881337" />
            </radialGradient>
          </defs>
          <path d="M36 16c8-6 17-5 21 2-8 5-16 4-21-2Z" fill="#059669" />
          {/* Crown */}
          <path d="M23 18l3-9 5 5 5-5 4 9H23Z" fill="#9F1239" />
          {/* Plump body */}
          <circle cx="31.5" cy="36.5" r="20.5" fill="url(#mm-cg-pom-body)" />
          {/* Soft studio top-left highlight */}
          <ellipse
            cx="23.5"
            cy="28"
            rx="6.2"
            ry="4.2"
            transform="rotate(-32 23.5 28)"
            fill="#FFE4E6"
            fillOpacity="0.52"
          />
        </svg>
      );

    case "onion":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path d="M16 4c1 3 1.5 5 0 7-1.5-2-1-4 0-7Z" fill="#059669" />
          <path
            d="M16 9c-5.8 2.2-9 6.6-9 11.4 0 4.6 3.8 7.6 9 7.6s9-3 9-7.6c0-4.8-3.2-9.2-9-11.4Z"
            fill="#A8385D"
          />
          <path
            d="M16 10.2c-3.1 2.2-4.8 5.9-4.8 10.1 0 3.7 1.8 6.3 4.8 7.4 3-1.1 4.8-3.7 4.8-7.4 0-4.2-1.7-7.9-4.8-10.1Z"
            fill="#C95679"
          />
        </svg>
      );

    case "tomato":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <circle cx="16" cy="18.5" r="9.5" fill="#DC2626" />
          <ellipse
            cx="12.5"
            cy="15.5"
            rx="2.6"
            ry="1.5"
            transform="rotate(-28 12.5 15.5)"
            fill="#FCA5A5"
            fillOpacity="0.6"
          />
          <path
            d="M16 7.5v3.5m0 0-4.5-1.5m4.5 1.5 4.5-1.5m-4.5 1.5-2.8 2.6m2.8-2.6 2.8 2.6"
            stroke="#15803D"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "potato":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M8.5 17.8c-.4-4.7 3.4-9.3 8.8-9.8 5-.5 8.6 2.8 8.2 7.5-.4 4.8-4.2 8.9-9.5 9-4.8.1-7.2-2.6-7.5-6.7Z"
            fill="#C69355"
          />
          <circle cx="13.5" cy="18.5" r="1" fill="#8C5E2A" />
          <circle cx="18.8" cy="16.2" r="0.9" fill="#8C5E2A" />
        </svg>
      );

    case "wheat":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path d="M16 27V7" stroke="#B45309" strokeWidth="1.8" strokeLinecap="round" />
          <ellipse
            cx="12.5"
            cy="11"
            rx="2.3"
            ry="3.8"
            transform="rotate(-32 12.5 11)"
            fill="#EAB308"
          />
          <ellipse
            cx="19.5"
            cy="11"
            rx="2.3"
            ry="3.8"
            transform="rotate(32 19.5 11)"
            fill="#D97706"
          />
          <ellipse
            cx="12.2"
            cy="16.2"
            rx="2.4"
            ry="3.9"
            transform="rotate(-32 12.2 16.2)"
            fill="#F59E0B"
          />
          <ellipse
            cx="19.8"
            cy="16.2"
            rx="2.4"
            ry="3.9"
            transform="rotate(32 19.8 16.2)"
            fill="#EAB308"
          />
        </svg>
      );

    case "cotton":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M10 20c1.5 3.8 4 5.2 6 5.2s4.5-1.4 6-5.2l-3.4 1.3L16 19l-2.6 2.3L10 20Z"
            fill="#1F2937"
          />
          <circle cx="11.8" cy="15.4" r="4.6" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="0.8" />
          <circle cx="20.2" cy="15.4" r="4.6" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="0.8" />
          <circle cx="16" cy="11.2" r="4.9" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="0.8" />
          <circle cx="16" cy="16.4" r="4.2" fill="#FFFFFF" />
        </svg>
      );

    case "soyabean":
    case "soybean":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path d="M8 22c1-7 7-13 15-14 1.5 6-3 14-11 16-2 .5-4-.5-4-2Z" fill="#16A34A" />
          <circle cx="12.5" cy="19.5" r="2.6" fill="#FDE047" />
          <circle cx="17" cy="15.8" r="2.6" fill="#FEF08A" />
          <circle cx="21" cy="11.8" r="2.3" fill="#FDE047" />
        </svg>
      );

    case "grapes":
      return (
        <svg viewBox="0 0 32 32" className="size-full" aria-hidden="true">
          <path
            d="M16 6v4m0 0c2-1.8 4.2-2 5.8-1"
            stroke="#15803D"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="12.5" cy="13.5" r="3" fill="#6D28D9" />
          <circle cx="19.5" cy="13.5" r="3" fill="#5B21B6" />
          <circle cx="16" cy="14.5" r="3.1" fill="#7C3AED" />
          <circle cx="13.8" cy="18.8" r="3" fill="#5B21B6" />
          <circle cx="18.2" cy="18.8" r="3" fill="#6D28D9" />
          <circle cx="16" cy="23.2" r="2.9" fill="#4C1D95" />
        </svg>
      );

    default:
      return <span className="text-2xl leading-none">{emoji ?? "🌱"}</span>;
  }
});

export type CropStudioIconProps = {
  /** Crop id or any English / Marathi / Hindi name. */
  id: string;
  className?: string;
  /** Load eagerly (first visible tiles). */
  eager?: boolean;
  /** Replacement art when the 3D `.webp` is absent from the build manifest. */
  fallback?: ReactNode;
  emoji?: string;
};

/**
 * Renders the transparent 3D studio `.webp` crop render. Only requests files that exist in the
 * build manifest (zero 404s); otherwise renders rich shaded inline fallback art, never a broken image.
 */
export function CropStudioIcon({
  id,
  className = "size-12",
  eager = false,
  fallback,
  emoji,
}: CropStudioIconProps) {
  const slug = resolveCropStudioSlug(id);
  const [imgFailed, setImgFailed] = useState(false);
  const shadowClass =
    "drop-shadow-[0_6px_12px_rgba(0,0,0,0.12)] dark:drop-shadow-[0_6px_14px_rgba(0,0,0,0.48)]";
  const canLoadWebp =
    Boolean(slug) &&
    !imgFailed &&
    !failedStudioSlugs.has(slug!) &&
    VERIFIED_STUDIO_SLUGS.has(slug!) &&
    isDiagnoseAssetAvailable(slug!);

  if (canLoadWebp && slug) {
    return (
      <img
        src={`/assets/diagnose/${slug}.webp`}
        alt=""
        width={96}
        height={96}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        draggable={false}
        onError={() => {
          failedStudioSlugs.add(slug);
          setImgFailed(true);
        }}
        className={`${className} pointer-events-none select-none object-contain ${shadowClass}`}
      />
    );
  }
  const key = id.trim().toLowerCase();
  const normKey =
    key === "green chilli" || key === "chillies"
      ? "chilli"
      : key === "rice"
        ? "paddy"
        : key === "arhar" || key === "tur / arhar"
          ? "tur"
          : key === "chana" || key === "chickpea"
            ? "gram"
            : key === "peanut"
              ? "groundnut"
              : key === "corn"
                ? "maize"
                : key === "sorghum"
                  ? "jowar"
                  : key === "pearl millet"
                    ? "bajra"
                    : key;
  return (
    <span className={`${className} inline-flex items-center justify-center ${shadowClass}`}>
      {fallback ?? <CropGlyphFallback id={normKey} {...(emoji ? { emoji } : {})} />}
    </span>
  );
}
