// Fetches a web page the user gave us (their portfolio site) without letting that address reach
// anything private: no local, private-network, link-local or cloud metadata addresses, on the
// first request or after any redirect. Addresses are checked when the connection is made, so a
// name that resolves differently the second time (DNS rebinding) is caught too.
import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

export const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
const USER_AGENT = "ApplyvueReader/1.0 (portfolio import requested by the site owner)";

export class FetchRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FetchRefused";
  }
}

function ipv4Parts(ip: string): number[] | null {
  const parts = ip.split(".").map(Number);
  return parts.length === 4 && parts.every((p) => Number.isInteger(p) && p >= 0 && p <= 255)
    ? parts
    : null;
}

/** True only for addresses on the public internet. */
export function isPublicAddress(ip: string): boolean {
  const v4 = ipv4Parts(ip);
  if (v4) {
    const [a = 0, b = 0, c = 0] = v4;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a === 169 && b === 254) return false; // link-local, cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a === 198 && b === 51 && c === 100) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    if (a >= 224) return false; // multicast and reserved
    return true;
  }
  if (isIP(ip) !== 6) return false;
  const lower = ip.toLowerCase();
  // IPv4 written inside IPv6 (::ffff:10.0.0.1, 64:ff9b::10.0.0.1) is judged as IPv4.
  const embedded = /(?:^::ffff:|^64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (embedded?.[1]) return isPublicAddress(embedded[1]);
  if (lower === "::" || lower === "::1") return false;
  if (/^::ffff:/.test(lower)) return false;
  const first = parseInt(lower.split(":")[0] || "0", 16);
  if ((first & 0xfe00) === 0xfc00) return false; // unique local fc00::/7
  if ((first & 0xffc0) === 0xfe80) return false; // link-local fe80::/10
  if ((first & 0xff00) === 0xff00) return false; // multicast
  if (lower.startsWith("2001:db8:") || lower.startsWith("2001:0db8:")) return false;
  return true;
}

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/** dns.lookup that fails for any non-public address. */
export function safeLookup(hostname: string, options: LookupOptions, callback: LookupCallback) {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) {
      callback(err, []);
      return;
    }
    const list = addresses;
    if (list.length === 0 || !list.every((a) => isPublicAddress(a.address))) {
      callback(new FetchRefused("That address is not on the public internet."), []);
      return;
    }
    if (options.all) callback(null, list);
    else callback(null, list[0]?.address ?? "", list[0]?.family);
  });
}

export function checkUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchRefused("That is not a web address.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new FetchRefused("Only http and https addresses can be read.");
  }
  if (url.username || url.password) throw new FetchRefused("Addresses with passwords are refused.");
  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new FetchRefused("Only standard web ports can be read.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // Node skips the lookup for a literal IP, so those are checked here.
  if (isIP(host) && !isPublicAddress(host)) {
    throw new FetchRefused("That address is not on the public internet.");
  }
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new FetchRefused("That address is not on the public internet.");
  }
  return url;
}

export interface FetchedPage {
  url: string;
  contentType: string;
  body: string;
}

function requestOnce(url: URL): Promise<{ status: number; location?: string; page?: FetchedPage }> {
  const client = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.get(
      url,
      {
        lookup: safeLookup,
        timeout: TIMEOUT_MS,
        headers: { "user-agent": USER_AGENT, accept: "text/html,text/plain;q=0.9" },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, ...(res.headers.location ? { location: res.headers.location } : {}) });
          return;
        }
        const contentType = (res.headers["content-type"] ?? "").toLowerCase();
        if (status !== 200) {
          res.resume();
          resolve({ status });
          return;
        }
        if (!/^(text\/html|text\/plain|application\/xhtml\+xml)/.test(contentType)) {
          res.resume();
          reject(new FetchRefused("That address is not a web page."));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            req.destroy(new FetchRefused("That page is too large to read."));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          resolve({
            status,
            page: {
              url: url.toString(),
              contentType,
              body: Buffer.concat(chunks).toString("utf8"),
            },
          });
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new FetchRefused("The site took too long to answer.")));
    req.on("error", reject);
  });
}

/** Fetches a public web page, following at most three redirects, each one checked again. */
export async function safeFetch(raw: string): Promise<FetchedPage> {
  let url = checkUrl(raw);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const result = await requestOnce(url);
    if (result.page) return result.page;
    if (result.location) {
      url = checkUrl(new URL(result.location, url).toString());
      continue;
    }
    throw new FetchRefused(`The site answered with status ${String(result.status)}.`);
  }
  throw new FetchRefused("The site redirected too many times.");
}
