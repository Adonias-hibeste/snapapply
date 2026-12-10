import { SearchX } from "lucide-react";
import Link from "next/link";
import { StateMessage } from "@applyvue/ui/feedback";

export default function NotFound() {
  return (
    <StateMessage
      icon={SearchX}
      title="This application isn't here"
      action={
        <Link
          href="/app"
          className="inline-flex h-9 items-center rounded-card border border-border px-3 text-small font-medium hover:bg-surface-2"
        >
          Back to the tracker
        </Link>
      }
    >
      It may have been deleted, or the link is wrong.
    </StateMessage>
  );
}
