import type { LucideIcon } from "lucide-react";
import { StateMessage } from "../components/ui";

// Screens that are designed in docs/UI_PLAN.md but not built yet say so plainly.
export function Planned({ icon, title, what }: { icon: LucideIcon; title: string; what: string }) {
  return (
    <StateMessage icon={icon} title={`${title} is on the way`}>
      {what}
    </StateMessage>
  );
}
