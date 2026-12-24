import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Lang } from "@/lib/crops";
import { checkCropPhotoQuality } from "@/lib/crop-image";
import { DIAGNOSE_I18N } from "@/lib/diagnose-i18n";

export interface DiagnoseCameraCropItem {
  id: string;
  label: string;
}

export interface DiagnoseCameraModalProps {
  open: boolean;
  lang?: Lang;
  selectedCropId: string | null;
  cropOptions: DiagnoseCameraCropItem[];
  onSelectCrop: (cropId: string | null) => void;
  onClose: () => void;
  onConfirmPhoto: (file: File, previewUrl: string, cropId: string | null) => void;
  /** Optional helper to render the crop badge inside the camera pill */
  renderCropIcon?: (cropId: string) => React.ReactNode;
}

function haptic(ms = 6) {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(ms);
    } catch {
      // ignore unsupported vibration
    }
  }
}

export const DiagnoseCameraModal: React.FC<DiagnoseCameraModalProps> = ({
  open,
  lang = "en",
  selectedCropId,
  cropOptions,
  onSelectCrop,
  onClose,
  onConfirmPhoto,
  renderCropIcon,
}) => {
  const cpy = DIAGNOSE_I18N[lang];
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [hasMultiCamera, setHasMultiCamera] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [showCropStrip, setShowCropStrip] = useState(false);

  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewWarning, setPreviewWarning] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const clearPreview = useCallback(() => {
    setPreviewFile(null);
    setPreviewUrl((old) => {
      if (old && old.startsWith("blob:")) URL.revokeObjectURL(old);
      return null;
    });
    setPreviewWarning(null);
  }, []);

  const startCamera = useCallback(
    async (mode: "environment" | "user") => {
      stopStream();
      setCameraError(null);
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        setCameraError(cpy.cameraUnavailable);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        setCameraReady(true);

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === "function") {
          const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        } else {
          setTorchSupported(false);
        }

        if (typeof navigator.mediaDevices.enumerateDevices === "function") {
          const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
          const cams = devices.filter((d) => d.kind === "videoinput");
          setHasMultiCamera(cams.length > 1);
        }
      } catch {
        setCameraError(cpy.cameraBlocked);
      }
    },
    [cpy.cameraBlocked, cpy.cameraUnavailable, stopStream],
  );

  // Start camera only when modal opens and not showing a captured preview
  useEffect(() => {
    if (!open) {
      stopStream();
      clearPreview();
      setShowCropStrip(false);
      return;
    }
    if (previewUrl) {
      stopStream();
      return;
    }
    void startCamera(facingMode);
    return () => {
      stopStream();
    };
  }, [clearPreview, facingMode, open, previewUrl, startCamera, stopStream]);

  // Safety cleanup on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stopStream();
        clearPreview();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearPreview, onClose, open, stopStream]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
      haptic();
    } catch {
      // torch toggle unsupported on this track
    }
  };

  const inspectQualityFromUrl = async (url: string) => {
    try {
      const q = await checkCropPhotoQuality(url);
      if (!q.ok) {
        if (q.issues.includes("blurry")) setPreviewWarning(cpy.qualityBlurry);
        else if (q.issues.includes("dark")) setPreviewWarning(cpy.qualityDark);
        else if (q.issues.includes("small")) setPreviewWarning(cpy.qualitySmall);
        else setPreviewWarning(null);
      } else {
        setPreviewWarning(null);
      }
    } catch {
      setPreviewWarning(null);
    }
  };

  const handleShutter = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    haptic(6);

    const maxDim = 896;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.78),
    );
    if (!blob) return;

    const file = new File([blob], `leaf-scan-${Date.now()}.jpg`, { type: "image/jpeg" });
    stopStream();
    setPreviewFile(file);
    setPreviewUrl(dataUrl);
    void inspectQualityFromUrl(dataUrl);
  };

  const handleExternalFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    haptic(6);
    const objUrl = URL.createObjectURL(file);
    stopStream();
    setPreviewFile(file);
    setPreviewUrl((old) => {
      if (old && old.startsWith("blob:")) URL.revokeObjectURL(old);
      return objUrl;
    });
    void inspectQualityFromUrl(objUrl);
  };

  const handleConfirm = () => {
    if (!previewFile || !previewUrl) return;
    haptic(6);
    const fileToSend = previewFile;
    const urlToSend = previewUrl;
    stopStream();
    setPreviewFile(null);
    setPreviewUrl(null);
    setPreviewWarning(null);
    onConfirmPhoto(fileToSend, urlToSend, selectedCropId);
  };

  const handleClose = () => {
    haptic(6);
    stopStream();
    clearPreview();
    onClose();
  };

  if (!open || typeof document === "undefined") return null;

  const activeCropLabel = selectedCropId
    ? (cropOptions.find((c) => c.id.toLowerCase() === selectedCropId.toLowerCase())?.label ??
      selectedCropId)
    : cpy.autoShort;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-black text-white flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={cpy.leafCameraAria}
    >
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleExternalFile}
        className="hidden"
      />
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleExternalFile}
        className="hidden"
      />

      {/* Full-bleed live camera feed or captured preview */}
      <div className="relative flex-1 bg-black overflow-hidden">
        {previewUrl ? (
          <img src={previewUrl} alt="Captured leaf" className="w-full h-full object-cover" />
        ) : (
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover transition-opacity duration-200 ${
              cameraReady ? "opacity-100" : "opacity-0"
            }`}
          />
        )}

        {/* Viewfinder corner brackets (when live or ready) */}
        {!previewUrl && !cameraError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-10">
            <div className="relative w-full max-w-[290px] aspect-[3/4]">
              <span className="absolute top-0 left-0 w-7 h-7 border-t-[2.5px] border-l-[2.5px] border-[#34d399] rounded-tl-2xl" />
              <span className="absolute top-0 right-0 w-7 h-7 border-t-[2.5px] border-r-[2.5px] border-[#34d399] rounded-tr-2xl" />
              <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[2.5px] border-l-[2.5px] border-[#34d399] rounded-bl-2xl" />
              <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[2.5px] border-r-[2.5px] border-[#34d399] rounded-br-2xl" />
            </div>
          </div>
        )}

        {/* Graceful fallback when webcam unavailable / denied (keeps popup open cleanly) */}
        {!previewUrl && cameraError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center gap-4">
            <div className="w-16 h-16 rounded-full bg-white/10 border border-white/15 flex items-center justify-center">
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#34d399"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
            </div>
            <p className="text-[14px] text-white/85 max-w-[260px] leading-snug">{cameraError}</p>
            <div className="flex flex-col gap-2.5 w-full max-w-[240px]">
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-full px-5 py-3 rounded-full bg-[#10b981] text-[#04130c] text-[14px] font-bold active:scale-95 transition-transform"
              >
                {cpy.chooseLeafPhoto}
              </button>
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="w-full px-5 py-2.5 rounded-full bg-white/12 border border-white/15 text-white text-[13.5px] font-semibold active:scale-95 transition-transform"
              >
                {cpy.tryCameraAgain}
              </button>
            </div>
          </div>
        )}

        {/* Top bar */}
        <div className="absolute inset-x-0 top-0 pt-[max(14px,env(safe-area-inset-top))] px-4 pb-3 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 via-black/35 to-transparent">
          <button
            type="button"
            onClick={handleClose}
            aria-label={cpy.close}
            className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center active:scale-95 transition-transform shrink-0"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="white"
              strokeWidth="2.4"
              aria-hidden="true"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => {
              haptic(6);
              setShowCropStrip((s) => !s);
            }}
            className="px-3 py-1.5 rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center gap-1.5 text-[12.5px] font-semibold active:scale-95 transition-transform max-w-[180px]"
          >
            {selectedCropId && renderCropIcon && (
              <span className="w-5 h-5 shrink-0 flex items-center justify-center">
                {renderCropIcon(selectedCropId)}
              </span>
            )}
            <span className="truncate">{activeCropLabel}</span>
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {torchSupported && !previewUrl ? (
            <button
              type="button"
              onClick={() => void handleToggleTorch()}
              aria-label={cpy.toggleFlash}
              className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center active:scale-95 transition-transform shrink-0 ${
                torchOn
                  ? "bg-amber-400 text-black border-amber-300"
                  : "bg-black/45 text-white border-white/15"
              }`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
              </svg>
            </button>
          ) : (
            <span className="w-10 h-10 shrink-0" />
          )}
        </div>

        {/* Inline crop switcher strip inside camera */}
        {showCropStrip && (
          <div className="absolute inset-x-3 top-[calc(max(14px,env(safe-area-inset-top))+54px)] z-20 rounded-2xl bg-black/80 backdrop-blur-md border border-white/15 p-2 flex gap-1.5 overflow-x-auto mm-d-no-scrollbar">
            <button
              type="button"
              onClick={() => {
                onSelectCrop(null);
                setShowCropStrip(false);
              }}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold shrink-0 ${
                selectedCropId === null ? "bg-[#10b981] text-[#04130c]" : "bg-white/10 text-white"
              }`}
            >
              {cpy.autoShort}
            </button>
            {cropOptions.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onSelectCrop(c.id);
                  setShowCropStrip(false);
                }}
                className={`px-3 py-1.5 rounded-full text-[12px] font-semibold shrink-0 ${
                  selectedCropId?.toLowerCase() === c.id.toLowerCase()
                    ? "bg-[#10b981] text-[#04130c]"
                    : "bg-white/10 text-white"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}

        {/* Calm 1-line top hint pill (live mode) OR quality badge (preview mode) */}
        {!previewUrl && !cameraError && (
          <div className="pointer-events-none absolute inset-x-0 top-[calc(max(14px,env(safe-area-inset-top))+58px)] flex justify-center">
            <span className="px-3 py-1 rounded-full bg-black/45 backdrop-blur-md border border-white/10 text-[12px] font-medium text-white/90">
              {cpy.cameraHint}
            </span>
          </div>
        )}
        {previewUrl && previewWarning && (
          <div className="pointer-events-none absolute inset-x-0 top-[calc(max(14px,env(safe-area-inset-top))+58px)] flex justify-center px-4">
            <span className="px-3.5 py-1.5 rounded-full bg-amber-500/90 text-[#111] text-[12.5px] font-bold shadow-lg">
              {previewWarning}
            </span>
          </div>
        )}
      </div>

      {/* Bottom control bar */}
      <div className="bg-black/90 backdrop-blur-md border-t border-white/10 px-6 pt-4 pb-[max(20px,env(safe-area-inset-bottom))]">
        {previewUrl ? (
          <div className="flex items-center gap-3 max-w-[420px] mx-auto">
            <button
              type="button"
              onClick={() => {
                haptic(6);
                clearPreview();
              }}
              className="px-5 py-3.5 rounded-full bg-white/12 border border-white/15 text-[14px] font-semibold active:scale-95 transition-transform"
            >
              {cpy.retake}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="flex-1 py-3.5 rounded-full bg-[#10b981] text-[#04130c] text-[14.5px] font-bold active:scale-[0.97] transition-transform"
            >
              {cpy.checkLeaf} →
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between max-w-[340px] mx-auto">
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="flex flex-col items-center gap-1 min-w-[60px] active:scale-95 transition-transform"
            >
              <span className="w-11 h-11 rounded-full bg-white/12 border border-white/15 flex items-center justify-center">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="white"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                  <circle cx="9" cy="9" r="2" />
                  <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                </svg>
              </span>
              <span className="text-[11px] font-medium text-white/85">{cpy.gallery}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (cameraReady) void handleShutter();
                else if (!cameraError) nativeCameraInputRef.current?.click();
              }}
              aria-label={cpy.capturePhotoAria}
              disabled={!cameraReady && Boolean(cameraError)}
              className={`w-[74px] h-[74px] rounded-full border-[3.5px] border-white p-1 flex items-center justify-center active:scale-[0.92] transition-transform ${
                !cameraReady && cameraError ? "opacity-40" : ""
              }`}
            >
              <span className="w-full h-full rounded-full bg-white block" />
            </button>

            <div className="min-w-[60px] flex justify-center">
              {hasMultiCamera && cameraReady ? (
                <button
                  type="button"
                  onClick={() => {
                    haptic(6);
                    setFacingMode((m) => (m === "environment" ? "user" : "environment"));
                  }}
                  aria-label="Switch camera"
                  className="flex flex-col items-center gap-1 active:scale-95 transition-transform"
                >
                  <span className="w-11 h-11 rounded-full bg-white/12 border border-white/15 flex items-center justify-center">
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="white"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
                      <path d="M13 5h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5" />
                      <circle cx="12" cy="12" r="3" />
                      <path d="m18 22-3-3 3-3" />
                      <path d="m6 2 3 3-3 3" />
                    </svg>
                  </span>
                  <span className="text-[11px] font-medium text-white/85">{cpy.flip}</span>
                </button>
              ) : (
                <span className="w-11 h-11" />
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
