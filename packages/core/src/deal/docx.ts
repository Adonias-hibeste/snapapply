/**
 * A deal document as Word (.docx), for clients who want to mark up a contract in their own tools
 * (M5 step 11). It walks the same document JSON as the HTML renderer, with the same values and
 * the same table rows (`tableData`), so the figures can't differ. Missing values show as
 * "[ADD: …]", highlighted. It is a working copy: the signed record is the PDF.
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IRunOptions,
} from "docx";
import {
  VARIABLE_LABELS,
  resolve,
  type Context,
  type DealDoc,
  type DealInline,
  type FlowBlock,
} from "./document.js";
import { tableData, THEME_STYLES, type TableCell as Cell, type Theme } from "./render.js";

const SERIF = new Set<Theme>(["ledger", "warm"]);
const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3] as const;
const hex = (css: string) => css.replace("#", "").toUpperCase();
// TextRun also takes a plain string; typing the options first keeps lint from reading `bold`
// as the old String.prototype.bold.
const run = (o: IRunOptions) => new TextRun(o);

function runs(nodes: DealInline[] | undefined, ctx: Context, bold = false): TextRun[] {
  return (nodes ?? []).map((n) => {
    if (n.type === "hardBreak") return run({ text: "", break: 1 });
    if (n.type === "variable") {
      const value = resolve(n.attrs.key, ctx);
      return value === null
        ? run({
            text: `[ADD: ${VARIABLE_LABELS[n.attrs.key]}]`,
            bold: true,
            highlight: "yellow",
          })
        : run({ text: value, bold });
    }
    const marks = new Set((n.marks ?? []).map((m) => m.type));
    const opts: IRunOptions = { text: n.text, bold: bold || marks.has("bold") };
    return run(marks.has("italic") ? { ...opts, italics: true } : opts);
  });
}

const thin = { style: BorderStyle.SINGLE, size: 4, color: "D9D9D9" };

function cell(c: Cell, opts: { head?: boolean; bold?: boolean; muted?: boolean; band?: string }) {
  const text: TextRun[] = [
    run({
      text: c.text,
      bold: opts.head === true || opts.bold === true,
      ...(opts.muted && { color: "888888", strike: true }),
    }),
  ];
  if (c.tag) text.push(run({ text: `  ${c.tag}`, size: 16, color: "666666" }));
  return new TableCell({
    children: [
      new Paragraph({
        children: text,
        alignment: c.num ? AlignmentType.RIGHT : AlignmentType.LEFT,
      }),
    ],
    ...(c.span && { columnSpan: c.span }),
    ...(opts.head &&
      opts.band && { shading: { type: ShadingType.CLEAR, color: "auto", fill: opts.band } }),
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    borders: { top: thin, bottom: thin, left: thin, right: thin },
  });
}

function table(key: Parameters<typeof tableData>[0], ctx: Context, band: string): Table {
  const t = tableData(key, ctx);
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: t.head.map((c) => cell(c, { head: true, band })),
      }),
      ...t.body.map(
        (r) => new TableRow({ children: r.cells.map((c) => cell(c, { muted: r.kind === "off" })) }),
      ),
      ...t.foot.map(
        (r) =>
          new TableRow({ children: r.cells.map((c) => cell(c, { bold: r.kind === "total" })) }),
      ),
    ],
  });
}

/** Ordered lists each restart at their own number, so each gets its own numbering instance. */
function blocks(
  b: FlowBlock,
  ctx: Context,
  band: string,
  list: () => number,
): (Paragraph | Table)[] {
  switch (b.type) {
    case "paragraph":
      return [new Paragraph({ children: runs(b.content, ctx), spacing: { after: 120 } })];
    case "heading":
      return [
        new Paragraph({
          heading: HEADINGS[b.attrs.level - 1] ?? HeadingLevel.HEADING_3,
          children: runs(b.content, ctx),
          spacing: { before: 240, after: 120 },
        }),
      ];
    case "dataBlock":
      return [table(b.attrs.key, ctx, band), new Paragraph({ children: [] })];
    default: {
      const ordered = b.type === "orderedList";
      const instance = ordered ? list() : 0;
      return b.content.map(
        (item) =>
          new Paragraph({
            children: item.content.flatMap((p, i) => [
              ...(i ? [run({ text: "", break: 1 })] : []),
              ...runs(p.content, ctx),
            ]),
            ...(ordered
              ? { numbering: { reference: "ordered", level: 0, instance } }
              : { bullet: { level: 0 } }),
            spacing: { after: 60 },
          }),
      );
    }
  }
}

/** The document as a .docx file. */
export async function documentDocx(
  doc: DealDoc,
  ctx: Context,
  theme: Theme,
  title: string,
): Promise<Uint8Array> {
  const style = THEME_STYLES[theme];
  // Dark themes print as light: Word documents are edited on white.
  const band = theme === "slate" ? "F2F2F2" : hex(style.band);
  let lists = 0;
  const next = () => ++lists;
  const children = doc.content.flatMap((b) =>
    b.type === "clause"
      ? b.content.flatMap((c) => blocks(c, ctx, band, next))
      : blocks(b, ctx, band, next),
  );
  const font = SERIF.has(theme) ? "Georgia" : "Arial";
  const file = new Document({
    title,
    creator: "Applyvue",
    styles: { default: { document: { run: { font, size: 21 } } } },
    numbering: {
      config: [
        {
          reference: "ordered",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.START,
              style: { paragraph: { indent: { left: 540, hanging: 360 } } },
            },
          ],
        },
      ],
    },
    sections: [{ children }],
  });
  return new Uint8Array(await Packer.toBuffer(file));
}
