// Turns a portfolio page into plain text the model can read, keeping link addresses, and finds
// the site's own project pages to read as well.

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      return String.fromCodePoint(parseInt(code.slice(2), 16) || 32);
    }
    if (code.startsWith("#")) return String.fromCodePoint(Number(code.slice(1)) || 32);
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

function absolute(href: string, base: string): string | null {
  try {
    const url = new URL(decode(href.trim()), base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export interface PageText {
  title: string;
  text: string;
  links: string[];
}

export function htmlToText(html: string, baseUrl: string): PageText {
  const title = decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").trim();
  const links: string[] = [];
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<head\b[\s\S]*?<\/head>/i, " ")
    // Links keep their address: "App Store (https://apps.apple.com/...)".
    .replace(
      /<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      (_, href: string, inner: string) => {
        const url = absolute(href, baseUrl);
        if (url) links.push(url);
        const label = inner.replace(/<[^>]+>/g, " ").trim();
        return url && !url.startsWith(`${baseUrl}#`) ? ` ${label} (${url}) ` : ` ${label} `;
      },
    )
    .replace(/<img\b[^>]*?alt\s*=\s*["']([^"']+)["'][^>]*>/gi, " $1 ")
    .replace(
      /<\/?(p|div|section|article|header|footer|li|ul|ol|h[1-6]|br|tr|table|main|nav)\b[^>]*>/gi,
      "\n",
    )
    .replace(/<[^>]+>/g, " ");
  return {
    title,
    links: [...new Set(links)],
    text: decode(text)
      .replace(/[ \t\f\v]+/g, " ")
      .replace(/ *\n[ \n]*/g, "\n")
      .trim(),
  };
}

const PROJECT_PATH = /\/(projects?|work|portfolio|case-stud(y|ies)|apps?|showcase)(\/|$)/i;

/** The site's own pages that look like project or case-study pages, up to `max`. */
export function projectPages(links: string[], startUrl: string, max = 4): string[] {
  const start = new URL(startUrl);
  return links
    .filter((link) => {
      const url = new URL(link);
      return (
        url.hostname === start.hostname &&
        PROJECT_PATH.test(url.pathname) &&
        url.pathname !== start.pathname &&
        !/\.(pdf|png|jpe?g|gif|webp|svg|zip)$/i.test(url.pathname)
      );
    })
    .map((link) => {
      const url = new URL(link);
      url.hash = "";
      return url.toString();
    })
    .filter((link, i, all) => all.indexOf(link) === i)
    .slice(0, max);
}
