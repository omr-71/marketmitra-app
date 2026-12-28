import { memo } from "react";

type EquipmentObjectArtProps = {
  resourceType: string;
  customLabel?: string | null;
  className?: string;
};

/**
 * Cohesive multi-tone studio-style vector object illustrations for all 20 Mitra Link
 * equipment categories + agricultural drone & custom machinery.
 * Palette: MarketMitra botanical emerald (#059669 / #10B981 / #34D399),
 * graphite-slate (#1E293B / #334155 / #64748B), and crisp highlights (#FFFFFF / #E2E8F0).
 * Rendered automatically whenever a WebP studio render isn't present on disk — zero bare letters!
 */
export const EquipmentObjectArt = memo(function EquipmentObjectArt({
  resourceType,
  customLabel,
  className = "size-[74%]",
}: EquipmentObjectArtProps) {
  const key = resourceType.trim().toLowerCase();
  const isDrone = Boolean(customLabel && /drone|uav|ड्रोन/i.test(customLabel));

  const renderShape = () => {
    if (isDrone) {
      return (
        <g>
          {/* Rotor arms */}
          <path
            d="M12 17L24 22L36 17M14 28L24 23L34 28"
            stroke="#334155"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* 4 Rotor discs */}
          <ellipse
            cx="11"
            cy="15.5"
            rx="6"
            ry="2"
            fill="#94A3B8"
            fillOpacity="0.65"
            stroke="#475569"
            strokeWidth="1.2"
          />
          <ellipse
            cx="37"
            cy="15.5"
            rx="6"
            ry="2"
            fill="#94A3B8"
            fillOpacity="0.65"
            stroke="#475569"
            strokeWidth="1.2"
          />
          <ellipse
            cx="13"
            cy="27.5"
            rx="5"
            ry="1.7"
            fill="#94A3B8"
            fillOpacity="0.55"
            stroke="#475569"
            strokeWidth="1.1"
          />
          <ellipse
            cx="35"
            cy="27.5"
            rx="5"
            ry="1.7"
            fill="#94A3B8"
            fillOpacity="0.55"
            stroke="#475569"
            strokeWidth="1.1"
          />
          {/* Central emerald spray tank */}
          <rect x="19" y="18" width="10" height="8" rx="3" fill="#059669" />
          <rect x="20.5" y="19.3" width="7" height="2" rx="1" fill="#34D399" />
          {/* Landing skids & spray bar */}
          <path
            d="M18 26L16 33H32L30 26"
            stroke="#1E293B"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M13 33H35" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
          {/* Subtle spray mist */}
          <path
            d="M16 35.5L14.5 38M24 35.5V38.5M32 35.5L33.5 38"
            stroke="#34D399"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      );
    }

    switch (key) {
      case "tractor":
        return (
          <g>
            {/* Exhaust pipe */}
            <path
              d="M31 19V11.5C31 10.6 31.8 10 32.8 10"
              stroke="#334155"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* Cab frame & glass */}
            <path
              d="M13 22V12.5C13 11.4 13.9 10.5 15 10.5H23.5C24.4 10.5 25.1 11.1 25.3 12L27 20"
              fill="#E2E8F0"
              stroke="#334155"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M15.5 13H22.8L24.2 19.5H15.5V13Z" fill="#FFFFFF" fillOpacity="0.85" />
            {/* Tractor emerald body & hood */}
            <path
              d="M12 21H36.5C38.2 21 39.5 22.3 39.5 24V29.5C39.5 30.6 38.6 31.5 37.5 31.5H12V21Z"
              fill="#059669"
            />
            <rect x="27" y="22.5" width="9.5" height="2.2" rx="1.1" fill="#34D399" />
            <circle cx="38" cy="25" r="1.4" fill="#FEF08A" />
            {/* Rear fender */}
            <path
              d="M8.5 25C8.5 19.8 12.6 16.5 17.5 16.5C21.2 16.5 24 18.8 25 22"
              stroke="#047857"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            {/* Large rear tire */}
            <circle cx="16.5" cy="30.5" r="8.2" fill="#1E293B" />
            <circle cx="16.5" cy="30.5" r="4.2" fill="#E2E8F0" />
            <circle cx="16.5" cy="30.5" r="1.8" fill="#059669" />
            {/* Smaller front tire */}
            <circle cx="35.5" cy="33.2" r="5.2" fill="#1E293B" />
            <circle cx="35.5" cy="33.2" r="2.4" fill="#E2E8F0" />
            <circle cx="35.5" cy="33.2" r="1" fill="#059669" />
          </g>
        );

      case "rotavator":
        return (
          <g>
            {/* 3-point hitch A-frame */}
            <path
              d="M17 20L24 10L31 20"
              stroke="#334155"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="24" cy="10.5" r="2" fill="#059669" />
            {/* Gearbox */}
            <rect x="20.5" y="15.5" width="7" height="5.5" rx="1.5" fill="#1E293B" />
            {/* Main emerald hood deck */}
            <path
              d="M9 22.5C9 20.6 10.6 19 12.5 19H35.5C37.4 19 39 20.6 39 22.5V27.5H9V22.5Z"
              fill="#059669"
            />
            <rect x="12" y="21" width="24" height="2.2" rx="1.1" fill="#34D399" />
            {/* Side skids */}
            <rect x="8.5" y="24" width="3" height="10" rx="1.5" fill="#334155" />
            <rect x="36.5" y="24" width="3" height="10" rx="1.5" fill="#334155" />
            {/* Rotor axle & curved L-blades */}
            <line
              x1="11.5"
              y1="31"
              x2="36.5"
              y2="31"
              stroke="#475569"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d="M15 27.5V34.5L13 36M21 27.5V34.5L19 36M27 27.5V34.5L25 36M33 27.5V34.5L31 36"
              stroke="#1E293B"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );

      case "harvester":
        return (
          <g>
            {/* Grain unloading pipe */}
            <path d="M24 15L12 10.5" stroke="#334155" strokeWidth="2.5" strokeLinecap="round" />
            {/* Cab & body */}
            <path
              d="M11 17.5C11 15.8 12.3 14.5 14 14.5H29C31 14.5 32.5 15.8 33 17.8L35 26H11V17.5Z"
              fill="#059669"
            />
            <path d="M26 16.5H31.2L32.8 22H26V16.5Z" fill="#E2E8F0" />
            <rect x="13.5" y="17.5" width="9.5" height="2.4" rx="1.2" fill="#34D399" />
            {/* Cutter header & reel */}
            <path d="M33 25L40 28.5V33.5H32.5L33 25Z" fill="#334155" />
            <circle cx="38.5" cy="27.5" r="4.2" fill="none" stroke="#10B981" strokeWidth="2" />
            <path d="M38.5 23.3V31.7M34.3 27.5H42.7" stroke="#10B981" strokeWidth="1.5" />
            {/* Chassis & wheels */}
            <rect x="11" y="26" width="22" height="4.5" rx="1.5" fill="#047857" />
            <circle cx="27" cy="33" r="5.6" fill="#1E293B" />
            <circle cx="27" cy="33" r="2.6" fill="#E2E8F0" />
            <circle cx="15" cy="34.2" r="4.2" fill="#1E293B" />
            <circle cx="15" cy="34.2" r="1.9" fill="#E2E8F0" />
          </g>
        );

      case "sprayer":
        return (
          <g>
            {/* Pressurized emerald tank */}
            <rect x="11" y="14" width="16" height="22" rx="4.5" fill="#059669" />
            <rect x="13.5" y="17.5" width="11" height="3.2" rx="1.6" fill="#34D399" />
            {/* Tank cap & handle */}
            <rect x="16" y="10.5" width="6" height="3.5" rx="1.2" fill="#1E293B" />
            <path
              d="M11 19H8.5C7.7 19 7 19.7 7 20.5V29.5C7 30.3 7.7 31 8.5 31H11"
              stroke="#334155"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Flexible hose + lance */}
            <path
              d="M27 30C31 30 31.5 24 34 21L38.5 16.5"
              stroke="#1E293B"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <circle cx="38.5" cy="16.5" r="1.8" fill="#059669" />
            {/* Spray mist fan */}
            <path
              d="M40.5 12.5L43 10.5M41.5 16.5H44.5M40.5 20.5L43 22.5"
              stroke="#10B981"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </g>
        );

      case "seed_drill":
        return (
          <g>
            {/* Wide seed hopper */}
            <path d="M11 13H37L34.5 23H13.5L11 13Z" fill="#059669" />
            <rect x="13.5" y="15.2" width="21" height="2.2" rx="1.1" fill="#34D399" />
            {/* Toolbar frame */}
            <rect x="9.5" y="23" width="29" height="3.2" rx="1.5" fill="#1E293B" />
            {/* 4 seed tubes & soil openers */}
            <path
              d="M16 26.2V35.5L14.5 37M21.5 26.2V35.5L20 37M27 26.2V35.5L25.5 37M32.5 26.2V35.5L31 37"
              stroke="#334155"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Side gauge wheels */}
            <circle cx="11" cy="31.5" r="4" fill="#1E293B" />
            <circle cx="11" cy="31.5" r="1.7" fill="#E2E8F0" />
            <circle cx="37" cy="31.5" r="4" fill="#1E293B" />
            <circle cx="37" cy="31.5" r="1.7" fill="#E2E8F0" />
          </g>
        );

      case "plough":
        return (
          <g>
            {/* 3-point hitch tower */}
            <path
              d="M12 22V12.5H16.5L20 22"
              stroke="#334155"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Heavy angled main beam */}
            <path d="M10 21.5L38 25.5" stroke="#059669" strokeWidth="4" strokeLinecap="round" />
            {/* 3 curved mouldboard shares */}
            <path
              d="M17 22.5V29.5C17 32.5 14 34.5 11.5 35.5L18.5 36C21 35 22 32 22 29V23.2"
              fill="#1E293B"
            />
            <path
              d="M26 24V31C26 34 23 36 20.5 36.8L27.5 37.2C30 36.2 31 33.2 31 30.2V24.6"
              fill="#059669"
            />
            <path
              d="M34.5 25.2V31.5C34.5 34.2 32 36 29.8 36.8L36 37.2C38.2 36.2 39 33.5 39 30.8V25.8"
              fill="#1E293B"
            />
          </g>
        );

      case "thresher":
        return (
          <g>
            {/* Feed hopper */}
            <path
              d="M11 11H22L20 19H13L11 11Z"
              fill="#34D399"
              stroke="#059669"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            {/* Main drum body */}
            <rect x="12" y="18.5" width="21" height="14" rx="4" fill="#059669" />
            <circle cx="22.5" cy="25.5" r="4.5" fill="#047857" stroke="#34D399" strokeWidth="1.6" />
            {/* Blower chute */}
            <path d="M33 21L39.5 17V24.5L33 26.5V21Z" fill="#334155" />
            {/* Wheels */}
            <circle cx="16.5" cy="34.5" r="4" fill="#1E293B" />
            <circle cx="16.5" cy="34.5" r="1.6" fill="#E2E8F0" />
            <circle cx="29.5" cy="34.5" r="4" fill="#1E293B" />
            <circle cx="29.5" cy="34.5" r="1.6" fill="#E2E8F0" />
          </g>
        );

      case "water_pump":
        return (
          <g>
            {/* Discharge vertical pipe */}
            <path
              d="M32 20V12H36.5"
              stroke="#334155"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Water drop */}
            <path
              d="M39.5 14.5C39.5 14.5 42 17.5 42 19.2C42 20.6 40.9 21.7 39.5 21.7C38.1 21.7 37 20.6 37 19.2C37 17.5 39.5 14.5 39.5 14.5Z"
              fill="#10B981"
            />
            {/* Motor housing with cooling fins */}
            <rect x="9" y="19" width="16.5" height="13" rx="3.5" fill="#059669" />
            <path
              d="M12.5 22H22M12.5 25.5H22M12.5 29H22"
              stroke="#34D399"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            {/* Pump volute casing */}
            <circle cx="31.5" cy="26" r="6.8" fill="#1E293B" />
            <circle cx="31.5" cy="26" r="3" fill="#CBD5E1" />
            {/* Mounting base */}
            <rect x="8.5" y="33" width="28" height="3.2" rx="1.6" fill="#334155" />
          </g>
        );

      case "transport":
        return (
          <g>
            {/* Trolley cargo bed */}
            <path d="M10 15H33C34.4 15 35.5 16.1 35.5 17.5V28.5H10V15Z" fill="#059669" />
            {/* Side rib slats */}
            <path d="M16 15V28.5M22.5 15V28.5M29 15V28.5" stroke="#047857" strokeWidth="1.8" />
            <rect x="10" y="15" width="25.5" height="2.8" rx="1.2" fill="#34D399" />
            {/* Chassis & drawbar */}
            <path
              d="M10 29H40.5L42 26.5"
              stroke="#334155"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Dual heavy trolley wheels */}
            <circle cx="17.5" cy="33" r="5.2" fill="#1E293B" />
            <circle cx="17.5" cy="33" r="2.3" fill="#E2E8F0" />
            <circle cx="29.5" cy="33" r="5.2" fill="#1E293B" />
            <circle cx="29.5" cy="33" r="2.3" fill="#E2E8F0" />
          </g>
        );

      case "mandi_ride":
        return (
          <g>
            {/* Produce cargo bed */}
            <rect x="8.5" y="17.5" width="19" height="12.5" rx="2.5" fill="#059669" />
            <rect x="11" y="15" width="14" height="3.5" rx="1.5" fill="#34D399" />
            {/* Pickup cab */}
            <path d="M27.5 19H34.5C36 19 37.3 19.9 38 21.2L40.5 26V30H27.5V19Z" fill="#1E293B" />
            <path d="M29.8 20.8H34.5L36.5 24.8H29.8V20.8Z" fill="#E2E8F0" />
            {/* Wheels */}
            <circle cx="16" cy="32.5" r="4.6" fill="#1E293B" />
            <circle cx="16" cy="32.5" r="2" fill="#FFFFFF" />
            <circle cx="34.5" cy="32.5" r="4.6" fill="#1E293B" />
            <circle cx="34.5" cy="32.5" r="2" fill="#FFFFFF" />
          </g>
        );

      case "labour":
        return (
          <g>
            {/* Secondary helper */}
            <circle cx="32.5" cy="17" r="4.2" fill="#64748B" />
            <path
              d="M26 34.5C26 29.5 28.8 26.5 32.5 26.5C36.2 26.5 39 29.5 39 34.5V36H26V34.5Z"
              fill="#475569"
            />
            {/* Primary farmer / worker */}
            <path d="M12.5 14.5C14.8 11.2 23.2 11.2 25.5 14.5H12.5Z" fill="#047857" />
            <circle cx="19" cy="18.2" r="4.8" fill="#1E293B" />
            <path
              d="M10.5 36C10.5 29.8 14.2 25.8 19 25.8C23.8 25.8 27.5 29.8 27.5 36V37H10.5V36Z"
              fill="#059669"
            />
            <path
              d="M16.5 26.2L19 30L21.5 26.2"
              stroke="#34D399"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );

      case "crates":
        return (
          <g>
            {/* Back crate */}
            <rect x="13" y="11" width="22" height="12" rx="2.5" fill="#10B981" />
            <rect x="16" y="14.5" width="6.5" height="3.5" rx="1" fill="#ECFDF5" />
            <rect x="25.5" y="14.5" width="6.5" height="3.5" rx="1" fill="#ECFDF5" />
            {/* Front crate */}
            <rect
              x="10"
              y="21.5"
              width="28"
              height="15"
              rx="3"
              fill="#059669"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            <rect x="14" y="25.8" width="8" height="4.2" rx="1.2" fill="#ECFDF5" />
            <rect x="26" y="25.8" width="8" height="4.2" rx="1.2" fill="#ECFDF5" />
            <rect x="10" y="21.5" width="28" height="2.8" rx="1.2" fill="#047857" />
          </g>
        );

      case "tarpaulin":
        return (
          <g>
            {/* Layered folded sheet */}
            <path d="M10 17L24 11.5L38 17L24 22.5L10 17Z" fill="#34D399" />
            <path d="M10 23L24 28.5L38 23V17L24 22.5L10 17V23Z" fill="#059669" />
            <path d="M10 29L24 34.5L38 29V24L24 29.5L10 24V29Z" fill="#1E293B" />
            {/* Grommet rings */}
            <circle cx="15" cy="17" r="1.4" fill="#FFFFFF" />
            <circle cx="33" cy="17" r="1.4" fill="#FFFFFF" />
          </g>
        );

      case "hand_tools":
        return (
          <g>
            {/* Spade */}
            <path d="M14 12L31 29" stroke="#334155" strokeWidth="3" strokeLinecap="round" />
            <path
              d="M28 26L36.5 34.5C37.5 35.5 37 37 35.5 37.5L30.5 35.5L26 30.5L28 26Z"
              fill="#059669"
            />
            {/* Sickle */}
            <path
              d="M33 13C26.5 11.5 21 15.5 21 22"
              stroke="#1E293B"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path d="M21 22L14 34" stroke="#10B981" strokeWidth="3.6" strokeLinecap="round" />
          </g>
        );

      case "implements":
        return (
          <g>
            {/* Cultivator toolbar */}
            <path
              d="M19 19L24 12L29 19"
              stroke="#334155"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect x="9" y="18.5" width="30" height="4.5" rx="2" fill="#059669" />
            {/* 5 S-tines */}
            <path
              d="M13 23C13 28 11 30 12 34.5M18.5 23C18.5 28 16.5 30 17.5 34.5M24 23C24 28 22 30 23 34.5M29.5 23C29.5 28 27.5 30 28.5 34.5M35 23C35 28 33 30 34 34.5"
              stroke="#1E293B"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        );

      case "weighing_equipment":
        return (
          <g>
            {/* Display head */}
            <rect x="26" y="10.5" width="12.5" height="8" rx="2" fill="#1E293B" />
            <rect x="28" y="12.5" width="8.5" height="4" rx="1" fill="#34D399" />
            {/* Vertical column */}
            <path d="M32 18.5V31.5" stroke="#334155" strokeWidth="2.8" strokeLinecap="round" />
            {/* Steel weigh platform */}
            <rect x="9.5" y="29" width="26.5" height="6" rx="2" fill="#059669" />
            <rect x="12" y="30.5" width="21.5" height="1.8" rx="0.9" fill="#34D399" />
            <path
              d="M12.5 35V37.2M33 35V37.2"
              stroke="#1E293B"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </g>
        );

      case "irrigation_pipes":
        return (
          <g>
            {/* Coiled HDPE pipe */}
            <circle cx="24" cy="24" r="12.5" fill="none" stroke="#1E293B" strokeWidth="4.2" />
            <circle cx="24" cy="24" r="7.2" fill="none" stroke="#059669" strokeWidth="3.6" />
            {/* Coupler flange */}
            <rect x="31" y="28.5" width="8.5" height="4.8" rx="1.6" fill="#10B981" />
          </g>
        );

      case "storage_bags":
        return (
          <g>
            {/* Tied grain sack */}
            <path d="M18 11.5L21 15.5H27L30 11.5L26 10.5L24 12.5L22 10.5L18 11.5Z" fill="#047857" />
            <path
              d="M16 17.5C12.5 21 12 28.5 13.5 33.5C14.3 35.8 16.5 37 19 37H29C31.5 37 33.7 35.8 34.5 33.5C36 28.5 35.5 21 32 17.5H16Z"
              fill="#059669"
            />
            {/* Tie cord & label band */}
            <rect x="17" y="15.5" width="14" height="2.6" rx="1.3" fill="#1E293B" />
            <rect x="16.5" y="24" width="15" height="5" rx="1.8" fill="#ECFDF5" />
            <line
              x1="19.5"
              y1="26.5"
              x2="28.5"
              y2="26.5"
              stroke="#059669"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        );

      case "neem_oil":
      case "neem":
      case "pesticide":
        return (
          <g>
            {/* Bottle cap */}
            <rect x="19" y="8" width="10" height="4.5" rx="1.5" fill="#1E293B" />
            <rect x="20.5" y="12.5" width="7" height="3" fill="#334155" />
            {/* Emerald organic bottle body */}
            <rect x="14" y="15.5" width="20" height="22.5" rx="4.5" fill="#059669" />
            <rect x="16.5" y="19" width="15" height="14" rx="2.5" fill="#ECFDF5" />
            {/* Leaf droplet emblem on label */}
            <path
              d="M24 21.5C21.5 24 20.5 26 20.5 27.5a3.5 3.5 0 0 0 7 0c0-1.5-1-3.5-3.5-6Z"
              fill="#10B981"
            />
            <path d="M24 23.5v5.5" stroke="#ECFDF5" strokeWidth="1.2" strokeLinecap="round" />
          </g>
        );
      case "other_resource":
        return (
          <g>
            {/* Farm supply utility kit */}
            <path
              d="M18 17V14C18 12.9 18.9 12 20 12H28C29.1 12 30 12.9 30 14V17"
              stroke="#334155"
              strokeWidth="2.5"
            />
            <rect x="10.5" y="17" width="27" height="18.5" rx="4" fill="#059669" />
            <rect x="10.5" y="23" width="27" height="3" fill="#047857" />
            <rect x="21" y="21.5" width="6" height="6" rx="1.5" fill="#FFFFFF" />
          </g>
        );

      case "other_machine":
      default:
        return (
          <g>
            {/* Precision mechanical gear + wrench */}
            <circle
              cx="22"
              cy="24"
              r="9"
              fill="none"
              stroke="#059669"
              strokeWidth="4.2"
              strokeDasharray="4.5 2.8"
            />
            <circle cx="22" cy="24" r="5.2" fill="#059669" />
            <circle cx="22" cy="24" r="2.2" fill="#FFFFFF" />
            <path
              d="M29.5 16.5L37.5 34.5"
              stroke="#1E293B"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <circle cx="30" cy="16" r="3.4" fill="#34D399" stroke="#1E293B" strokeWidth="1.6" />
          </g>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none transition-transform duration-200 ease-out group-hover:scale-[1.08] group-active:scale-[1.04] ${className}`}
    >
      {/* Subtle grounded shadow ellipse */}
      <ellipse cx="24" cy="40.5" rx="14" ry="2.6" fill="#0F172A" fillOpacity="0.14" />
      {renderShape()}
    </svg>
  );
});

/**
 * Editorial botanical-emerald Hero Machinery Visual for the right side of the
 * `Verified owners & machines` banner whenever `hero-banner.webp` is not yet on disk.
 */
export const EquipmentHeroArt = memo(function EquipmentHeroArt({
  className = "size-full",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 160 120"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      {/* Subtle field contour arcs */}
      <path
        d="M12 102C48 92 112 92 148 102"
        stroke="#10B981"
        strokeOpacity="0.28"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <ellipse cx="82" cy="99" rx="54" ry="7.5" fill="#022C22" fillOpacity="0.28" />

      {/* Exhaust stack */}
      <path
        d="M104 52V28C104 25.5 106.5 23.5 109.5 23.5"
        stroke="#334155"
        strokeWidth="4.5"
        strokeLinecap="round"
      />

      {/* Tractor Cab */}
      <path
        d="M44 56V29C44 25.7 46.7 23 50 23H77C79.8 23 82.2 25 82.8 27.8L88 54"
        fill="#ECFDF5"
        stroke="#065F46"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path d="M51 30H75L79.5 51H51V30Z" fill="#FFFFFF" fillOpacity="0.88" />
      <rect x="40" y="20" width="43" height="5" rx="2.5" fill="#059669" />

      {/* Main emerald tractor chassis & hood */}
      <path
        d="M36 53H121C126.5 53 131 57.5 131 63V79C131 82.3 128.3 85 125 85H36V53Z"
        fill="#059669"
      />
      <rect x="88" y="58" width="32" height="5.5" rx="2.75" fill="#34D399" />
      <rect x="88" y="67.5" width="24" height="3.5" rx="1.75" fill="#047857" />
      <circle cx="126.5" cy="65" r="3.5" fill="#FEF08A" />

      {/* Rear fender arch */}
      <path
        d="M27 68C27 52 39 42 54.5 42C66.5 42 76 49.5 79.5 60"
        stroke="#047857"
        strokeWidth="5.5"
        strokeLinecap="round"
      />

      {/* Large Rear Wheel */}
      <circle cx="53" cy="79" r="22" fill="#0F172A" />
      <circle
        cx="53"
        cy="79"
        r="18"
        fill="none"
        stroke="#334155"
        strokeWidth="2.5"
        strokeDasharray="6 4"
      />
      <circle cx="53" cy="79" r="11" fill="#E2E8F0" />
      <circle cx="53" cy="79" r="4.5" fill="#059669" />

      {/* Front Wheel */}
      <circle cx="116" cy="86" r="14.5" fill="#0F172A" />
      <circle
        cx="116"
        cy="86"
        r="11.5"
        fill="none"
        stroke="#334155"
        strokeWidth="2"
        strokeDasharray="4 3"
      />
      <circle cx="116" cy="86" r="6.8" fill="#E2E8F0" />
      <circle cx="116" cy="86" r="2.8" fill="#059669" />
    </svg>
  );
});
