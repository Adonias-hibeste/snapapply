import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Minus, Plus } from "lucide-react";
import { motion } from "motion/react";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import { rise } from "@applyvue/ui/motion";
import { useToast } from "@applyvue/ui/toast";
import { Button } from "@applyvue/ui/Button";
import { Skeleton, StateMessage } from "@applyvue/ui/feedback";
import { api, type Settings as SettingsData } from "../lib/api";
import { useConfig, useSettings } from "../lib/queries";

const TONES = [
  { value: "neutral", label: "Neutral" },
  { value: "warm", label: "Warm" },
  { value: "formal", label: "Formal" },
  { value: "confident", label: "Confident" },
];

export function Settings() {
  const query = useSettings();
  const config = useConfig();
  const client = useQueryClient();
  const toast = useToast();
  const save = useMutation({
    mutationFn: (patch: Partial<SettingsData>) =>
      api<SettingsData>("/settings", { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: (data) => {
      client.setQueryData(["settings"], data);
      toast("Saved. The bot uses it from the next draft.");
    },
    onError: (error) => {
      toast(error.message);
    },
  });

  if (query.isPending) return <Skeleton className="h-72 w-full max-w-2xl" />;
  if (query.isError) {
    return (
      <StateMessage
        icon={CircleAlert}
        tone="danger"
        title="Couldn't load settings"
        action={<Button onClick={() => void query.refetch()}>Try again</Button>}
      >
        {query.error.message}
      </StateMessage>
    );
  }
  const s = query.data;

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <motion.div variants={rise} initial="hidden" animate="show">
        <Card title="Drafting">
          <div className="flex flex-col gap-5">
            <Row
              label="Default tone"
              hint="How a new draft sounds unless you ask for something else."
            >
              <div role="radiogroup" aria-label="Default tone" className="flex shrink-0 gap-1">
                {TONES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    role="radio"
                    aria-checked={s.defaultTone === t.value}
                    onClick={() => {
                      save.mutate({ defaultTone: t.value });
                    }}
                    className={cx(
                      "h-8 rounded-input border px-3 text-small font-medium transition-colors",
                      s.defaultTone === t.value
                        ? "border-accent bg-accent/10 text-text"
                        : "border-border text-muted hover:text-text",
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </Row>
            <Row
              label="LinkedIn note limit"
              hint="Connection notes are cut to this many characters."
            >
              <Stepper
                value={s.connectionNoteLimit}
                step={25}
                min={50}
                max={300}
                unit="chars"
                onChange={(v) => {
                  save.mutate({ connectionNoteLimit: v });
                }}
              />
            </Row>
          </div>
        </Card>
      </motion.div>
      <motion.div variants={rise} initial="hidden" animate="show" custom={1}>
        <Card title="Follow-ups">
          <Row
            label="Remind me after"
            hint="Days after you mark a message as sent, if nobody has replied."
          >
            <Stepper
              value={s.followupDays}
              min={1}
              max={60}
              unit="days"
              onChange={(v) => {
                save.mutate({ followupDays: v });
              }}
            />
          </Row>
        </Card>
      </motion.div>
      <motion.div variants={rise} initial="hidden" animate="show" custom={2}>
        <Card title="Account">
          <dl className="flex flex-col gap-2 text-small">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Bot</dt>
              <dd>{config.data?.botUsername ? `@${config.data.botUsername}` : "–"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Time zone</dt>
              <dd>{s.timezone}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Sending</dt>
              <dd>Never. Applyvue only drafts.</dd>
            </div>
          </dl>
        </Card>
      </motion.div>
    </div>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div>
        <p className="text-body font-medium">{label}</p>
        <p className="text-small text-muted">{hint}</p>
      </div>
      {children}
    </div>
  );
}

function Stepper({
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  const button =
    "grid size-8 place-items-center rounded-input text-muted hover:bg-surface-2 hover:text-text disabled:opacity-40";
  return (
    <div className="flex shrink-0 items-center gap-1 rounded-card border border-border p-0.5">
      <button
        type="button"
        aria-label={`Fewer ${unit}`}
        disabled={value <= min}
        onClick={() => {
          onChange(Math.max(min, value - step));
        }}
        className={button}
      >
        <Minus size={14} aria-hidden />
      </button>
      <span className="num w-20 text-center text-small">
        {value} {unit}
      </span>
      <button
        type="button"
        aria-label={`More ${unit}`}
        disabled={value >= max}
        onClick={() => {
          onChange(Math.min(max, value + step));
        }}
        className={button}
      >
        <Plus size={14} aria-hidden />
      </button>
    </div>
  );
}
