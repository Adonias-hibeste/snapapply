import { useQuery } from "@tanstack/react-query";
import { CircleAlert, Inbox } from "lucide-react";
import { Button, Skeleton, StateMessage, StatusBadge } from "../components/ui";
import { api, type Application } from "../lib/api";

const CHANNELS: Record<string, string> = {
  linkedin_note: "LinkedIn note",
  linkedin_message: "LinkedIn",
  email: "Email",
  upwork: "Upwork",
  chat: "Chat",
  form: "Form",
};

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function title(app: Application): string {
  if (app.kind === "message") return app.contact ? `Message for ${app.contact}` : "Message";
  return app.role ?? app.company ?? "Untitled application";
}

export function Tracker() {
  const query = useQuery({
    queryKey: ["applications"],
    queryFn: () => api<{ applications: Application[] }>("/applications"),
  });

  if (query.isPending) {
    return (
      <ul className="flex flex-col gap-2" aria-label="Loading applications">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="rounded-card border border-border bg-surface p-4">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="mt-2 h-3 w-1/4" />
          </li>
        ))}
      </ul>
    );
  }

  if (query.isError) {
    return (
      <StateMessage
        icon={CircleAlert}
        tone="danger"
        title="Couldn't load applications"
        action={<Button onClick={() => void query.refetch()}>Try again</Button>}
      >
        {query.error.message}
      </StateMessage>
    );
  }

  const { applications } = query.data;
  if (applications.length === 0) {
    return (
      <StateMessage icon={Inbox} title="No applications yet">
        Send a job post or a request to the SnapApply bot. Every draft shows up here.
      </StateMessage>
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {applications.map((app) => (
        <li
          key={app.id}
          className="flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{title(app)}</p>
            <p className="truncate text-small text-muted">
              {[app.kind === "application" ? app.company : null, CHANNELS[app.channel]]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <time className="num hidden text-small text-muted sm:block" dateTime={app.createdAt}>
            {date.format(new Date(app.createdAt))}
          </time>
          <StatusBadge status={app.status} />
        </li>
      ))}
    </ul>
  );
}
