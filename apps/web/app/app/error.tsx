"use client";

import { CircleAlert } from "lucide-react";
import { Button } from "@applyvue/ui/Button";
import { StateMessage } from "@applyvue/ui/feedback";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <StateMessage
      icon={CircleAlert}
      tone="danger"
      title="Something went wrong loading this page"
      action={<Button onClick={reset}>Try again</Button>}
    >
      Check your connection and try again. If it keeps happening, sign out and back in.
    </StateMessage>
  );
}
