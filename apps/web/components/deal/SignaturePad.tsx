"use client";

import { useEffect, useRef, useState } from "react";
import { PAD, strokesToPath } from "@applyvue/core/deal/sign";

export type SignatureValue =
  { method: "typed"; drawing: null } | { method: "drawn"; drawing: string | null };

const SCRIPT = `"Snell Roundhand","Segoe Script","Brush Script MT",cursive`;

/**
 * Type or draw a signature. A drawing is kept as straight segments on a 600 by 200 box (the
 * same form the database accepts), so it looks the same in the signed copy.
 */
export function SignaturePad({
  name,
  value,
  onChange,
  disabled,
}: {
  /** The signer's name, shown as the typed signature. */
  name: string;
  value: SignatureValue;
  onChange: (v: SignatureValue) => void;
  disabled?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const strokes = useRef<[number, number][][]>([]);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  const paint = () => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = getComputedStyle(c).color;
    for (const s of strokes.current) {
      ctx.beginPath();
      s.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      if (s.length === 1 && s[0]) ctx.lineTo(s[0][0] + 1, s[0][1]);
      ctx.stroke();
    }
  };

  useEffect(paint, [value.method]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * PAD.width,
      ((e.clientY - r.top) / r.height) * PAD.height,
    ];
  };
  const finish = () => {
    drawing.current = false;
    const path = strokesToPath(strokes.current);
    setEmpty(path === null);
    onChange({ method: "drawn", drawing: path });
  };

  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="Signature" className="flex gap-1 text-small">
        {(["typed", "drawn"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={value.method === m}
            disabled={disabled}
            onClick={() => {
              onChange(
                m === "typed"
                  ? { method: "typed", drawing: null }
                  : { method: "drawn", drawing: strokesToPath(strokes.current) },
              );
            }}
            className={`rounded-input px-2 py-1 ${
              value.method === m
                ? "bg-surface-2 font-medium text-text"
                : "text-muted hover:text-text"
            }`}
          >
            {m === "typed" ? "Type" : "Draw"}
          </button>
        ))}
      </div>
      {value.method === "typed" ? (
        <p
          className="flex h-20 items-center rounded-input border border-border bg-white px-3 text-[28px] text-[#1a1a1a]"
          style={{ fontFamily: SCRIPT }}
          aria-label="Your typed signature"
        >
          {name.trim() || <span className="text-small text-muted">Type your name above</span>}
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          <canvas
            ref={canvas}
            width={PAD.width}
            height={PAD.height}
            aria-label="Draw your signature here with a mouse, finger or pen"
            className="aspect-[3/1] w-full touch-none rounded-input border border-border bg-white text-[#1a1a1a]"
            onPointerDown={(e) => {
              if (disabled) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drawing.current = true;
              strokes.current.push([point(e)]);
              paint();
            }}
            onPointerMove={(e) => {
              if (!drawing.current) return;
              strokes.current.at(-1)?.push(point(e));
              paint();
            }}
            onPointerUp={finish}
            onPointerCancel={finish}
          />
          <div className="flex justify-between text-caption text-muted">
            <span>{empty ? "Sign inside the box." : "Looks good? Or clear and try again."}</span>
            <button
              type="button"
              className="hover:text-text"
              disabled={disabled}
              onClick={() => {
                strokes.current = [];
                setEmpty(true);
                paint();
                onChange({ method: "drawn", drawing: null });
              }}
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
