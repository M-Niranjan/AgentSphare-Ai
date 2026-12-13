"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, SwitchCamera, Upload, X } from "lucide-react";

interface CameraCaptureModalProps {
  onCapture: (file: File, previewUrl: string) => void;
  onFallbackUpload: () => void;
  onClose: () => void;
}

export function CameraCaptureModal({ onCapture, onFallbackUpload, onClose }: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: "user" | "environment") => {
      stopStream();
      setErrorMsg(null);
      setStarting(true);
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setErrorMsg("Camera access is not supported in this browser context. Please upload an image from your device instead.");
        setStarting(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode, width: { ideal: 960 }, height: { ideal: 960 } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        setHasMultipleCameras(devices.filter((d) => d.kind === "videoinput").length > 1);
      } catch (err) {
        const name = err instanceof DOMException ? err.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setErrorMsg("Camera permission was denied. Enable camera access in browser site settings or upload a photo from your device.");
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          setErrorMsg("No camera device was detected on this machine. Use Upload from Device below.");
        } else {
          setErrorMsg("Unable to access camera right now. Try uploading a photo from your device.");
        }
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    void startCamera(facingMode);
    return () => {
      stopStream();
    };
  }, [facingMode, startCamera, stopStream]);

  useEffect(() => {
    return () => {
      if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    };
  }, [capturedUrl]);

  function handleTakeSnapshot() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (facingMode === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        setCapturedBlob(blob);
        setCapturedUrl(url);
        stopStream();
      },
      "image/jpeg",
      0.92
    );
  }

  function handleRetake() {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    setCapturedUrl(null);
    setCapturedBlob(null);
    void startCamera(facingMode);
  }

  function handleConfirmCapture() {
    if (!capturedBlob || !capturedUrl) return;
    const file = new File([capturedBlob], "camera-photo.jpg", { type: "image/jpeg" });
    onCapture(file, capturedUrl);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Take Profile Photo with Camera"
      onClick={() => {
        stopStream();
        onClose();
      }}
    >
      <div
        className="neural-glass-premium w-full max-w-md p-5 space-y-4 text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-[var(--accent-primary)]" />
            <h3 className="font-display text-sm font-semibold">Camera Photo Capture</h3>
          </div>
          <button
            type="button"
            aria-label="Close camera modal"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative aspect-square w-full overflow-hidden rounded-xl border bg-[var(--bg-primary)] flex items-center justify-center">
          {errorMsg ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-[var(--status-warning)] font-medium leading-relaxed">{errorMsg}</p>
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  onClose();
                  onFallbackUpload();
                }}
                className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 font-medium"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload from Device Instead
              </button>
            </div>
          ) : capturedUrl ? (
            <img src={capturedUrl} alt="Captured preview" className="h-full w-full object-cover" />
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`h-full w-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""}`}
              />
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-[var(--bg-primary)]/80 text-[var(--text-secondary)]">
                  Initialising camera stream...
                </div>
              )}
              <div className="pointer-events-none absolute inset-6 rounded-full border-2 border-white/50 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {!errorMsg && !capturedUrl && (
            <>
              {hasMultipleCameras ? (
                <button
                  type="button"
                  onClick={() => setFacingMode((m) => (m === "user" ? "environment" : "user"))}
                  className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface-alt)] px-3 py-2 font-medium hover:bg-[var(--bg-hover)]"
                >
                  <SwitchCamera className="h-3.5 w-3.5" />
                  Switch Camera
                </button>
              ) : (
                <span className="text-[11px] text-[var(--text-muted)]">Align face within circle</span>
              )}
              <button
                type="button"
                disabled={starting}
                onClick={handleTakeSnapshot}
                className="nexus-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-medium"
              >
                <Camera className="h-3.5 w-3.5" />
                Capture Photo
              </button>
            </>
          )}

          {capturedUrl && (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-surface-alt)] px-3.5 py-2 font-medium hover:bg-[var(--bg-hover)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retake
              </button>
              <button
                type="button"
                onClick={handleConfirmCapture}
                className="nexus-btn-primary rounded-xl px-4 py-2 font-medium"
              >
                Continue to Crop
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
