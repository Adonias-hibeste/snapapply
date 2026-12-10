import { useId } from "react";

// The Applyvue mark: an "a" whose stem runs into a check. Same drawing as docs/brand.
export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFC14D" />
          <stop offset="1" stopColor="#E8891A" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id})`} />
      <g
        transform="translate(-3 1)"
        fill="none"
        stroke="#1A1205"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="26" cy="34" r="10" />
        <path d="M36 25V40Q36 44 39.5 44Q41.5 44 42.8 41.8L52 21" />
      </g>
    </svg>
  );
}

export function Logo({ size = 24 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2">
      <LogoMark size={size} />
      <span className="font-semibold tracking-[-0.02em]" style={{ fontSize: size * 0.72 }}>
        Applyvue
      </span>
    </span>
  );
}
