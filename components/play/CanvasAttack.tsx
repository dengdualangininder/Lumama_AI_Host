"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type CanvasAttackProps = {
  disabled?: boolean;
  submitting?: boolean;
  onSubmit?: (imageDataUrl: string) => Promise<void> | void;
};

// Light surface + dark high-contrast stroke so the server PNG non-blank pixel
// check passes. Backing store is capped (dpr<=2, css<=640) so the exported PNG
// stays well under the 800_000 byte/char route limit and the 2048px dimension cap.
const SURFACE_COLOR = "#f7fbf8";
const STROKE_COLOR = "#10231f";
const STROKE_WIDTH = 4;
const MAX_DPR = 2;
const MAX_PAYLOAD_CHARS = 800_000;

export function CanvasAttack({
  disabled = false,
  submitting = false,
  onSubmit,
}: CanvasAttackProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const hasDrawingRef = useRef(false);
  const [hasDrawing, setHasDrawing] = useState(false);
  const [hint, setHint] = useState("");

  const applyContextDefaults = (ctx: CanvasRenderingContext2D) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = STROKE_WIDTH;
    ctx.strokeStyle = STROKE_COLOR;
    ctx.fillStyle = STROKE_COLOR;
  };

  // Size the backing store to device pixels, preserving the current drawing
  // across resizes. Resizing a canvas resets its context, so defaults are
  // re-applied every time.
  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const cssWidth = Math.max(1, Math.round(rect.width));
    const cssHeight = Math.max(1, Math.round(rect.height));
    const nextWidth = Math.round(cssWidth * dpr);
    const nextHeight = Math.round(cssHeight * dpr);
    if (canvas.width === nextWidth && canvas.height === nextHeight) {
      return;
    }

    const previous = hasDrawingRef.current
      ? canvas.toDataURL("image/png")
      : null;
    canvas.width = nextWidth;
    canvas.height = nextHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = SURFACE_COLOR;
    ctx.fillRect(0, 0, cssWidth, cssHeight);
    applyContextDefaults(ctx);
    if (previous) {
      const image = new Image();
      image.onload = () => {
        ctx.drawImage(image, 0, 0, cssWidth, cssHeight);
      };
      image.src = previous;
    }
  }, []);

  useEffect(() => {
    setupCanvas();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => setupCanvas());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [setupCanvas]);

  function pointFromEvent(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled || submitting) {
      return;
    }
    event.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) {
      return;
    }
    canvas.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    const point = pointFromEvent(event);
    lastPointRef.current = point;
    // Draw a dot so a single tap leaves a mark.
    ctx.beginPath();
    ctx.arc(point.x, point.y, STROKE_WIDTH / 2, 0, Math.PI * 2);
    ctx.fill();
    if (!hasDrawingRef.current) {
      hasDrawingRef.current = true;
      setHasDrawing(true);
    }
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) {
      return;
    }
    event.preventDefault();
    const ctx = canvasRef.current?.getContext("2d");
    const last = lastPointRef.current;
    if (!ctx || !last) {
      return;
    }
    const point = pointFromEvent(event);
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    lastPointRef.current = point;
  }

  function endStroke(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) {
      return;
    }
    event.preventDefault();
    drawingRef.current = false;
    lastPointRef.current = null;
    const canvas = canvasRef.current;
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) {
      return;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = SURFACE_COLOR;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    applyContextDefaults(ctx);
    hasDrawingRef.current = false;
    setHasDrawing(false);
    setHint("");
  }

  async function submitSketch() {
    const canvas = canvasRef.current;
    if (!canvas || disabled || submitting || !hasDrawingRef.current) {
      return;
    }
    const dataUrl = canvas.toDataURL("image/png");
    if (dataUrl.length > MAX_PAYLOAD_CHARS) {
      setHint("Sketch too detailed to send, clear and draw a simpler symbol.");
      return;
    }
    setHint("");
    await onSubmit?.(dataUrl);
  }

  const submitDisabled = disabled || submitting || !hasDrawing;

  return (
    <section className="canvas-shell" aria-label="Canvas attack">
      <p className="eyebrow">Sketch attack</p>
      <canvas
        ref={canvasRef}
        className="canvas-surface"
        aria-label="Sketch drawing surface"
        aria-disabled={disabled}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
        onPointerLeave={endStroke}
      />
      <p className="form-hint">
        {disabled
          ? "Sketch pad unlocks when the host starts the sketch round."
          : hint || "Draw a bold, simple symbol, then submit."}
      </p>
      <div className="canvas-actions">
        <button
          type="button"
          className="secondary-button"
          onClick={clearCanvas}
          disabled={disabled || submitting}
        >
          Clear
        </button>
        <button type="button" onClick={submitSketch} disabled={submitDisabled}>
          {submitting ? "Submitting..." : "Submit sketch"}
        </button>
      </div>
    </section>
  );
}
