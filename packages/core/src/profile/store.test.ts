import { describe, expect, it, vi } from "vitest";
import type { DocName, ProfileDocs } from "./docs.js";
import { ProfileStore } from "./store.js";

const files: Record<DocName, string> = {
  me: "## Identity\n- Name: From Files\n",
  proofs: "## app\n- Project: File app\n- What I built: An app\n",
  banned_phrases: "",
  style: "",
};
const docs = {
  read: (name: DocName) => Promise.resolve(files[name]),
  write: () => Promise.resolve(),
} as unknown as ProfileDocs;

const library = {
  profile: {
    facts: [{ id: "identity.name", section: "Identity", text: "Name: From Library" }],
    unverified: [],
    privateValues: [],
  },
  proofs: [{ id: "lib-app", project: "Library app", tags: [], built: "A library app" }],
};

describe("ProfileStore with a library", () => {
  it("drafts from the library when it has something", async () => {
    const loaded = await new ProfileStore(docs, () => Promise.resolve(library)).load();
    expect(loaded.profile.facts[0]?.text).toBe("Name: From Library");
    expect(loaded.proofs.map((p) => p.id)).toEqual(["lib-app"]);
  });

  it("uses the files when the library is not linked or empty", async () => {
    const loaded = await new ProfileStore(docs, () => Promise.resolve(null)).load();
    expect(loaded.profile.facts[0]?.text).toBe("Name: From Files");
  });

  it("uses the files and reports it when the library cannot be read", async () => {
    const onError = vi.fn();
    const loaded = await new ProfileStore(
      docs,
      () => Promise.reject(new Error("down")),
      onError,
    ).load();
    expect(loaded.proofs.map((p) => p.id)).toEqual(["app"]);
    expect(onError).toHaveBeenCalled();
  });
});
