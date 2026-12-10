import { describe, expect, it } from "vitest";
import {
  add,
  format,
  minorSchema,
  money,
  mulDiv,
  parseMajor,
  percentOf,
  split,
  sub,
  sum,
} from "./money.js";

const usd = (n: number) => money(n, "USD");

describe("money", () => {
  it("adds and subtracts in one currency only", () => {
    expect(add(usd(150), usd(250))).toEqual(usd(400));
    expect(sub(usd(150), usd(250))).toEqual(usd(-100));
    expect(sum([usd(1), usd(2), usd(3)], "USD")).toEqual(usd(6));
    expect(() => add(usd(1), money(1, "EUR"))).toThrow("currency mismatch");
  });

  it("rounds half away from zero", () => {
    expect(mulDiv(5n, 1n, 2n)).toBe(3n);
    expect(mulDiv(-5n, 1n, 2n)).toBe(-3n);
    expect(mulDiv(4n, 1n, 3n)).toBe(1n);
    expect(mulDiv(10n, 1n, -4n)).toBe(-3n);
    expect(() => mulDiv(1n, 1n, 0n)).toThrow("division");
    expect(percentOf(usd(999), 3333)).toEqual(usd(333));
  });

  it("splits so the parts always add up", () => {
    const parts = split(usd(100_00), [3333, 3333, 3334]);
    expect(parts.map((p) => p.amount)).toEqual([3333n, 3333n, 3334n]);
    const odd = split(usd(1), [5000, 5000]);
    expect(odd.map((p) => p.amount)).toEqual([1n, 0n]);
    expect(sum(split(usd(12_345_67), [2500, 2500, 5000]), "USD")).toEqual(usd(12_345_67));
  });

  it("parses and formats amounts", () => {
    expect(parseMajor("1,234.5")).toBe(123450n);
    expect(parseMajor("-3")).toBe(-300n);
    expect(parseMajor("12.345")).toBeNull();
    expect(parseMajor("abc")).toBeNull();
    expect(format(usd(123450))).toBe("$1,234.50");
    expect(format(money(5000, "EUR"), "en")).toBe("€50.00");
  });

  it("reads bigints from JSON and Postgres", () => {
    expect(minorSchema.parse("123")).toBe(123n);
    expect(minorSchema.parse(5)).toBe(5n);
    expect(minorSchema.safeParse(1.5).success).toBe(false);
  });
});
