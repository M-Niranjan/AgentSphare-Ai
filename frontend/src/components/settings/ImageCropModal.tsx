"use client";

import React, { useEffect, useRef, useState } from "react";
import { RotateCw, X, ZoomIn } from "lucide-react";

interface ImageCropModalProps {
  imageSrc: string;
  saving?: boolean;
  errorMsg?: string | null;
  onSaveBlob: (blob: Blob) => Promise<void> | void;
  onCancel: () => void;
}

export function ImageCropModal({ imageSrc, saving, errorMsg, onSaveBlob, onCancel }: ImageCropModalProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const [loaded, setLoaded] = useState(false);
  const [zoom, setZoom] = useState(1.1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      setLoaded(true);
    };
    img.onerror = () => {
      setLocalError("Could not decode the selected image. Try another JPEG, PNG, or WebP image.");
    };
    img.src = imageSrc;
  }, [imageSrc]);

  useEffect(() => {
    if (!loaded || !imgRef.current || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = canvas.width;
    const img = imgRef.current;
    ctx.clearRect(0, 0, size, size);

    const baseScale = Math.max(size / img.width, size / img.height);
    const scale = baseScale * zoom;

    ctx.save();
    ctx.translate(size / 2 + offset.x, size / 2 + offset.y);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
  }, [loaded, zoom, rotation, offset]);

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragRef.current.active) return;
    setOffset({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  }

  function handlePointerUp() {
    dragRef.current.active = false;
  }

  async function handleConfirmCrop() {
    if (!previewCanvasRef.current) return;
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = 320;
    exportCanvas.height = 320;
    const ectx = exportCanvas.getContext("2d");
    if (!ectx || !imgRef.current) return;

    const img = imgRef.current;
    const ratio = 320 / previewCanvasRef.current.width;
    const baseScale = Math.max(320 / img.width, 320 / img.height);
    const scale = baseScale * zoom;

    ectx.fillStyle = "#ffffff";
    ectx.fillRect(0, 0, 320, 320);
    ectx.save();
    ectx.translate(160 + offset.x * ratio, 160 + offset.y * ratio);
    ectx.rotate((rotation * Math.PI) / 180);
    ectx.scale(scale, scale);
    ectx.drawImage(img, -img.width / 2, -img.height / 2);
    ectx.restore();

    exportCanvas.toBlob(
      async (blob) => {
        if (!blob) {
          setLocalError("Failed to compress cropped photograph.");
          return;
        }
        await onSaveBlob(blob);
      },
      "image/webp",
      0.88
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Crop Profile Photograph"
      onClick={onCancel}
    >
      <div
        className="neural-glass-premium w-full max-w-md p-5 space-y-4 text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold">Adjust &amp; Crop Profile Photo</h3>
            <p className="text-[11px] text-[var(--text-muted)]">Drag image to reposition · compressed to WebP on save</p>
          </div>
          <button
            type="button"
            aria-label="Close crop modal"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative mx-auto h-64 w-64 overflow-hidden rounded-xl border bg-[var(--bg-primary)] touch-none">
          <canvas
            ref={previewCanvasRef}
            width={256}
            height={256}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="h-full w-full cursor-grab active:cursor-grabbing"
          />
          <div className="pointer-events-none absolute inset-2 rounded-full border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
        </div>

        <div className="space-y-2.5">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="inline-flex items-center gap-1 font-medium">
                <ZoomIn className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Zoom
              </span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">{zoom.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              aria-label="Zoom"
              min="0.7"
              max="3.0"
              step="0.05"
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="flex items-center gap-3">
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1">
                <span className="font-medium">Rotation</span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">{rotation}°</span>
              </div>
              <input
                type="range"
                aria-label="Rotation"
                min="-180"
                max="180"
                step="1"
                value={rotation}
                onChange={(e) => setRotation(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <button
              type="button"
              onClick={() => setRotation((r) => ((r + 90 + 180) % 360) - 180)}
              className="mt-4 inline-flex items-center gap-1 rounded-lg border bg-[var(--bg-surface-alt)] px-2.5 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
            >
              <RotateCw className="h-3.5 w-3.5" />
              90°
            </button>
          </div>
        </div>

        {(localError || errorMsg) && (
          <p className="rounded-lg bg-[var(--status-error-bg)] px-3 py-2 text-[var(--status-error)]">
            {localError || errorMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border bg-[var(--bg-surface-alt)] px-4 py-2 font-medium hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!loaded || Boolean(saving)}
            onClick={handleConfirmCrop}
            className="nexus-btn-primary rounded-xl px-4 py-2 font-medium"
          >
            {saving ? "Saving Photo..." : "Save Photo"}
          </button>
        </div>
      </div>
    </div>
  );
}
