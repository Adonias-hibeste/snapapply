import { Resvg } from "@resvg/resvg-js";
import { escapeHtml } from "../src/bot/render.js";

const WIDTH = 720;
const FONT_SIZE = 22;
const LINE_HEIGHT = 32;
const CHARS_PER_LINE = 58;

function wrap(text: string): string[] {
  return text.split("\n").flatMap((paragraph) => {
    const lines = [""];
    for (const word of paragraph.split(" ")) {
      const current = lines[lines.length - 1] ?? "";
      if (current && current.length + word.length + 1 > CHARS_PER_LINE) lines.push(word);
      else lines[lines.length - 1] = current ? `${current} ${word}` : word;
    }
    return lines;
  });
}

export function renderScreenshot(text: string): Buffer {
  const lines = wrap(text);
  const height = lines.length * LINE_HEIGHT + 80;
  const rows = lines
    .map((line, i) => {
      // The renderer doesn't fall back per glyph, so Ethiopic lines need an Ethiopic font.
      const font = /[\u1200-\u139F]/.test(line) ? ` font-family="Kefa III"` : "";
      return `<text x="32" y="${60 + i * LINE_HEIGHT}"${font}>${escapeHtml(line)}</text>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}">
    <rect width="100%" height="100%" fill="#ffffff"/>
    <g font-family="Helvetica, Arial" font-size="${FONT_SIZE}" fill="#333333">${rows}</g>
  </svg>`;
  const resvg = new Resvg(svg, { font: { loadSystemFonts: true, defaultFontFamily: "Helvetica" } });
  return resvg.render().asPng();
}
