import "maplibre-gl/dist/maplibre-gl.css";
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type ErrorEvent as MapLibreErrorEvent,
  type GeoJSONSource,
  type MapSourceDataEvent,
  type StyleSpecification,
} from "maplibre-gl";
// Keyless Vite `?url` worker bundle — works identically in Vite dev, Vercel prod, and Capacitor Android `dist-mobile/`.
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Info, MapPin, X } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  buildGeodesicCurveCoordinates,
  computeBearingDeg,
  estimateEtaMinutes,
  formatTripDistance,
  haversineDistanceMeters,
  lerpAngleDeg,
  TRIP_ROUTE_REFETCH_METERS,
  type TripLatLng,
  type TripLivePing,
} from "@/lib/link-trip";
import { getEquipmentAsset, isEquipmentAssetAvailable } from "@/lib/equipment-assets";
import { useReducedMotion } from "@/lib/motion";

if (typeof window !== "undefined" && maplibreWorkerUrl) {
  setWorkerUrl(maplibreWorkerUrl);
}

/** Verified keyless OpenFreeMap vector styles + Esri World Imagery satellite raster tiles. */
export const OPENFREEMAP_LIGHT_STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
export const OPENFREEMAP_DARK_STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
export const ESRI_SATELLITE_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

const styleCache = new Map<string, StyleSpecification>();

/**
 * Defensively detects legacy numeric filter expressions referencing nullable
 * properties like `ref_length` (the exact source of OpenFreeMap `highway-shield-*`
 * console warnings in MapLibre GL v6).
 */
function hasNullableNumericShieldFilter(filter: unknown): boolean {
  if (!Array.isArray(filter)) return false;
  const serialized = JSON.stringify(filter);
  return serialized.includes("ref_length") || serialized.includes("road_shield");
}

function sanitizeAndRefineStyle(
  base: StyleSpecification,
  isDark: boolean,
  satellite: boolean,
): StyleSpecification {
  const cloned = JSON.parse(JSON.stringify(base)) as StyleSpecification;

  if (satellite) {
    cloned.sources = {
      ...cloned.sources,
      "esri-imagery": {
        type: "raster",
        tiles: [ESRI_SATELLITE_TILE_URL],
        tileSize: 256,
        maxzoom: 19,
      },
    };
  }

  const keptLayers = cloned.layers
    // Remove US/broken shield layers & cluttered commercial POI icons -> 0 console warnings
    .filter((layer) => {
      if (/^poi(_|$)/i.test(layer.id)) return false;
      if (/shield/i.test(layer.id)) return false;
      if (hasNullableNumericShieldFilter((layer as { filter?: unknown }).filter)) return false;
      return true;
    })
    .map((layer) => {
      const id = layer.id.toLowerCase();
      const paint = ((layer as { paint?: Record<string, unknown> }).paint ??= {});

      if (satellite) {
        // Keep only crisp roads, boundaries, and place labels over satellite imagery
        if (layer.type === "background") {
          paint["background-color"] = "#0E1318";
        } else if (layer.type === "fill") {
          paint["fill-opacity"] = 0;
        } else if (layer.type === "line") {
          if (id.includes("highway") || id.includes("road") || id.includes("bridge")) {
            if (id.includes("casing")) {
              paint["line-color"] = "rgba(0,0,0,0.55)";
            } else {
              paint["line-color"] = "rgba(255,255,255,0.72)";
            }
          } else if (id.includes("boundary")) {
            paint["line-color"] = "rgba(255,255,255,0.45)";
          } else {
            paint["line-opacity"] = 0.25;
          }
        } else if (layer.type === "symbol") {
          paint["text-color"] = "#FFFFFF";
          paint["text-halo-color"] = "rgba(0,0,0,0.82)";
          paint["text-halo-width"] = 1.4;
        }
        return layer;
      }

      if (layer.type === "background") {
        paint["background-color"] = isDark ? "#0E1318" : "#F2F5F3";
      } else if (layer.type === "fill") {
        if (id.includes("water")) {
          paint["fill-color"] = isDark ? "#12202E" : "#CBE5FA";
        } else if (id.includes("park") || id.includes("wood") || id.includes("grass")) {
          paint["fill-color"] = isDark ? "#101E19" : "#DCFCE7";
        } else if (id.includes("building")) {
          paint["fill-color"] = isDark ? "#17202A" : "#E5EBE7";
        } else if (id.includes("residential") || id.includes("landuse")) {
          paint["fill-color"] = isDark ? "#121820" : "#EDF2EF";
        }
      } else if (layer.type === "line") {
        if (id.includes("highway") || id.includes("road") || id.includes("bridge")) {
          if (isDark) {
            if (id.includes("casing")) {
              paint["line-color"] = "#0B0F14";
            } else if (id.includes("motorway") || id.includes("trunk") || id.includes("primary")) {
              paint["line-color"] = "#44586E";
            } else if (id.includes("secondary") || id.includes("tertiary")) {
              paint["line-color"] = "#334456";
            } else {
              paint["line-color"] = "#24303D";
            }
          } else {
            // Crisp Uber/Swiggy light road hierarchy: white roads with clean slate casing
            if (id.includes("casing")) {
              paint["line-color"] = "#CBD5E1";
            } else if (
              id.includes("motorway") ||
              id.includes("trunk") ||
              id.includes("primary") ||
              id.includes("secondary") ||
              id.includes("tertiary")
            ) {
              paint["line-color"] = "#FFFFFF";
            } else {
              paint["line-color"] = "#FFFFFF";
            }
          }
        } else if (id.includes("boundary")) {
          paint["line-color"] = isDark ? "#2F3E4E" : "#94A3B8";
        } else if (id.includes("water")) {
          paint["line-color"] = isDark ? "#172A3D" : "#93C5FD";
        }
      } else if (layer.type === "symbol") {
        if (isDark) {
          paint["text-color"] = id.includes("place") || id.includes("city") ? "#E2E8F0" : "#94A3B8";
          paint["text-halo-color"] = "#0E1318";
          paint["text-halo-width"] = 1.3;
        } else {
          paint["text-color"] = id.includes("place") || id.includes("city") ? "#0F172A" : "#334155";
          paint["text-halo-color"] = "#FFFFFF";
          paint["text-halo-width"] = 1.4;
        }
      }
      return layer;
    });

  if (satellite) {
    const bgIdx = keptLayers.findIndex((l) => l.type === "background");
    keptLayers.splice(Math.max(0, bgIdx + 1), 0, {
      id: "mm-esri-satellite",
      type: "raster",
      source: "esri-imagery",
      paint: { "raster-opacity": 1, "raster-fade-duration": 180 },
    });
  }

  cloned.layers = keptLayers;
  return cloned;
}

async function fetchCleanStyle(
  isDark: boolean,
  satellite: boolean,
  signal?: AbortSignal,
): Promise<StyleSpecification> {
  const key = `${isDark ? "dark" : "light"}:${satellite ? "sat" : "street"}`;
  const cached = styleCache.get(key);
  if (cached) return cached;

  const url = isDark || satellite ? OPENFREEMAP_DARK_STYLE_URL : OPENFREEMAP_LIGHT_STYLE_URL;
  const res = await fetch(url, { ...(signal ? { signal } : {}) });
  if (!res.ok) throw new Error(`Map style failed: HTTP ${res.status}`);
  const raw = (await res.json()) as StyleSpecification;
  const clean = sanitizeAndRefineStyle(raw, isDark, satellite);
  styleCache.set(key, clean);
  return clean;
}

function useDocumentDarkMode(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== "undefined" ? document.documentElement.classList.contains("dark") : false,
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const html = document.documentElement;
    const sync = () => setIsDark(html.classList.contains("dark"));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  return isDark;
}

const ROUTE_SOURCE_ID = "mm-trip-route-src";
const ROUTE_CASING_ID = "mm-trip-route-casing";
const ROUTE_LINE_ID = "mm-trip-route-line";

function addRouteLayers(map: MapLibreMap, isDark: boolean, isDashed: boolean, satellite: boolean) {
  const emptyGeo: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
  if (!map.getSource(ROUTE_SOURCE_ID)) {
    map.addSource(ROUTE_SOURCE_ID, { type: "geojson", data: emptyGeo });
  }
  if (!map.getLayer(ROUTE_CASING_ID)) {
    map.addLayer({
      id: ROUTE_CASING_ID,
      type: "line",
      source: ROUTE_SOURCE_ID,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": isDark || satellite ? "rgba(14, 19, 24, 0.85)" : "rgba(255, 255, 255, 0.92)",
        "line-width": 8.5,
      },
    });
  }
  if (!map.getLayer(ROUTE_LINE_ID)) {
    map.addLayer({
      id: ROUTE_LINE_ID,
      type: "line",
      source: ROUTE_SOURCE_ID,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": isDark || satellite ? "#10B981" : "#059669",
        "line-width": 4.2,
        ...(isDashed ? { "line-dasharray": [2.2, 2.2] } : {}),
      },
    });
  }
}

function updateRouteData(
  map: MapLibreMap,
  coords: [number, number][],
  isDark: boolean,
  isDashed: boolean,
  satellite: boolean,
) {
  if (!map.isStyleLoaded()) return;
  addRouteLayers(map, isDark, isDashed, satellite);
  const src = map.getSource(ROUTE_SOURCE_ID) as GeoJSONSource | undefined;
  if (!src) return;
  const feature: GeoJSON.FeatureCollection =
    coords.length >= 2
      ? {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: {},
              geometry: { type: "LineString", coordinates: coords },
            },
          ],
        }
      : { type: "FeatureCollection", features: [] };
  src.setData(feature);
  if (map.getLayer(ROUTE_LINE_ID)) {
    map.setPaintProperty(ROUTE_LINE_ID, "line-color", isDark || satellite ? "#10B981" : "#059669");
    map.setPaintProperty(ROUTE_LINE_ID, "line-dasharray", isDashed ? [2.2, 2.2] : [1, 0]);
  }
  if (map.getLayer(ROUTE_CASING_ID)) {
    map.setPaintProperty(
      ROUTE_CASING_ID,
      "line-color",
      isDark || satellite ? "rgba(14, 19, 24, 0.85)" : "rgba(255, 255, 255, 0.92)",
    );
  }
}

function buildDestinationMarkerEl(label: string | null): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "relative flex flex-col items-center pointer-events-none select-none";

  const dotWrap = document.createElement("div");
  dotWrap.className = "relative flex size-10 items-center justify-center";

  const pulse = document.createElement("span");
  pulse.className =
    "mm-trip-pin-pulse absolute left-1/2 top-1/2 size-7 rounded-full bg-emerald-500/45";
  dotWrap.appendChild(pulse);

  const outer = document.createElement("span");
  outer.className =
    "relative z-10 flex size-6 items-center justify-center rounded-full bg-white shadow-[0_4px_14px_rgba(0,0,0,0.4)] ring-2 ring-emerald-600/45";

  const inner = document.createElement("span");
  inner.className = "size-2.5 rounded-full bg-emerald-600";
  outer.appendChild(inner);
  dotWrap.appendChild(outer);
  wrap.appendChild(dotWrap);

  if (label) {
    const tag = document.createElement("span");
    tag.className =
      "mt-0.5 rounded-full border border-emerald-600/30 bg-white/95 px-2 py-0.5 font-sans text-[9.5px] font-bold leading-none text-emerald-900 shadow-xs whitespace-nowrap dark:border-emerald-400/30 dark:bg-[#0E1318]/92 dark:text-emerald-200";
    tag.textContent = label;
    wrap.appendChild(tag);
  }

  return wrap;
}

function buildFarmerLiveMarkerEl(): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "relative flex size-7 items-center justify-center pointer-events-none";
  const ring = document.createElement("span");
  ring.className = "size-4 rounded-full border-2 border-white bg-sky-500 shadow-md";
  wrap.appendChild(ring);
  return wrap;
}

function buildEquipmentMarkerEl(
  resourceType: string,
  expanded: boolean,
): { root: HTMLDivElement; coneEl: HTMLDivElement } {
  const asset = getEquipmentAsset(resourceType);
  const badgeSize = expanded ? "size-12" : "size-10";
  const root = document.createElement("div");
  root.className = "relative flex size-24 items-center justify-center pointer-events-none";

  const coneEl = document.createElement("div");
  coneEl.className =
    "absolute inset-0 flex items-center justify-center transition-opacity duration-200";
  coneEl.style.transform = "rotate(0deg)";
  coneEl.style.willChange = "transform";
  coneEl.innerHTML = `
    <svg width="96" height="96" viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="mmHeadingBeam" cx="50%" cy="50%" r="48%">
          <stop offset="0%" stop-color="#10B981" stop-opacity="0.54" />
          <stop offset="55%" stop-color="#10B981" stop-opacity="0.18" />
          <stop offset="100%" stop-color="#10B981" stop-opacity="0" />
        </radialGradient>
      </defs>
      <path d="M48 48 L24 5 A46 46 0 0 1 72 5 Z" fill="url(#mmHeadingBeam)" />
    </svg>
  `;
  root.appendChild(coneEl);

  const badge = document.createElement("div");
  badge.className = `relative z-10 flex ${badgeSize} items-center justify-center rounded-full border-2 border-emerald-500 bg-white p-0.5 shadow-[0_8px_22px_rgba(0,0,0,0.34)] dark:border-emerald-400 dark:bg-[#11181F] dark:shadow-[0_8px_24px_rgba(0,0,0,0.62)]`;

  if (isEquipmentAssetAvailable(asset.slug)) {
    const img = document.createElement("img");
    img.src = asset.src;
    img.alt = asset.label.en;
    img.draggable = false;
    img.className =
      "size-full scale-[1.08] object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.32)]";
    badge.appendChild(img);
  } else {
    const fallback = document.createElement("span");
    fallback.className =
      "font-display text-[11px] font-bold tracking-tight text-emerald-700 dark:text-emerald-300";
    fallback.textContent = asset.code;
    badge.appendChild(fallback);
  }

  root.appendChild(badge);
  return { root, coneEl };
}

export type MitraLinkLiveMapCanvasProps = {
  resourceType: string;
  /** Exact Farm Gate waypoint (Pin B). */
  destination: TripLatLng | null;
  destinationLabel?: string | null | undefined;
  /** Town-accurate fallback center (e.g. geocoded Yeola coords) — NEVER wrong city. */
  approxCenter: TripLatLng | null;
  /** Owner listing origin (Pin A static fallback). */
  origin: TripLatLng | null;
  /** Live Owner GPS ping. */
  livePing: TripLivePing | null;
  /** Optional live Farmer GPS ping. */
  farmerPing?: TripLivePing | null | undefined;
  isLive: boolean;
  expanded: boolean;
  /** Satellite imagery layer toggle. */
  satellite?: boolean | undefined;
  /** Smooth 2D / 3D pitch toggle (0 vs 48 deg). */
  is3d?: boolean | undefined;
  /** Interactive farm gate pin-picker crosshair mode. */
  pickMode?: boolean | undefined;
  recenterSeq: number;
  myLocationTarget?: { seq: number; pos: TripLatLng } | null | undefined;
  statusLabel: string;
  onMapClick?: (() => void) | undefined;
  onRouteMetrics?: ((metrics: { distanceM: number; durationSec: number }) => void) | undefined;
  onPickCenterChange?: ((pos: TripLatLng) => void) | undefined;
  onSatelliteError?: (() => void) | undefined;
};

export const MitraLinkLiveMapCanvas = memo(function MitraLinkLiveMapCanvas({
  resourceType,
  destination,
  destinationLabel = "Farm Gate",
  approxCenter,
  origin,
  livePing,
  farmerPing = null,
  isLive,
  expanded,
  satellite = false,
  is3d = false,
  pickMode = false,
  recenterSeq,
  myLocationTarget = null,
  statusLabel,
  onMapClick,
  onRouteMetrics,
  onPickCenterChange,
  onSatelliteError,
}: MitraLinkLiveMapCanvasProps) {
  const isDark = useDocumentDarkMode();
  const reducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const destMarkerRef = useRef<Marker | null>(null);
  const farmerMarkerRef = useRef<Marker | null>(null);
  const equipMarkerRef = useRef<Marker | null>(null);
  const equipConeRef = useRef<HTMLDivElement | null>(null);

  const animFrameRef = useRef<number | null>(null);
  const animStateRef = useRef<{
    currentPos: TripLatLng | null;
    currentHeading: number;
    hasFittedOnce: boolean;
  }>({
    currentPos: null,
    currentHeading: 0,
    hasFittedOnce: false,
  });

  const routeCacheRef = useRef<{
    lastFrom: TripLatLng | null;
    lastTo: TripLatLng | null;
    coords: [number, number][];
    isRoad: boolean;
  }>({ lastFrom: null, lastTo: null, coords: [], isRoad: false });

  const tileErrorCountRef = useRef(0);
  const tileLoadedRef = useRef(false);
  const isDarkRef = useRef(isDark);
  const satRef = useRef(satellite);
  isDarkRef.current = isDark;
  satRef.current = satellite;

  const [offlineFallback, setOfflineFallback] = useState<boolean>(
    () => typeof navigator !== "undefined" && !navigator.onLine,
  );
  const [mapReady, setMapReady] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const activeEquipPos: TripLatLng | null = useMemo(
    () => (livePing ? { lat: livePing.lat, lng: livePing.lng } : origin),
    [livePing, origin],
  );

  // Town-accurate initial map center: destination -> active equipment -> geocoded booking town -> India center
  const initialCenter: TripLatLng = useMemo(() => {
    if (destination) return destination;
    if (activeEquipPos) return activeEquipPos;
    if (approxCenter) return approxCenter;
    return { lat: 20.5937, lng: 78.9629 };
  }, [activeEquipPos, approxCenter, destination]);

  const hasAnyRenderablePoint = Boolean(
    destination || activeEquipPos || approxCenter || farmerPing,
  );

  const directDistanceM = useMemo(() => {
    if (!activeEquipPos || !destination) return null;
    return haversineDistanceMeters(activeEquipPos, destination);
  }, [activeEquipPos, destination]);

  const etaMin = useMemo(
    () => estimateEtaMinutes(directDistanceM, livePing?.speedMps ?? null),
    [directDistanceM, livePing?.speedMps],
  );

  useEffect(() => {
    const onOffline = () => setOfflineFallback(true);
    const onOnline = () => {
      tileErrorCountRef.current = 0;
      setOfflineFallback(false);
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  // Initialize MapLibre instance with sanitized OpenFreeMap style & Vite worker URL (NO built-in attribution clutter!)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || offlineFallback) return;

    let cancelled = false;
    const styleAbort = new AbortController();
    tileErrorCountRef.current = 0;
    tileLoadedRef.current = false;

    const animState = animStateRef.current;
    let resizeObs: ResizeObserver | null = null;
    let mapInstance: MapLibreMap | null = null;

    void fetchCleanStyle(isDarkRef.current, satRef.current, styleAbort.signal)
      .then((initialStyle) => {
        if (cancelled || !containerRef.current) return;

        const map = new MapLibreMap({
          container: containerRef.current,
          style: initialStyle,
          center: [initialCenter.lng, initialCenter.lat],
          zoom: destination || activeEquipPos ? (expanded ? 13.8 : 13.1) : 12.6,
          interactive: expanded,
          attributionControl: false,
          pitchWithRotate: true,
          dragRotate: expanded,
          touchPitch: expanded,
        });

        map.on("load", () => {
          tileLoadedRef.current = true;
          addRouteLayers(map, isDarkRef.current, !routeCacheRef.current.isRoad, satRef.current);
          if (routeCacheRef.current.coords.length >= 2) {
            updateRouteData(
              map,
              routeCacheRef.current.coords,
              isDarkRef.current,
              !routeCacheRef.current.isRoad,
              satRef.current,
            );
          }
          map.resize();
          setMapReady(true);
        });

        map.on("sourcedata", (e: MapSourceDataEvent) => {
          if (e.isSourceLoaded) tileLoadedRef.current = true;
        });

        map.on("moveend", () => {
          const c = map.getCenter();
          onPickCenterChange?.({ lat: c.lat, lng: c.lng });
        });

        map.on("error", (e: MapLibreErrorEvent) => {
          const msg = String(e.error?.message ?? "");
          if (satRef.current && /arcgisonline|esri|imagery/i.test(msg)) {
            onSatelliteError?.();
            return;
          }
          if (e.error && !tileLoadedRef.current) {
            tileErrorCountRef.current += 1;
            if (tileErrorCountRef.current >= 5) {
              setOfflineFallback(true);
            }
          }
        });

        if (typeof ResizeObserver !== "undefined") {
          resizeObs = new ResizeObserver(() => map.resize());
          resizeObs.observe(containerRef.current);
        }

        mapInstance = map;
        mapRef.current = map;
      })
      .catch(() => {
        if (!cancelled) setOfflineFallback(true);
      });

    return () => {
      cancelled = true;
      styleAbort.abort();
      resizeObs?.disconnect();
      if (animFrameRef.current != null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      farmerMarkerRef.current?.remove();
      farmerMarkerRef.current = null;
      equipMarkerRef.current?.remove();
      equipMarkerRef.current = null;
      equipConeRef.current = null;
      mapInstance?.remove();
      mapRef.current = null;
      setMapReady(false);
      animState.hasFittedOnce = false;
    };
    // Intentionally initialize once per mount/offline recovery
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offlineFallback, expanded]);

  // Swap Street / Satellite & Light / Dark smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const ctrl = new AbortController();
    void fetchCleanStyle(isDark, satellite, ctrl.signal)
      .then((style) => {
        if (!mapRef.current) return;
        map.once("style.load", () => {
          addRouteLayers(map, isDark, !routeCacheRef.current.isRoad, satellite);
          if (routeCacheRef.current.coords.length >= 2) {
            updateRouteData(
              map,
              routeCacheRef.current.coords,
              isDark,
              !routeCacheRef.current.isRoad,
              satellite,
            );
          }
        });
        map.setStyle(style);
      })
      .catch(() => {
        if (satellite) onSatelliteError?.();
      });
    return () => ctrl.abort();
  }, [isDark, satellite, mapReady, onSatelliteError]);

  // Smooth 2D / 3D pitch toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !expanded) return;
    map.easeTo({
      pitch: is3d ? 48 : 0,
      bearing: is3d ? -12 : 0,
      duration: reducedMotion ? 0 : 480,
    });
  }, [is3d, expanded, mapReady, reducedMotion]);

  // Update Destination (Farm Gate) pin
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!destination || pickMode) {
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      return;
    }

    if (!destMarkerRef.current) {
      const markerEl = buildDestinationMarkerEl(
        expanded ? (destinationLabel ?? "Farm Gate") : null,
      );
      destMarkerRef.current = new Marker({ element: markerEl, anchor: "bottom" })
        .setLngLat([destination.lng, destination.lat])
        .addTo(map);
    } else {
      destMarkerRef.current.setLngLat([destination.lng, destination.lat]);
    }
  }, [destination, destinationLabel, expanded, mapReady, pickMode]);

  // Update optional live Farmer dot
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (!farmerPing || pickMode) {
      farmerMarkerRef.current?.remove();
      farmerMarkerRef.current = null;
      return;
    }
    if (!farmerMarkerRef.current) {
      farmerMarkerRef.current = new Marker({
        element: buildFarmerLiveMarkerEl(),
        anchor: "center",
      })
        .setLngLat([farmerPing.lng, farmerPing.lat])
        .addTo(map);
    } else {
      farmerMarkerRef.current.setLngLat([farmerPing.lng, farmerPing.lat]);
    }
  }, [farmerPing, mapReady, pickMode]);

  // Update Live Equipment marker with smooth rAF lerp + bearing slerp
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!activeEquipPos) {
      equipMarkerRef.current?.remove();
      equipMarkerRef.current = null;
      equipConeRef.current = null;
      return;
    }

    const st = animStateRef.current;
    const computedHeading =
      livePing?.heading != null && Number.isFinite(livePing.heading)
        ? livePing.heading
        : st.currentPos && haversineDistanceMeters(st.currentPos, activeEquipPos) > 4
          ? computeBearingDeg(st.currentPos, activeEquipPos)
          : destination
            ? computeBearingDeg(activeEquipPos, destination)
            : st.currentHeading;

    if (!equipMarkerRef.current) {
      const { root, coneEl } = buildEquipmentMarkerEl(resourceType, expanded);
      equipConeRef.current = coneEl;
      equipConeRef.current.style.opacity = isLive ? "1" : "0.52";
      equipConeRef.current.style.transform = `rotate(${Math.round(computedHeading)}deg)`;
      equipMarkerRef.current = new Marker({ element: root, anchor: "center" })
        .setLngLat([activeEquipPos.lng, activeEquipPos.lat])
        .addTo(map);
      st.currentPos = activeEquipPos;
      st.currentHeading = computedHeading;
      return;
    }

    if (equipConeRef.current) {
      equipConeRef.current.style.opacity = isLive ? "1" : "0.52";
    }

    const fromPos = st.currentPos ?? activeEquipPos;
    const fromHeading = st.currentHeading;

    if (reducedMotion || !fromPos) {
      st.currentPos = activeEquipPos;
      st.currentHeading = computedHeading;
      equipMarkerRef.current.setLngLat([activeEquipPos.lng, activeEquipPos.lat]);
      if (equipConeRef.current) {
        equipConeRef.current.style.transform = `rotate(${Math.round(computedHeading)}deg)`;
      }
      return;
    }

    if (animFrameRef.current != null) cancelAnimationFrame(animFrameRef.current);

    const startTime = performance.now();
    const durationMs = 900;
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - (1 - t) ** 3;
      const lat = fromPos.lat + (activeEquipPos.lat - fromPos.lat) * eased;
      const lng = fromPos.lng + (activeEquipPos.lng - fromPos.lng) * eased;
      const heading = lerpAngleDeg(fromHeading, computedHeading, eased);
      st.currentPos = { lat, lng };
      st.currentHeading = heading;
      equipMarkerRef.current?.setLngLat([lng, lat]);
      if (equipConeRef.current) {
        equipConeRef.current.style.transform = `rotate(${heading.toFixed(1)}deg)`;
      }
      if (t < 1) animFrameRef.current = requestAnimationFrame(tick);
      else animFrameRef.current = null;
    };
    animFrameRef.current = requestAnimationFrame(tick);
  }, [
    activeEquipPos,
    destination,
    expanded,
    isLive,
    livePing?.heading,
    mapReady,
    reducedMotion,
    resourceType,
  ]);

  // Draw curved geodesic line immediately & upgrade via rate-limit-safe OSRM driving route
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!activeEquipPos || !destination || pickMode) {
      routeCacheRef.current = { lastFrom: null, lastTo: null, coords: [], isRoad: false };
      updateRouteData(map, [], isDarkRef.current, true, satRef.current);
      return;
    }

    const cache = routeCacheRef.current;
    const movedSinceRoute = cache.lastFrom
      ? haversineDistanceMeters(cache.lastFrom, activeEquipPos)
      : Infinity;
    const destMoved = cache.lastTo ? haversineDistanceMeters(cache.lastTo, destination) : Infinity;

    if (cache.coords.length < 2 || destMoved >= 50) {
      const curve = buildGeodesicCurveCoordinates(activeEquipPos, destination);
      cache.coords = curve;
      cache.isRoad = false;
      updateRouteData(map, curve, isDarkRef.current, true, satRef.current);
    }

    if (movedSinceRoute < TRIP_ROUTE_REFETCH_METERS && destMoved < 50 && cache.isRoad) {
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${activeEquipPos.lng},${activeEquipPos.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) return;
        const json = (await res.json()) as {
          routes?: {
            distance: number;
            duration: number;
            geometry?: { coordinates?: [number, number][] };
          }[];
        };
        const first = json.routes?.[0];
        const coords = first?.geometry?.coordinates;
        if (first && coords && coords.length >= 2 && mapRef.current) {
          routeCacheRef.current = {
            lastFrom: activeEquipPos,
            lastTo: destination,
            coords,
            isRoad: true,
          };
          updateRouteData(mapRef.current, coords, isDarkRef.current, false, satRef.current);
          onRouteMetrics?.({ distanceM: first.distance, durationSec: first.duration });
        }
      } catch {
        // Silent graceful fallback to curved geodesic dashed line
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeEquipPos, destination, mapReady, onRouteMetrics, pickMode]);

  // Fit bounds smoothly around A↔B (or center accurately on town fallback)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || pickMode) return;

    const padding = expanded
      ? { top: 82, bottom: 72, left: 56, right: 64 }
      : { top: 44, bottom: 32, left: 44, right: 44 };

    if (activeEquipPos && destination) {
      const dist = haversineDistanceMeters(activeEquipPos, destination);
      if (!animStateRef.current.hasFittedOnce || recenterSeq > 0) {
        animStateRef.current.hasFittedOnce = true;
        if (dist < 100) {
          map.easeTo({
            center: [destination.lng, destination.lat],
            zoom: expanded ? 15.6 : 14.8,
            duration: reducedMotion ? 0 : 450,
          });
        } else {
          const bounds = new LngLatBounds();
          bounds.extend([activeEquipPos.lng, activeEquipPos.lat]);
          bounds.extend([destination.lng, destination.lat]);
          map.fitBounds(bounds, {
            padding,
            maxZoom: expanded ? 15.8 : 14.8,
            duration: reducedMotion ? 0 : 500,
          });
        }
      }
    } else {
      const target = destination ?? activeEquipPos ?? approxCenter;
      if (target && (!animStateRef.current.hasFittedOnce || recenterSeq > 0)) {
        animStateRef.current.hasFittedOnce = true;
        map.easeTo({
          center: [target.lng, target.lat],
          zoom: destination || activeEquipPos ? (expanded ? 14 : 13.3) : 12.9,
          duration: reducedMotion ? 0 : 420,
        });
      }
    }
  }, [
    activeEquipPos,
    approxCenter,
    destination,
    expanded,
    mapReady,
    pickMode,
    recenterSeq,
    reducedMotion,
  ]);

  // Center directly on user's current GPS when tapping My Location button
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !myLocationTarget) return;
    map.easeTo({
      center: [myLocationTarget.pos.lng, myLocationTarget.pos.lat],
      zoom: Math.max(map.getZoom(), 15),
      duration: reducedMotion ? 0 : 460,
    });
  }, [myLocationTarget, mapReady, reducedMotion]);

  if (offlineFallback || !hasAnyRenderablePoint) {
    const asset = getEquipmentAsset(resourceType);
    return (
      <div
        onClick={onMapClick}
        className={`relative flex size-full flex-col items-center justify-center overflow-hidden ${
          isDark ? "bg-[#0E1318] text-slate-200" : "bg-[#ECF2EE] text-emerald-950"
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute size-44 rounded-full border border-emerald-500/20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute size-28 rounded-full border border-emerald-500/30"
        />
        <div className="relative z-10 flex size-13 items-center justify-center rounded-full border border-emerald-400/45 bg-emerald-500/12 p-1.5">
          {isEquipmentAssetAvailable(asset.slug) ? (
            <img
              src={asset.src}
              alt={asset.label.en}
              className="size-full object-contain"
              draggable={false}
            />
          ) : (
            <span className="font-display text-xs font-bold text-emerald-500">{asset.code}</span>
          )}
        </div>
        <p className="relative z-10 mt-2.5 font-display text-[13px] font-bold tracking-tight tabular-nums">
          {directDistanceM != null
            ? `${formatTripDistance(directDistanceM)} away${etaMin ? ` · ~${etaMin} min` : ""}`
            : offlineFallback
              ? "Offline map view"
              : "Locating town area…"}
        </p>
        <p className="relative z-10 mt-0.5 font-sans text-[11px] opacity-70">{statusLabel}</p>
      </div>
    );
  }

  return (
    <div
      data-no-tab-swipe="true"
      onPointerDown={(e) => {
        if (expanded) e.stopPropagation();
      }}
      onTouchStart={(e) => {
        if (expanded) e.stopPropagation();
      }}
      onClick={onMapClick}
      className={`mm-trip-map relative size-full select-none ${
        expanded ? "touch-none" : "cursor-pointer"
      } ${isDark ? "bg-[#0E1318]" : "bg-[#F2F5F3]"}`}
    >
      <div ref={containerRef} className="size-full" />

      {/* Interactive Farm Gate Crosshair Overlay when farmer drops pin manually */}
      {pickMode && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <div className="-translate-y-4 flex flex-col items-center">
            <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 font-sans text-[10px] font-bold text-white shadow-md">
              Move map to farm gate
            </span>
            <div className="mt-1 flex size-9 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-[0_6px_18px_rgba(0,0,0,0.42)]">
              <MapPin className="size-4.5" />
            </div>
            <span className="mt-0.5 size-2 rounded-full bg-black/35 blur-[1px]" />
          </div>
        </div>
      )}

      {/* Single Minimal Attribution `i` Button + Popover (Zero Duplicate Lines!) */}
      <div className="absolute bottom-2.5 right-2.5 z-20" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setInfoOpen((o) => !o)}
          aria-label="Map attribution"
          className="flex size-6 items-center justify-center rounded-full border border-black/10 bg-white/85 text-neutral-700 shadow-xs backdrop-blur-md transition-transform active:scale-95 dark:border-white/15 dark:bg-[#0E1318]/85 dark:text-slate-300"
        >
          {infoOpen ? <X className="size-3" /> : <Info className="size-3" />}
        </button>

        {infoOpen && (
          <div className="absolute bottom-7 right-0 whitespace-nowrap rounded-lg border border-black/10 bg-white/95 px-2.5 py-1 font-sans text-[10px] font-medium text-neutral-600 shadow-md backdrop-blur-md dark:border-white/15 dark:bg-[#0E1318]/95 dark:text-slate-300">
            © OpenFreeMap · OpenStreetMap{satellite ? " · Esri Imagery" : ""}
          </div>
        )}
      </div>
    </div>
  );
});
