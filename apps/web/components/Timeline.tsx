import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import type { AppDetail } from "@/lib/data/applications";
import { longDate, relativeDay } from "@/lib/format";

/** Everything that happened to an application, oldest first; planned reminders are greyed. */
export function Timeline({ items }: { items: AppDetail["timeline"] }) {
  const now = new Date().toISOString();
  return (
    <Card title="Timeline">
      <ol className="relative flex flex-col gap-3 pl-5 before:absolute before:top-1.5 before:bottom-1.5 before:left-[5px] before:w-px before:bg-border">
        {items.map((item) => {
          const future = item.at > now;
          return (
            <li key={`${item.kind}-${item.at}-${item.label}`} className="relative text-small">
              <span
                className={cx(
                  "absolute top-1.5 -left-5 size-[11px] rounded-full border-2 border-surface",
                  future
                    ? "bg-border"
                    : item.kind === "draft" || item.kind === "created"
                      ? "bg-muted"
                      : "bg-accent",
                )}
                aria-hidden
              />
              <p className={future ? "text-muted" : ""}>{item.label}</p>
              <time className="text-caption text-muted" dateTime={item.at}>
                {future ? relativeDay(item.at) : longDate(item.at)}
              </time>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
