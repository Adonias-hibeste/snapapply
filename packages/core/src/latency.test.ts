import { describe, expect, it } from "vitest";
import { latencyByTask, percentile, type RunRow } from "./latency.js";

const run = (task: string, first: number | null, total: number, status = "ok"): RunRow => ({
  task,
  first_token_ms: first,
  latency_ms: total,
  status,
  cost_micro_usd: 100,
});

describe("percentile", () => {
  it("uses the nearest rank", () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
    expect(percentile([], 50)).toBeNull();
  });
});

describe("latencyByTask", () => {
  it("judges quick edits against the M3 targets once there are enough runs", () => {
    const fast = Array.from({ length: 5 }, () => run("quick_edit", 500, 1500));
    expect(latencyByTask(fast)[0]?.meetsTarget).toBe(true);
    const slow = Array.from({ length: 5 }, () => run("quick_edit", 900, 1500));
    expect(latencyByTask(slow)[0]?.meetsTarget).toBe(false);
    expect(latencyByTask(fast.slice(0, 4))[0]?.meetsTarget).toBeNull();
  });

  it("leaves failed and stopped runs out of the speed but counts them", () => {
    const [row] = latencyByTask([
      run("quick_edit", 400, 1000),
      run("quick_edit", null, 30_000, "error"),
      run("quick_edit", 200, 300, "cancelled"),
    ]);
    expect(row).toMatchObject({ runs: 3, failed: 1, cancelled: 1, firstP50: 400, totalP95: 1000 });
    expect(row?.costUsd).toBeCloseTo(0.0003);
  });

  it("has no target for tasks without one, and sorts slowest first", () => {
    const rows = latencyByTask([run("fit", null, 4000), run("quick_edit", 100, 500)]);
    expect(rows.map((r) => r.task)).toEqual(["fit", "quick_edit"]);
    expect(rows[0]).toMatchObject({ meetsTarget: null, firstP50: null, totalP50: 4000 });
  });
});
