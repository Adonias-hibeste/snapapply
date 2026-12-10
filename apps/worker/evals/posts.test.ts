import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHANNELS } from "@applyvue/core/pipeline/schema";
import { RED_FLAG_KINDS } from "@applyvue/ai/pipeline/fit";
import { loosely, type Post } from "./posts.js";

const read = (f: string) =>
  JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8")) as unknown;
const { posts } = read("./posts.json") as { posts: Post[] };
const { projects } = read("./library.json") as { projects: { key: string }[] };
const keys = new Set(projects.map((p) => p.key));

describe("eval posts", () => {
  it("has 30 posts with unique ids", () => {
    expect(posts).toHaveLength(30);
    expect(new Set(posts.map((p) => p.id)).size).toBe(30);
  });

  it.each(posts.map((p) => [p.id, p] as const))("%s is well formed", (_id, post) => {
    const e = post.expected;
    if (e.channel) expect(CHANNELS).toContain(e.channel);
    for (const k of e.best ?? []) expect(keys).toContain(k);
    for (const f of e.red_flags) expect(RED_FLAG_KINDS).toContain(f);
    // What the post should yield is really in it, character for character.
    if (e.contact_email) expect(post.text).toContain(e.contact_email);
    if (e.company) expect(post.text).toContain(e.company);
    if (e.input_kind === "job_post") expect(e.verdict).not.toBeNull();
  });

  it("compares loosely", () => {
    expect(loosely("Flutter Developer (contract)", "Flutter Developer")).toBe(true);
    expect(loosely(null, null)).toBe(true);
    expect(loosely("iOS Engineer", "Data Scientist")).toBe(false);
  });
});
