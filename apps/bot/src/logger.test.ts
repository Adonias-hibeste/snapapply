import { describe, expect, it } from "vitest";
import { Writable } from "node:stream";
import { createLogger } from "./logger.js";

function capture() {
  const lines: Record<string, unknown>[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
      callback();
    },
  });
  return { lines, logger: createLogger({ level: "info", destination }) };
}

describe("createLogger", () => {
  it("redacts message bodies and personal fields", () => {
    const { lines, logger } = capture();
    logger.info(
      {
        text: "my draft",
        email: "someone@example.com",
        from: { first_name: "Abebe", username: "abebe" },
        update: { message: { text: "secret" } },
        jobId: "job-1",
      },
      "handled",
    );
    const line = lines[0];
    expect(line?.text).toBe("[redacted]");
    expect(line?.email).toBe("[redacted]");
    expect(line?.from).toEqual({ first_name: "[redacted]", username: "[redacted]" });
    expect(line?.update).toEqual({ message: "[redacted]" });
    expect(line?.jobId).toBe("job-1");
  });
});
