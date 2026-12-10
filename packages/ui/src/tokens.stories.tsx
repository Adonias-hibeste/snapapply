import type { Meta, StoryObj } from "@storybook/react-vite";

const COLOURS = [
  "bg",
  "surface",
  "surface-2",
  "border",
  "text",
  "text-muted",
  "accent",
  "accent-fg",
  "success",
  "info",
  "warning",
  "danger",
];
const TYPE = ["display", "title", "heading", "body", "small", "caption"] as const;
const TYPE_CLASS: Record<(typeof TYPE)[number], string> = {
  display: "text-display",
  title: "text-title",
  heading: "text-heading",
  body: "text-body",
  small: "text-small",
  caption: "text-caption",
};

// The values come from tokens.css; switch the theme in the toolbar to compare.
function Tokens() {
  return (
    <div className="space-y-10">
      <section>
        <h2 className="text-heading font-semibold">Colour</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {COLOURS.map((name) => (
            <div key={name} className="rounded-card border border-border bg-surface p-2">
              <div
                className="h-12 rounded-input border border-border"
                style={{ background: `var(--${name})` }}
              />
              <p className="mt-2 font-mono text-caption text-muted">--{name}</p>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2 className="text-heading font-semibold">Type</h2>
        <div className="mt-4 space-y-3">
          {TYPE.map((name) => (
            <p key={name} className={TYPE_CLASS[name]}>
              <span className="mr-3 font-mono text-caption text-muted">{name}</span>
              Sounds like you. Backed by your proof.
            </p>
          ))}
        </div>
      </section>
    </div>
  );
}

const meta = { title: "Foundations/Tokens", component: Tokens } satisfies Meta<typeof Tokens>;
export default meta;
export const All: StoryObj<typeof meta> = {};
