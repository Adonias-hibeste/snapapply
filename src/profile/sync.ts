import { contentHash, DOC_NAMES, type DocName, type RemoteDoc } from "./docs.js";

export interface SyncTarget {
  remote(name: DocName): Promise<RemoteDoc | null>;
  sync(name: DocName, content: string): Promise<void>;
}

export interface LocalDocs {
  read(name: DocName): Promise<string>;
  write(name: DocName, content: string): Promise<void>;
}

export type SyncResult = "updated" | "unchanged" | "conflict" | "missing";

export async function push(
  local: LocalDocs,
  target: SyncTarget,
  force: boolean,
): Promise<Record<DocName, SyncResult>> {
  const results = {} as Record<DocName, SyncResult>;
  for (const name of DOC_NAMES) {
    const content = await local.read(name);
    const remote = await target.remote(name);
    if (!content) results[name] = "missing";
    else if (remote?.content === content) results[name] = "unchanged";
    else if (remote && contentHash(remote.content) !== remote.syncedHash && !force) {
      // Samples added from Telegram would be lost.
      results[name] = "conflict";
    } else {
      await target.sync(name, content);
      results[name] = "updated";
    }
  }
  return results;
}

export async function pull(
  local: LocalDocs,
  target: SyncTarget,
): Promise<Record<DocName, SyncResult>> {
  const results = {} as Record<DocName, SyncResult>;
  for (const name of DOC_NAMES) {
    const remote = await target.remote(name);
    if (!remote) results[name] = "missing";
    else if ((await local.read(name)) === remote.content) results[name] = "unchanged";
    else {
      await local.write(name, remote.content);
      await target.sync(name, remote.content);
      results[name] = "updated";
    }
  }
  return results;
}
