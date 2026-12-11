"use client";

import { useEffect, useState } from "react";
import { cx } from "@applyvue/ui/cx";

export const cell =
  "h-8 w-full rounded-input border border-transparent bg-transparent px-2 text-small outline-none transition-colors hover:border-border focus:border-accent focus:bg-surface";

/**
 * A number typed by hand. Each valid value is applied at once, so totals update while typing;
 * on leaving the cell the text goes back to the stored value, so a half-typed number never sticks.
 */
export function NumberCell<T>({
  value,
  show,
  parse,
  onChange,
  label,
  className,
  suffix,
}: {
  value: T;
  show: (v: T) => string;
  parse: (text: string) => T | null;
  onChange: (v: T) => void;
  label: string;
  className?: string;
  suffix?: string;
}) {
  const [text, setText] = useState(show(value));
  const [focused, setFocused] = useState(false);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (!focused) setText(show(value));
  }, [value, focused, show]);
  return (
    <span className="relative flex items-center">
      <input
        aria-label={label}
        aria-invalid={bad}
        inputMode="decimal"
        value={text}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
          setBad(false);
          setText(show(value));
        }}
        onChange={(e) => {
          setText(e.target.value);
          const parsed = parse(e.target.value);
          setBad(parsed === null);
          if (parsed !== null) onChange(parsed);
        }}
        className={cx(
          cell,
          "text-right tabular-nums",
          suffix && "pr-6",
          bad && "border-danger",
          className,
        )}
      />
      {suffix && (
        <span className="pointer-events-none absolute right-2 text-caption text-muted">
          {suffix}
        </span>
      )}
    </span>
  );
}
