import { AnimatePresence, motion, useDragControls, type PanInfo } from "motion/react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Compass,
  Copy,
  Crosshair,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Maximize2,
  MessageCircle,
  Navigation,
  Pause,
  Phone,
  Radio,
  Share2,
  ShieldAlert,
  X,
} from "lucide-react";
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { vibrateLight } from "@/components/MitraChatControls";
import { supabase } from "@/integrations/supabase/client";
import { getEquipmentAsset, isEquipmentAssetAvailable } from "@/lib/equipment-assets";
import { inr } from "@/lib/format";
import { capitalizeEquipmentTitle } from "@/lib/link-smart-detect";
import {
  buildSafetyWhatsappHref,
  computeBearingDeg,
  computeRunningEstimateInr,
  estimateEtaMinutes,
  formatJobElapsed,
  formatSignalAge,
  formatTripDistance,
  getTripChannelName,
  haversineDistanceMeters,
  isLiveTripEligibleStatus,
  phaseStepIndex,
  resolveBookingTownCenter,
  TRIP_PING_INTERVAL_MS,
  TRIP_PING_MIN_MOVE_METERS,
  TRIP_QUICK_PINGS,
  type LinkTripPhase,
  type TripBroadcastPayload,
  type TripLatLng,
  type TripLivePing,
  type TripQuickPing,
} from "@/lib/link-trip";
import {
  reportLinkTripIssue,
  updateLinkTripState,
  updateMatchStatus,
  type LinkOverview,
} from "@/lib/link.functions";
import { useReducedMotion } from "@/lib/motion";
import { normalizeIndianPlaceName } from "@/lib/place-normalize";

const LazyLiveMapCanvas = lazy(() =>
  import("./MitraLinkLiveMapCanvas").then((mod) => ({
    default: mod.MitraLinkLiveMapCanvas,
  })),
);

function MapLoadingPlaceholder({ resourceType, label }: { resourceType: string; label: string }) {
  const asset = getEquipmentAsset(resourceType);
  return (
    <div className="relative flex size-full flex-col items-center justify-center overflow-hidden bg-[#ECF2EE] text-emerald-950 dark:bg-[#0E1318] dark:text-slate-200">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute size-36 rounded-full border border-emerald-500/20"
      />
      <div className="relative z-10 flex size-11 items-center justify-center rounded-full border border-emerald-500/35 bg-emerald-500/10 p-1.5">
        {isEquipmentAssetAvailable(asset.slug) ? (
          <img
            src={asset.src}
            alt={asset.label.en}
            className="size-full object-contain opacity-85"
            draggable={false}
          />
        ) : (
          <span className="font-display text-[11px] font-bold text-emerald-500">{asset.code}</span>
        )}
      </div>
      <p className="relative z-10 mt-2 font-sans text-[11px] font-medium opacity-65">{label}</p>
    </div>
  );
}

/** Tactile pocket-safe "Slide to Start Work" pill control (no accidental taps!). */
function SlideToStartWork({
  disabled,
  loading,
  onConfirm,
}: {
  disabled: boolean;
  loading: boolean;
  onConfirm: () => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragX, setDragX] = useState(0);
  const maxRef = useRef(200);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);

  const handleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || loading) return;
    const width = trackRef.current?.clientWidth ?? 280;
    maxRef.current = Math.max(120, width - 52);
    draggingRef.current = true;
    startXRef.current = e.clientX - dragX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current) return;
    const next = Math.max(0, Math.min(maxRef.current, e.clientX - startXRef.current));
    setDragX(next);
  };

  const handleUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (dragX >= maxRef.current * 0.78) {
      vibrateLight(10);
      setDragX(maxRef.current);
      onConfirm();
    } else {
      setDragX(0);
    }
  };

  const progressPct = maxRef.current > 0 ? Math.min(1, dragX / maxRef.current) : 0;

  return (
    <div
      ref={trackRef}
      className="relative flex h-12 w-full select-none items-center overflow-hidden rounded-full border border-emerald-500/35 bg-emerald-500/12 p-1 dark:border-emerald-400/30 dark:bg-emerald-500/15"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-emerald-600/25 transition-none"
        style={{ width: `calc(${progressPct * 100}% + 44px)` }}
      />
      <span
        className="pointer-events-none w-full text-center font-sans text-[13px] font-bold text-emerald-900 transition-opacity dark:text-emerald-200"
        style={{ opacity: 1 - progressPct * 0.85 }}
      >
        {loading ? "Starting work…" : "Slide to Start Work →"}
      </span>
      <button
        type="button"
        disabled={disabled || loading}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        aria-label="Slide to start work"
        style={{ transform: `translate3d(${dragX}px, 0, 0)` }}
        className="absolute left-1 top-1 flex size-10 cursor-grab touch-none items-center justify-center rounded-full bg-emerald-600 text-white shadow-md active:cursor-grabbing dark:bg-emerald-500 dark:text-neutral-950"
      >
        {loading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <ChevronRight className="size-5" />
        )}
      </button>
    </div>
  );
}

type MatchItem = LinkOverview["matches"][number];

export const MitraLinkLiveTripCard = memo(function MitraLinkLiveTripCard({
  match,
  currentUserId,
  onChanged,
}: {
  match: MatchItem;
  currentUserId: string | undefined;
  onChanged: () => void;
}) {
  const trip = match.trip ?? null;
  const reducedMotion = useReducedMotion();
  const dragControls = useDragControls();
  const eligible = Boolean(trip && isLiveTripEligibleStatus(match.status));

  const [phase, setPhase] = useState<LinkTripPhase>(trip?.phase ?? "accepted");
  const [sharingActive, setSharingActive] = useState<boolean>(Boolean(trip?.sharingActive));
  const [farmerSharing, setFarmerSharing] = useState<boolean>(false);
  const [workStartedAt, setWorkStartedAt] = useState<number | null>(trip?.workStartedAt ?? null);
  const [destination, setDestination] = useState<TripLatLng | null>(trip?.destination ?? null);
  const [destLabel, setDestLabel] = useState<string | null>(trip?.destinationLabel ?? null);
  const [origin, setOrigin] = useState<TripLatLng | null>(trip?.origin ?? null);
  const [livePing, setLivePing] = useState<TripLivePing | null>(trip?.lastPing ?? null);
  const [farmerPing, setFarmerPing] = useState<TripLivePing | null>(trip?.farmerPing ?? null);
  const [approxTown, setApproxTown] = useState<{ lat: number; lng: number; label: string } | null>(
    null,
  );
  const [routeMetrics, setRouteMetrics] = useState<{
    distanceM: number;
    durationSec: number;
  } | null>(null);

  const [expanded, setExpanded] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [satelliteDisabled, setSatelliteDisabled] = useState(false);
  const [is3d, setIs3d] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [pickCenter, setPickCenter] = useState<TripLatLng | null>(null);
  const [pinMenuOpen, setPinMenuOpen] = useState(false);

  const [gpsError, setGpsError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [recenterSeq, setRecenterSeq] = useState(0);
  const [myLocationTarget, setMyLocationTarget] = useState<{
    seq: number;
    pos: TripLatLng;
  } | null>(null);
  const [incomingPingBanner, setIncomingPingBanner] = useState<{
    text: string;
    from: string;
    ts: number;
  } | null>(null);
  const [issueText, setIssueText] = useState("");
  const [showIssueInput, setShowIssueInput] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const watchIdRef = useRef<number | null>(null);
  const farmerWatchIdRef = useRef<number | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastSentAtRef = useRef<number>(0);
  const lastSentPosRef = useRef<TripLatLng | null>(null);
  const lastServerPersistAtRef = useRef<number>(0);
  const bannerTimerRef = useRef<number | null>(null);

  const isOwner = match.role === "provider";
  const equipTitle = capitalizeEquipmentTitle(
    match.listing_name ?? getEquipmentAsset(match.resource_type).label.en,
  );
  const counterpartName = match.counterpart_name || (isOwner ? "Farmer" : "Owner");
  const phone = match.counterpart_phone;
  const taluka = match.counterpart_location
    ? normalizeIndianPlaceName(match.counterpart_location)
    : null;
  const areaQuery = trip?.areaHint ? normalizeIndianPlaceName(trip.areaHint) : taluka;

  // Town-accurate geocoded fallback center (resolves Yeola -> 20.0424, 74.4894 instead of Nashik!)
  useEffect(() => {
    if (!eligible || !areaQuery) return;
    const ctrl = new AbortController();
    void resolveBookingTownCenter(areaQuery, ctrl.signal).then((found) => {
      if (found) setApproxTown(found);
    });
    return () => ctrl.abort();
  }, [areaQuery, eligible]);

  // Sync upstream server snapshot when not actively broadcasting locally
  useEffect(() => {
    if (!trip) return;
    setPhase(trip.phase);
    setWorkStartedAt(trip.workStartedAt);
    if (trip.destination) setDestination(trip.destination);
    if (trip.destinationLabel) setDestLabel(trip.destinationLabel);
    if (trip.origin) setOrigin(trip.origin);
    if (!isOwner || !sharingActive) {
      setSharingActive(trip.sharingActive);
      if (trip.lastPing) setLivePing(trip.lastPing);
      else if (!trip.sharingActive) setLivePing(null);
    }
    if (isOwner || !farmerSharing) {
      if (trip.farmerPing) setFarmerPing(trip.farmerPing);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    trip?.phase,
    trip?.sharingActive,
    trip?.workStartedAt,
    trip?.updatedAt,
    trip?.destination?.lat,
    trip?.destination?.lng,
  ]);

  // Tick clock every 1s while working (live Job Timer!) or every 5s while live ping active
  useEffect(() => {
    if (!eligible) return;
    if (phase === "working" && workStartedAt) {
      const id = window.setInterval(() => setNowMs(Date.now()), 1_000);
      return () => window.clearInterval(id);
    }
    if (sharingActive || livePing) {
      const id = window.setInterval(() => setNowMs(Date.now()), 5_000);
      return () => window.clearInterval(id);
    }
    return undefined;
  }, [eligible, phase, workStartedAt, sharingActive, livePing]);

  const stopAllWatches = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (farmerWatchIdRef.current != null) {
        navigator.geolocation.clearWatch(farmerWatchIdRef.current);
        farmerWatchIdRef.current = null;
      }
    }
    setFarmerSharing(false);
  }, []);

  const broadcastTripPayload = useCallback(
    (payload: Omit<TripBroadcastPayload, "token" | "senderId" | "ts">) => {
      if (!trip?.tripToken || !currentUserId || !channelRef.current) return;
      void channelRef.current.send({
        type: "broadcast",
        event: "trip",
        payload: {
          ...payload,
          token: trip.tripToken,
          senderId: currentUserId,
          ts: Date.now(),
        } satisfies TripBroadcastPayload,
      });
    },
    [currentUserId, trip?.tripToken],
  );

  // Match-scoped Realtime Broadcast listener (ONLY when booking is accepted/active)
  useEffect(() => {
    if (!eligible || !trip?.tripToken || !currentUserId) return;

    const channel = supabase.channel(getTripChannelName(match.id), {
      config: { broadcast: { self: false, ack: false } },
    });

    channel
      .on("broadcast", { event: "trip" }, (envelope) => {
        const msg = envelope["payload"] as Partial<TripBroadcastPayload> | undefined;
        if (!msg || msg.token !== trip.tripToken || msg.senderId === currentUserId) return;

        if (msg.kind === "ping" && msg.ping) {
          setLivePing(msg.ping);
          setSharingActive(true);
          setPhase((curr) => (curr === "accepted" ? "on_the_way" : curr));
          setNowMs(Date.now());
        } else if (msg.kind === "farmer_ping" && msg.ping) {
          setFarmerPing(msg.ping);
          setNowMs(Date.now());
        } else if (msg.kind === "farmer_stopped") {
          setFarmerPing(null);
        } else if (msg.kind === "stopped") {
          setSharingActive(false);
          setLivePing(null);
        } else if (msg.kind === "dest" && msg.dest) {
          setDestination(msg.dest);
          setDestLabel(msg.destLabel ?? "Farm Gate Pin");
          setRecenterSeq((s) => s + 1);
          toast.success(`${counterpartName} updated the farm gate pin.`);
        } else if (msg.kind === "quick_ping" && msg.quickPing) {
          vibrateLight(8);
          setIncomingPingBanner({
            text: msg.quickPing,
            from: counterpartName,
            ts: Date.now(),
          });
          if (bannerTimerRef.current != null) window.clearTimeout(bannerTimerRef.current);
          bannerTimerRef.current = window.setTimeout(() => setIncomingPingBanner(null), 9_000);
        } else if (msg.kind === "phase" && msg.phase) {
          setPhase(msg.phase);
          if (typeof msg.sharingActive === "boolean") setSharingActive(msg.sharingActive);
          if (msg.workStartedAt !== undefined) setWorkStartedAt(msg.workStartedAt);
          if (msg.phase === "completed" || msg.phase === "cancelled") {
            setSharingActive(false);
            setLivePing(null);
            setFarmerPing(null);
            stopAllWatches();
            onChanged();
          }
        }
      })
      .subscribe();

    channelRef.current = channel;

    return () => {
      stopAllWatches();
      if (bannerTimerRef.current != null) window.clearTimeout(bannerTimerRef.current);
      void supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [
    counterpartName,
    currentUserId,
    eligible,
    match.id,
    onChanged,
    stopAllWatches,
    trip?.tripToken,
  ]);

  useEffect(() => {
    if (!eligible) {
      stopAllWatches();
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
      setExpanded(false);
      setSafetyOpen(false);
    }
  }, [eligible, stopAllWatches]);

  useEffect(() => {
    if (!expanded || typeof document === "undefined") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (safetyOpen) setSafetyOpen(false);
        else if (pickMode) setPickMode(false);
        else setExpanded(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded, safetyOpen, pickMode]);

  const sendOwnerLivePing = useCallback(
    (pos: GeolocationPosition) => {
      const nextLatLng: TripLatLng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const now = Date.now();
      const movedM = lastSentPosRef.current
        ? haversineDistanceMeters(lastSentPosRef.current, nextLatLng)
        : Infinity;

      if (
        now - lastSentAtRef.current < TRIP_PING_INTERVAL_MS &&
        movedM < TRIP_PING_MIN_MOVE_METERS
      ) {
        return;
      }

      const heading =
        pos.coords.heading != null && Number.isFinite(pos.coords.heading)
          ? pos.coords.heading
          : lastSentPosRef.current && movedM >= 4
            ? computeBearingDeg(lastSentPosRef.current, nextLatLng)
            : null;

      const ping: TripLivePing = {
        lat: nextLatLng.lat,
        lng: nextLatLng.lng,
        heading,
        speedMps:
          pos.coords.speed != null && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
            ? pos.coords.speed
            : null,
        accuracyM:
          pos.coords.accuracy != null && Number.isFinite(pos.coords.accuracy)
            ? pos.coords.accuracy
            : null,
        ts: now,
      };

      lastSentAtRef.current = now;
      lastSentPosRef.current = nextLatLng;
      setLivePing(ping);
      setOrigin((curr) => curr ?? nextLatLng);
      setGpsError(null);
      setNowMs(now);

      broadcastTripPayload({ kind: "ping", ping, phase: "on_the_way", sharingActive: true });

      if (now - lastServerPersistAtRef.current >= 12_000) {
        lastServerPersistAtRef.current = now;
        void updateLinkTripState({
          data: { matchId: match.id, phase: "on_the_way", sharingActive: true, lastPing: ping },
        }).catch(() => {});
      }
    },
    [broadcastTripPayload, match.id],
  );

  const beginOwnerLiveTrip = useCallback(async () => {
    setGpsError(null);
    setBusyAction("start");
    vibrateLight(6);

    try {
      await updateLinkTripState({
        data: { matchId: match.id, phase: "on_the_way", sharingActive: true },
      });
      setPhase("on_the_way");
      setSharingActive(true);
      broadcastTripPayload({ kind: "phase", phase: "on_the_way", sharingActive: true });

      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setGpsError("GPS unavailable on this device. You can still update trip steps manually.");
        setBusyAction(null);
        return;
      }

      if (watchIdRef.current != null) navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => sendOwnerLivePing(pos),
        (err) => {
          setGpsError(
            err.code === err.PERMISSION_DENIED
              ? "Location off — allow GPS to share live route, or update status manually."
              : "Weak GPS signal — retrying automatically.",
          );
          setSharingActive(false);
        },
        { enableHighAccuracy: true, maximumAge: 3_000, timeout: 12_000 },
      );
      toast.success("Trip started · Live GPS sharing ON.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start trip.");
    } finally {
      setBusyAction(null);
    }
  }, [broadcastTripPayload, match.id, sendOwnerLivePing]);

  const stopOwnerLiveSharing = useCallback(async () => {
    vibrateLight(6);
    if (watchIdRef.current != null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setSharingActive(false);
    setLivePing(null);
    broadcastTripPayload({ kind: "stopped", sharingActive: false });
    try {
      await updateLinkTripState({
        data: { matchId: match.id, sharingActive: false, lastPing: null },
      });
      toast.success("Live GPS paused.");
    } catch {
      // Already stopped locally
    }
  }, [broadcastTripPayload, match.id]);

  const toggleFarmerLiveShare = useCallback(() => {
    vibrateLight(6);
    if (farmerSharing) {
      if (
        farmerWatchIdRef.current != null &&
        typeof navigator !== "undefined" &&
        navigator.geolocation
      ) {
        navigator.geolocation.clearWatch(farmerWatchIdRef.current);
        farmerWatchIdRef.current = null;
      }
      setFarmerSharing(false);
      setFarmerPing(null);
      broadcastTripPayload({ kind: "farmer_stopped" });
      void updateLinkTripState({ data: { matchId: match.id, farmerPing: null } }).catch(() => {});
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("GPS unavailable on this device.");
      return;
    }
    setFarmerSharing(true);
    farmerWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const ping: TripLivePing = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: null,
          speedMps: null,
          ts: Date.now(),
        };
        setFarmerPing(ping);
        broadcastTripPayload({ kind: "farmer_ping", ping });
        if (Date.now() - lastServerPersistAtRef.current >= 15_000) {
          lastServerPersistAtRef.current = Date.now();
          void updateLinkTripState({ data: { matchId: match.id, farmerPing: ping } }).catch(
            () => {},
          );
        }
      },
      () => {
        setFarmerSharing(false);
        toast.error("Allow location access to share live position.");
      },
      { enableHighAccuracy: true, maximumAge: 4_000, timeout: 12_000 },
    );
  }, [broadcastTripPayload, farmerSharing, match.id]);

  const transitionPhase = useCallback(
    async (nextPhase: "on_the_way" | "arrived" | "working" | "completed" | "cancelled") => {
      vibrateLight(6);
      setBusyAction(nextPhase);
      if (
        nextPhase === "arrived" ||
        nextPhase === "working" ||
        nextPhase === "completed" ||
        nextPhase === "cancelled"
      ) {
        stopAllWatches();
        setSharingActive(false);
        setLivePing(null);
        if (nextPhase === "completed" || nextPhase === "cancelled") {
          setFarmerPing(null);
        }
      }

      const startedTs = nextPhase === "working" ? Date.now() : workStartedAt;
      try {
        if (nextPhase === "completed" || nextPhase === "cancelled") {
          await updateMatchStatus({ data: { matchId: match.id, status: nextPhase } });
          broadcastTripPayload({ kind: "phase", phase: nextPhase, sharingActive: false });
          setExpanded(false);
          setSafetyOpen(false);
          toast.success(
            nextPhase === "completed"
              ? "Job completed — live tracking shut off."
              : "Booking cancelled — live tracking shut off.",
          );
          onChanged();
          return;
        }

        await updateLinkTripState({
          data: {
            matchId: match.id,
            phase: nextPhase,
            sharingActive: nextPhase === "on_the_way" ? sharingActive : false,
            ...(nextPhase === "working" ? { workStartedAt: startedTs } : {}),
            ...(nextPhase === "arrived" || nextPhase === "working" ? { lastPing: null } : {}),
          },
        });
        setPhase(nextPhase);
        if (nextPhase === "working") setWorkStartedAt(startedTs);
        broadcastTripPayload({
          kind: "phase",
          phase: nextPhase,
          sharingActive: false,
          ...(nextPhase === "working" ? { workStartedAt: startedTs } : {}),
        });
        toast.success(
          nextPhase === "arrived"
            ? "Marked arrived at farm gate."
            : nextPhase === "working"
              ? "Work started — timer running."
              : "Status updated: On the way.",
        );
        onChanged();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not update trip status.");
      } finally {
        setBusyAction(null);
      }
    },
    [broadcastTripPayload, match.id, onChanged, sharingActive, stopAllWatches, workStartedAt],
  );

  const saveFarmWaypoint = useCallback(
    async (coords: TripLatLng, label = "Farm Gate Pin") => {
      setBusyAction("dest");
      setDestination(coords);
      setDestLabel(label);
      setPickMode(false);
      setPinMenuOpen(false);
      setRecenterSeq((s) => s + 1);
      broadcastTripPayload({ kind: "dest", dest: coords, destLabel: label });
      try {
        await updateLinkTripState({
          data: { matchId: match.id, destination: coords, destinationLabel: label },
        });
        toast.success("Farm gate pin saved & shared.");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not save farm pin.");
      } finally {
        setBusyAction(null);
      }
    },
    [broadcastTripPayload, match.id],
  );

  const useMyGpsAsFarmPin = useCallback(() => {
    vibrateLight(6);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("GPS unavailable on this device.");
      return;
    }
    setBusyAction("dest");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void saveFarmWaypoint(
          { lat: pos.coords.latitude, lng: pos.coords.longitude },
          "Farm Gate Pin",
        );
      },
      () => {
        setBusyAction(null);
        toast.error("Allow location access, or tap 'Drop on map' instead.");
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }, [saveFarmWaypoint]);

  const handleLocateMe = useCallback(() => {
    vibrateLight(6);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("GPS unavailable on this device.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMyLocationTarget({
          seq: Date.now(),
          pos: { lat: pos.coords.latitude, lng: pos.coords.longitude },
        });
      },
      () => toast.error("Turn on location permission to center on yourself."),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }, []);

  const sendQuickPing = useCallback(
    (quickPing: TripQuickPing) => {
      vibrateLight(6);
      broadcastTripPayload({
        kind: "quick_ping",
        quickPing,
        senderRole: isOwner ? "owner" : "farmer",
      });
      toast.success(`Sent: "${quickPing}"`);
    },
    [broadcastTripPayload, isOwner],
  );

  const handleReportIssue = useCallback(async () => {
    const msg = issueText.trim();
    if (msg.length < 4) return;
    setBusyAction("issue");
    try {
      await reportLinkTripIssue({ data: { matchId: match.id, message: msg } });
      toast.success("Safety note sent.");
      setIssueText("");
      setShowIssueInput(false);
      setSafetyOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send safety note.");
    } finally {
      setBusyAction(null);
    }
  }, [issueText, match.id]);

  // Derived metrics & honest status labels
  const activeEquipPos = useMemo(
    () => (livePing ? { lat: livePing.lat, lng: livePing.lng } : origin),
    [livePing, origin],
  );
  const directDistanceM = useMemo(() => {
    if (!activeEquipPos || !destination) return null;
    return haversineDistanceMeters(activeEquipPos, destination);
  }, [activeEquipPos, destination]);

  const effectiveDistanceM = routeMetrics?.distanceM ?? directDistanceM;
  const etaMinutes = routeMetrics
    ? Math.max(1, Math.round(routeMetrics.durationSec / 60))
    : estimateEtaMinutes(effectiveDistanceM, livePing?.speedMps ?? null);
  const distanceLabel = formatTripDistance(effectiveDistanceM);
  const speedKmh =
    livePing?.speedMps != null && livePing.speedMps >= 0.8
      ? Math.round(livePing.speedMps * 3.6)
      : null;

  const signalInfo = formatSignalAge(livePing?.ts ?? null, nowMs);
  const isApproxOnly = !destination && !activeEquipPos && Boolean(approxTown);
  const approxTownName = approxTown?.label ?? (taluka ? taluka.split(",")[0] : null);

  const workElapsedMs =
    phase === "working" && workStartedAt ? Math.max(0, nowMs - workStartedAt) : 0;
  const runningEstimateInr =
    phase === "working" && workStartedAt
      ? computeRunningEstimateInr(workElapsedMs, trip?.pricingModel, trip?.price)
      : null;

  const statusBadge = useMemo(() => {
    if (phase === "working") {
      return { dot: "bg-emerald-400", text: `Working · ${formatJobElapsed(workElapsedMs)}` };
    }
    if (phase === "arrived") {
      return { dot: "bg-emerald-400", text: "Arrived at farm gate" };
    }
    if (phase === "on_the_way") {
      if (signalInfo.status === "stale" && livePing) {
        return { dot: "bg-amber-400", text: `Signal paused · ${signalInfo.label}` };
      }
      if (sharingActive && livePing) {
        return {
          dot: "bg-emerald-400",
          text: signalInfo.status === "live" ? "Live" : signalInfo.label,
        };
      }
      return { dot: "bg-emerald-400", text: "On the way" };
    }
    if (isApproxOnly && approxTownName) {
      return { dot: "bg-sky-400", text: `Approx. ${approxTownName} area` };
    }
    return { dot: "bg-emerald-400/80", text: "Ready to head out" };
  }, [
    approxTownName,
    isApproxOnly,
    livePing,
    phase,
    sharingActive,
    signalInfo.label,
    signalInfo.status,
    workElapsedMs,
  ]);

  const headline = useMemo(() => {
    if (phase === "working") return `Working · ${formatJobElapsed(workElapsedMs)}`;
    if (phase === "arrived") return isOwner ? "You've arrived" : `${counterpartName} has arrived`;
    if (phase === "on_the_way") {
      if (etaMinutes != null) return `Arriving in ~${etaMinutes} min`;
      return isOwner ? "Heading to the farm" : `${counterpartName} is on the way`;
    }
    if (effectiveDistanceM != null) return `Ready · ${distanceLabel} away`;
    if (isApproxOnly && approxTownName) return `Approx. ${approxTownName} area`;
    return "Ready to head out";
  }, [
    approxTownName,
    counterpartName,
    distanceLabel,
    effectiveDistanceM,
    etaMinutes,
    isApproxOnly,
    isOwner,
    phase,
    workElapsedMs,
  ]);

  const subline = useMemo(() => {
    const tail =
      phase === "on_the_way" && livePing
        ? `${distanceLabel !== "—" ? `${distanceLabel} · ` : ""}${signalInfo.label}`
        : taluka || "Active booking";
    return `${counterpartName} · ${equipTitle} · ${tail}`;
  }, [counterpartName, distanceLabel, equipTitle, livePing, phase, signalInfo.label, taluka]);

  const whatsappSafetyHref = useMemo(
    () =>
      buildSafetyWhatsappHref({
        ownerName: isOwner ? "Me (Owner)" : counterpartName,
        equipmentName: equipTitle,
        taluka,
        statusLabel: statusBadge.text,
        etaMinutes: phase === "on_the_way" ? etaMinutes : null,
        distanceLabel: effectiveDistanceM != null ? distanceLabel : null,
      }),
    [
      counterpartName,
      distanceLabel,
      effectiveDistanceM,
      equipTitle,
      etaMinutes,
      isOwner,
      phase,
      statusBadge.text,
      taluka,
    ],
  );

  const stepIdx = phaseStepIndex(phase);
  const stepLabels = ["Accepted", "On the way", "Arrived", "Working", "Done"];

  const handleSheetDragEnd = (_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 520) {
      vibrateLight(6);
      setExpanded(false);
    }
  };

  if (!eligible || !trip) return null;

  const compactCtaLabel = isOwner
    ? phase === "accepted"
      ? "Start Trip"
      : phase === "on_the_way"
        ? "Track"
        : phase === "arrived"
          ? "Start Work"
          : "Manage"
    : !destination
      ? "Set Pin"
      : "Track";

  return (
    <>
      {/* 1. COMPACT INLINE UBER-STYLE LIVE MAP CARD */}
      <div className="mt-3 overflow-hidden rounded-3xl border border-black/[0.08] bg-white shadow-[0_6px_22px_-16px_rgba(0,0,0,0.22)] dark:border-white/10 dark:bg-[#0E1318] dark:shadow-none">
        <div className="relative h-[184px] w-full overflow-hidden bg-[#ECF2EE] dark:bg-[#0E1318]">
          <Suspense
            fallback={
              <MapLoadingPlaceholder resourceType={match.resource_type} label="Loading map…" />
            }
          >
            <LazyLiveMapCanvas
              resourceType={match.resource_type}
              destination={destination}
              destinationLabel={destLabel}
              approxCenter={approxTown}
              origin={origin}
              livePing={livePing}
              farmerPing={farmerPing}
              isLive={Boolean(sharingActive && livePing)}
              expanded={false}
              recenterSeq={0}
              statusLabel={statusBadge.text}
              onMapClick={() => {
                vibrateLight(6);
                setExpanded(true);
              }}
              onRouteMetrics={setRouteMetrics}
            />
          </Suspense>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/26 to-transparent"
          />

          <div className="pointer-events-none absolute left-3 top-3 inline-flex max-w-[calc(100%-64px)] items-center gap-1.5 rounded-full border border-white/20 bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-neutral-900 shadow-xs backdrop-blur-md dark:border-white/12 dark:bg-[#11161C]/90 dark:text-slate-100">
            <span className={`size-2 shrink-0 rounded-full ${statusBadge.dot}`} />
            <span className="truncate">{statusBadge.text}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              vibrateLight(6);
              setExpanded(true);
            }}
            aria-label="Expand live trip map"
            className="press absolute right-3 top-3 grid size-8 place-items-center rounded-full border border-white/25 bg-white/90 text-neutral-900 shadow-xs backdrop-blur-md dark:border-white/12 dark:bg-[#11161C]/90 dark:text-slate-100"
          >
            <Maximize2 className="size-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] bg-white px-4 py-3 dark:border-white/[0.08] dark:bg-[#141A20]">
          <button
            type="button"
            onClick={() => {
              vibrateLight(6);
              setExpanded(true);
            }}
            className="min-w-0 flex-1 text-left focus:outline-none"
          >
            <p className="truncate font-display text-[14px] font-bold leading-snug text-neutral-950 tabular-nums dark:text-white">
              {headline}
            </p>
            <p className="mt-0.5 truncate font-sans text-[11.5px] text-neutral-500 dark:text-slate-400">
              {subline}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              vibrateLight(6);
              setExpanded(true);
              if (!isOwner && !destination) setPinMenuOpen(true);
            }}
            className="press inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-3.5 font-sans text-[12px] font-bold text-white shadow-[0_6px_14px_-8px_rgba(5,150,105,0.65)] transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-neutral-950 dark:hover:bg-emerald-400"
          >
            <span>{compactCtaLabel}</span>
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      </div>

      {/* 2. EXPANDED TWO-WAY LIVE TRACKING SHEET */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {expanded && (
              <motion.div
                key={`trip-backdrop-${match.id}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reducedMotion ? 0.01 : 0.18 }}
                onClick={() => setExpanded(false)}
                className="mm-link-sheet fixed inset-0 z-[95] flex items-end justify-center bg-black/62 backdrop-blur-[2px] sm:items-center sm:p-4"
              >
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Live Trip & Navigation"
                  drag={reducedMotion ? false : "y"}
                  dragControls={dragControls}
                  dragListener={false}
                  dragConstraints={{ top: 0, bottom: 420 }}
                  dragElastic={{ top: 0, bottom: 0.25 }}
                  onDragEnd={handleSheetDragEnd}
                  initial={reducedMotion ? { opacity: 0 } : { y: "100%", opacity: 1 }}
                  animate={reducedMotion ? { opacity: 1 } : { y: 0, opacity: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { y: "100%", opacity: 1 }}
                  transition={
                    reducedMotion
                      ? { duration: 0.01 }
                      : { type: "spring", stiffness: 380, damping: 36, mass: 0.85 }
                  }
                  onClick={(e) => e.stopPropagation()}
                  className="flex h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border border-black/[0.08] bg-white text-neutral-950 shadow-[0_-22px_50px_rgba(0,0,0,0.34)] dark:border-white/10 dark:bg-[#0E1318] dark:text-slate-100 sm:rounded-[28px]"
                >
                  {/* Sheet drag handle & header */}
                  <div
                    onPointerDown={(e) => dragControls.start(e)}
                    className="shrink-0 cursor-grab select-none touch-none border-b border-black/[0.06] bg-white px-4 pb-3 pt-2.5 active:cursor-grabbing dark:border-white/[0.08] dark:bg-[#141A20]"
                  >
                    <div className="mx-auto mb-2.5 h-1.5 w-11 rounded-full bg-neutral-300 dark:bg-white/20" />
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`size-2 shrink-0 rounded-full ${statusBadge.dot}`} />
                          <h2 className="truncate font-display text-[15.5px] font-bold tabular-nums text-neutral-950 dark:text-white">
                            {headline}
                          </h2>
                          {speedKmh != null && phase === "on_the_way" && (
                            <span className="shrink-0 rounded-full bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                              {speedKmh} km/h
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate font-sans text-[12px] text-neutral-500 dark:text-slate-400">
                          {subline}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          vibrateLight(6);
                          setExpanded(false);
                        }}
                        aria-label="Close live trip sheet"
                        className="press grid size-8 shrink-0 place-items-center rounded-full bg-[#F1F5F2] text-neutral-700 dark:bg-white/[0.08] dark:text-slate-200"
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                  </div>

                  {/* Full Interactive Two-Way Map Area */}
                  <div className="relative min-h-[250px] flex-1 overflow-hidden bg-[#ECF2EE] dark:bg-[#0E1318]">
                    <Suspense
                      fallback={
                        <MapLoadingPlaceholder
                          resourceType={match.resource_type}
                          label="Loading map…"
                        />
                      }
                    >
                      <LazyLiveMapCanvas
                        resourceType={match.resource_type}
                        destination={destination}
                        destinationLabel={destLabel}
                        approxCenter={approxTown}
                        origin={origin}
                        livePing={livePing}
                        farmerPing={farmerPing}
                        isLive={Boolean(sharingActive && livePing)}
                        expanded={true}
                        satellite={satellite}
                        is3d={is3d}
                        pickMode={pickMode}
                        recenterSeq={recenterSeq}
                        myLocationTarget={myLocationTarget}
                        statusLabel={statusBadge.text}
                        onRouteMetrics={setRouteMetrics}
                        onPickCenterChange={setPickCenter}
                        onSatelliteError={() => {
                          setSatellite(false);
                          setSatelliteDisabled(true);
                          toast.error("Satellite imagery unavailable — switched to Street map.");
                        }}
                      />
                    </Suspense>

                    {/* Top-left compact signal/distance pill */}
                    <div className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/92 px-2.5 py-1 font-sans text-[11px] font-semibold text-neutral-900 shadow-sm backdrop-blur-md dark:border-white/12 dark:bg-[#11161C]/92 dark:text-slate-100">
                      <span className={`size-2 shrink-0 rounded-full ${statusBadge.dot}`} />
                      <span>
                        {statusBadge.text}
                        {effectiveDistanceM != null && phase === "on_the_way"
                          ? ` · ${distanceLabel}`
                          : ""}
                      </span>
                    </div>

                    {/* Floating Right-Edge Minimal Glass Map Controls */}
                    <div className="absolute right-3 top-3 flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          vibrateLight(6);
                          setRecenterSeq((s) => s + 1);
                        }}
                        aria-label="Fit route"
                        title="Fit Route (A↔B)"
                        className="press flex size-9 items-center justify-center rounded-xl border border-black/[0.08] bg-white/92 text-neutral-800 shadow-sm backdrop-blur-md dark:border-white/12 dark:bg-[#141A20]/92 dark:text-slate-100"
                      >
                        <LocateFixed className="size-4 text-emerald-600 dark:text-emerald-400" />
                      </button>

                      <button
                        type="button"
                        onClick={handleLocateMe}
                        aria-label="Center on my location"
                        title="My Location"
                        className="press flex size-9 items-center justify-center rounded-xl border border-black/[0.08] bg-white/92 text-neutral-800 shadow-sm backdrop-blur-md dark:border-white/12 dark:bg-[#141A20]/92 dark:text-slate-100"
                      >
                        <Crosshair className="size-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          vibrateLight(6);
                          setIs3d((v) => !v);
                        }}
                        aria-label="Toggle 2D or 3D tilt"
                        title="2D / 3D"
                        className={`press flex size-9 items-center justify-center rounded-xl border font-mono text-[10.5px] font-bold shadow-sm backdrop-blur-md ${
                          is3d
                            ? "border-emerald-500/45 bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                            : "border-black/[0.08] bg-white/92 text-neutral-800 dark:border-white/12 dark:bg-[#141A20]/92 dark:text-slate-100"
                        }`}
                      >
                        {is3d ? <Compass className="size-4" /> : <span>3D</span>}
                      </button>

                      {!satelliteDisabled && (
                        <button
                          type="button"
                          onClick={() => {
                            vibrateLight(6);
                            setSatellite((v) => !v);
                          }}
                          aria-label="Toggle Street or Satellite view"
                          title="Street / Satellite"
                          className={`press flex size-9 items-center justify-center rounded-xl border shadow-sm backdrop-blur-md ${
                            satellite
                              ? "border-emerald-500/45 bg-emerald-600 text-white dark:bg-emerald-500 dark:text-neutral-950"
                              : "border-black/[0.08] bg-white/92 text-neutral-800 dark:border-white/12 dark:bg-[#141A20]/92 dark:text-slate-100"
                          }`}
                        >
                          <Layers className="size-4" />
                        </button>
                      )}
                    </div>

                    {/* Sleek Incoming Quick Ping Banner */}
                    <AnimatePresence>
                      {incomingPingBanner && (
                        <motion.div
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 12 }}
                          className="absolute bottom-3 left-3 right-12 flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-[#0E1318]/92 px-3.5 py-2 text-white shadow-lg backdrop-blur-md"
                        >
                          <div className="min-w-0">
                            <p className="font-sans text-[10px] font-semibold uppercase tracking-wide text-emerald-400">
                              {incomingPingBanner.from}
                            </p>
                            <p className="truncate font-sans text-[12.5px] font-bold">
                              {incomingPingBanner.text}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIncomingPingBanner(null)}
                            className="shrink-0 text-slate-400 hover:text-white"
                          >
                            <X className="size-3.5" />
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Farm Gate Pin Confirmation Bar (when farmer is dragging map crosshair) */}
                    {pickMode && (
                      <div className="absolute bottom-3 left-3 right-12 flex gap-2">
                        <button
                          type="button"
                          onClick={() => setPickMode(false)}
                          className="press h-10 rounded-full border border-black/15 bg-white/95 px-4 font-sans text-[12px] font-semibold text-neutral-800 shadow-md"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === "dest"}
                          onClick={() => {
                            const chosen = pickCenter ?? approxTown ?? destination;
                            if (chosen) {
                              void saveFarmWaypoint(
                                { lat: chosen.lat, lng: chosen.lng },
                                "Farm Gate Pin",
                              );
                            }
                          }}
                          className="press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-emerald-600 px-4 font-sans text-[12.5px] font-bold text-white shadow-md"
                        >
                          <Check className="size-4" />
                          <span>Confirm Farm Gate Pin</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Bottom Docked Controls Console */}
                  <div className="shrink-0 space-y-3 border-t border-black/[0.06] bg-white px-4 pb-[max(1.1rem,env(safe-area-inset-bottom))] pt-3.5 dark:border-white/[0.08] dark:bg-[#141A20]">
                    {/* 5-Step Progress Rail (non-selectable, zero cursor glitches) */}
                    <div className="select-none space-y-1.5">
                      <div className="grid grid-cols-5 gap-1">
                        {stepLabels.map((lbl, idx) => (
                          <div
                            key={lbl}
                            className="h-1 overflow-hidden rounded-full bg-emerald-950/[0.08] dark:bg-white/[0.08]"
                          >
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                idx <= stepIdx ? "w-full bg-emerald-600 dark:bg-emerald-400" : "w-0"
                              }`}
                            />
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-5 text-[9.5px] font-semibold leading-none">
                        {stepLabels.map((lbl, idx) => (
                          <span
                            key={lbl}
                            className={`truncate ${
                              idx === 0 ? "text-left" : idx === 4 ? "text-right" : "text-center"
                            } ${
                              idx <= stepIdx
                                ? "text-emerald-700 dark:text-emerald-300"
                                : "text-neutral-400 dark:text-slate-500"
                            }`}
                          >
                            {lbl}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* 1-Tap Quick Status Pings Strip (while on the way or arrived) */}
                    {(phase === "on_the_way" || phase === "arrived") && (
                      <div
                        data-no-tab-swipe="true"
                        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
                      >
                        {TRIP_QUICK_PINGS.map((msg) => (
                          <button
                            key={msg}
                            type="button"
                            onClick={() => sendQuickPing(msg)}
                            className="press h-7.5 shrink-0 whitespace-nowrap rounded-full border border-black/[0.08] bg-[#F4F7F5] px-2.5 font-sans text-[11px] font-semibold text-neutral-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200"
                          >
                            {msg}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* GPS recovery banner for Owner */}
                    {isOwner && gpsError && (
                      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-2.5">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div className="min-w-0 flex-1">
                          <p className="font-sans text-[11.5px] font-semibold text-amber-900 dark:text-amber-200">
                            {gpsError}
                          </p>
                          <div className="mt-1.5 flex gap-2">
                            <button
                              type="button"
                              onClick={() => void beginOwnerLiveTrip()}
                              className="press rounded-full bg-amber-600 px-3 py-1 font-sans text-[11px] font-bold text-white"
                            >
                              Retry GPS
                            </button>
                            {phase === "accepted" && (
                              <button
                                type="button"
                                onClick={() => void transitionPhase("on_the_way")}
                                className="press rounded-full border border-amber-600/35 px-3 py-1 font-sans text-[11px] font-semibold text-amber-900 dark:text-amber-200"
                              >
                                Update Manually
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Farmer inline Pin Picker menu */}
                    {!isOwner && pinMenuOpen && !pickMode && (
                      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] p-2.5">
                        <button
                          type="button"
                          disabled={busyAction === "dest"}
                          onClick={useMyGpsAsFarmPin}
                          className="press inline-flex h-9.5 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 font-sans text-[12px] font-bold text-white dark:bg-emerald-500 dark:text-neutral-950"
                        >
                          {busyAction === "dest" ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <LocateFixed className="size-3.5" />
                          )}
                          <span>Use Current GPS</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            vibrateLight(6);
                            setPinMenuOpen(false);
                            setPickMode(true);
                          }}
                          className="press inline-flex h-9.5 items-center justify-center gap-1.5 rounded-xl border border-emerald-600/35 bg-white px-2.5 font-sans text-[12px] font-semibold text-emerald-900 dark:border-emerald-400/30 dark:bg-[#141A20] dark:text-emerald-200"
                        >
                          <MapPin className="size-3.5" />
                          <span>Drop on Map</span>
                        </button>
                      </div>
                    )}

                    {/* ROLE-SPECIFIC FRICTIONLESS ACTION BAR (ZERO PIN/OTP!) */}
                    {isOwner ? (
                      <div className="space-y-2">
                        {phase === "accepted" && (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void beginOwnerLiveTrip()}
                            className="press flex h-11.5 w-full items-center justify-center gap-2 rounded-full bg-emerald-600 px-4 font-sans text-[13px] font-bold text-white shadow-[0_8px_18px_-10px_rgba(5,150,105,0.7)] hover:bg-emerald-700 dark:bg-emerald-500 dark:text-neutral-950"
                          >
                            {busyAction === "start" ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <Navigation className="size-4" />
                            )}
                            <span>Start Trip</span>
                          </button>
                        )}

                        {phase === "on_the_way" && (
                          <div className="grid grid-cols-[1fr_auto] gap-2">
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void transitionPhase("arrived")}
                              className="press flex h-11 items-center justify-center gap-2 rounded-full bg-emerald-600 px-4 font-sans text-[13px] font-bold text-white dark:bg-emerald-500 dark:text-neutral-950"
                            >
                              {busyAction === "arrived" ? (
                                <Loader2 className="size-4 animate-spin" />
                              ) : (
                                <CheckCircle2 className="size-4" />
                              )}
                              <span>I&apos;ve Arrived</span>
                            </button>

                            <button
                              type="button"
                              aria-pressed={sharingActive}
                              onClick={() =>
                                sharingActive
                                  ? void stopOwnerLiveSharing()
                                  : void beginOwnerLiveTrip()
                              }
                              className={`press inline-flex h-11 items-center justify-center gap-1.5 rounded-full border px-3.5 font-sans text-[12px] font-semibold transition-colors ${
                                sharingActive
                                  ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-300"
                                  : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/12 dark:text-amber-300"
                              }`}
                            >
                              {sharingActive ? (
                                <>
                                  <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
                                  <span>Live ON</span>
                                </>
                              ) : (
                                <>
                                  <Pause className="size-3.5" />
                                  <span>Pause</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}

                        {phase === "arrived" && (
                          <SlideToStartWork
                            disabled={busyAction !== null}
                            loading={busyAction === "working"}
                            onConfirm={() => void transitionPhase("working")}
                          />
                        )}

                        {phase === "working" && (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3.5 py-2.5">
                              <div className="flex items-center gap-2">
                                <Clock3 className="size-4 text-emerald-600 dark:text-emerald-400" />
                                <span className="font-mono text-[16px] font-bold tabular-nums text-neutral-950 dark:text-white">
                                  {formatJobElapsed(workElapsedMs)}
                                </span>
                              </div>
                              {runningEstimateInr != null && (
                                <span className="font-sans text-[12px] font-bold text-emerald-800 tabular-nums dark:text-emerald-300">
                                  Est. {inr(runningEstimateInr)} so far
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void transitionPhase("completed")}
                              className="press flex h-11 w-full items-center justify-center gap-2 rounded-full bg-emerald-600 px-4 font-sans text-[13px] font-bold text-white dark:bg-emerald-500 dark:text-neutral-950"
                            >
                              {busyAction === "completed" ? (
                                <Loader2 className="size-4 animate-spin" />
                              ) : (
                                <CheckCircle2 className="size-4" />
                              )}
                              <span>Complete Job</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      /* FARMER / REQUESTER CONTROLS */
                      <div className="space-y-2">
                        {phase === "working" && (
                          <div className="flex items-center justify-between rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3.5 py-2">
                            <div className="flex items-center gap-2">
                              <Clock3 className="size-4 text-emerald-600 dark:text-emerald-400" />
                              <span className="font-mono text-[15px] font-bold tabular-nums text-neutral-950 dark:text-white">
                                {formatJobElapsed(workElapsedMs)}
                              </span>
                            </div>
                            {runningEstimateInr != null && (
                              <span className="font-sans text-[12px] font-bold text-emerald-800 tabular-nums dark:text-emerald-300">
                                Est. {inr(runningEstimateInr)} so far
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              vibrateLight(6);
                              setPinMenuOpen((o) => !o);
                            }}
                            className="press inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-50 px-3 font-sans text-[12px] font-semibold text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/12 dark:text-emerald-300"
                          >
                            <MapPin className="size-3.5" />
                            <span>{destination ? "Update Pin" : "Set Farm Gate Pin"}</span>
                          </button>

                          <button
                            type="button"
                            aria-pressed={farmerSharing}
                            onClick={toggleFarmerLiveShare}
                            className={`press inline-flex h-10 items-center justify-center gap-1.5 rounded-full border px-3 font-sans text-[12px] font-semibold ${
                              farmerSharing
                                ? "border-sky-500/40 bg-sky-500/12 text-sky-800 dark:text-sky-300"
                                : "border-black/[0.08] bg-[#F4F7F5] text-neutral-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200"
                            }`}
                          >
                            <Radio className="size-3.5" />
                            <span>{farmerSharing ? "Live ON" : "My GPS"}</span>
                          </button>
                        </div>

                        {(phase === "arrived" || phase === "working") && (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void transitionPhase("completed")}
                            className="press flex h-10.5 w-full items-center justify-center gap-1.5 rounded-full bg-emerald-600 px-3 font-sans text-[12.5px] font-bold text-white dark:bg-emerald-500 dark:text-neutral-950"
                          >
                            <CheckCircle2 className="size-4" />
                            <span>Confirm Done</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* QUIET SAFETY ROW: Call (or Message fallback) | Share Trip | Safety */}
                    <div className="grid grid-cols-3 gap-2 pt-0.5">
                      {phone ? (
                        <a
                          href={`tel:${phone}`}
                          className="press inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border border-black/[0.08] bg-[#F4F7F5] px-2.5 font-sans text-[12px] font-semibold text-neutral-900 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-100"
                        >
                          <Phone className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Call</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => sendQuickPing("Call me")}
                          title="No phone added — sends quick 'Call me' alert"
                          className="press inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border border-black/[0.08] bg-[#F4F7F5] px-2.5 font-sans text-[12px] font-semibold text-neutral-800 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200"
                        >
                          <MessageCircle className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Message</span>
                        </button>
                      )}

                      <a
                        href={whatsappSafetyHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => vibrateLight(6)}
                        className="press inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border border-black/[0.08] bg-[#F4F7F5] px-2.5 font-sans text-[12px] font-semibold text-neutral-900 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-100"
                      >
                        <Share2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Share Trip</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => {
                          vibrateLight(6);
                          setSafetyOpen(true);
                        }}
                        className="press inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border border-black/[0.08] bg-[#F4F7F5] px-2.5 font-sans text-[12px] font-semibold text-neutral-900 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-100"
                      >
                        <ShieldAlert className="size-3.5 text-rose-500 dark:text-rose-400" />
                        <span>Safety</span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}

      {/* 3. SAFETY SUB-SHEET */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {safetyOpen && (
              <motion.div
                key={`trip-safety-${match.id}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSafetyOpen(false)}
                className="mm-link-sheet fixed inset-0 z-[105] flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center sm:p-4"
              >
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Trip Safety Options"
                  initial={reducedMotion ? { opacity: 0 } : { y: 40, opacity: 0 }}
                  animate={reducedMotion ? { opacity: 1 } : { y: 0, opacity: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { y: 40, opacity: 0 }}
                  transition={{ duration: reducedMotion ? 0.01 : 0.18 }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md space-y-2.5 rounded-t-[26px] border border-black/[0.08] bg-white p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-neutral-950 shadow-2xl dark:border-white/10 dark:bg-[#141A20] dark:text-slate-100 sm:rounded-[26px]"
                >
                  <div className="mb-1 flex items-center justify-between">
                    <h3 className="font-display text-[16px] font-bold">
                      Safety &amp; Trip Controls
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSafetyOpen(false)}
                      aria-label="Close safety options"
                      className="grid size-8 place-items-center rounded-full bg-[#F1F5F2] text-neutral-600 dark:bg-white/[0.08] dark:text-slate-300"
                    >
                      <X className="size-4" />
                    </button>
                  </div>

                  <a
                    href="tel:112"
                    className="press flex h-12 w-full items-center justify-between rounded-2xl bg-rose-600 px-4 font-sans text-[13.5px] font-bold text-white"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Phone className="size-4" />
                      <span>Call 112 Emergency</span>
                    </span>
                    <ChevronRight className="size-4 opacity-80" />
                  </a>

                  {(sharingActive || farmerSharing) && (
                    <button
                      type="button"
                      onClick={() => {
                        stopAllWatches();
                        void stopOwnerLiveSharing();
                        setSafetyOpen(false);
                      }}
                      className="press flex h-11 w-full items-center justify-between rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 font-sans text-[13px] font-semibold text-amber-900 dark:text-amber-200"
                    >
                      <span>Stop Sharing Location</span>
                      <Radio className="size-4" />
                    </button>
                  )}

                  {(livePing || destination || farmerPing) && (
                    <button
                      type="button"
                      onClick={() => {
                        const coord = livePing ?? destination ?? farmerPing;
                        if (!coord) return;
                        void navigator.clipboard?.writeText(
                          `${coord.lat.toFixed(5)}, ${coord.lng.toFixed(5)}`,
                        );
                        toast.success("Coordinates copied.");
                        setSafetyOpen(false);
                      }}
                      className="press flex h-11 w-full items-center justify-between rounded-2xl border border-black/[0.08] bg-[#F4F7F5] px-4 font-sans text-[13px] font-semibold text-neutral-900 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-100"
                    >
                      <span>Copy Coordinates</span>
                      <Copy className="size-4 text-emerald-600 dark:text-emerald-400" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowIssueInput((s) => !s)}
                    className="press flex h-11 w-full items-center justify-between rounded-2xl border border-black/[0.08] bg-[#F4F7F5] px-4 font-sans text-[13px] font-semibold text-neutral-900 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-100"
                  >
                    <span>Report Issue</span>
                    <AlertTriangle className="size-4 text-amber-500" />
                  </button>

                  {showIssueInput && (
                    <div className="space-y-2 rounded-2xl border border-black/[0.08] bg-[#F4F7F5] p-3 dark:border-white/10 dark:bg-[#0E1318]">
                      <textarea
                        rows={2}
                        value={issueText}
                        onChange={(e) => setIssueText(e.target.value)}
                        placeholder="Describe delay or safety concern…"
                        className="w-full resize-none rounded-xl border border-black/10 bg-white px-3 py-2 font-sans text-[12.5px] outline-none dark:border-white/12 dark:bg-[#141A20]"
                      />
                      <button
                        type="button"
                        disabled={busyAction === "issue" || issueText.trim().length < 4}
                        onClick={() => void handleReportIssue()}
                        className="press h-9 w-full rounded-xl bg-emerald-600 font-sans text-[12px] font-bold text-white disabled:opacity-50"
                      >
                        {busyAction === "issue" ? "Sending…" : "Send Safety Note"}
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void transitionPhase("cancelled")}
                    className="press flex h-11 w-full items-center justify-between rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] px-4 font-sans text-[13px] font-semibold text-rose-600 dark:text-rose-400"
                  >
                    <span>Cancel Booking</span>
                    <X className="size-4" />
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
});
