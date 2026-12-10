import { CopyButton } from "@applyvue/ui/CopyButton";
import { haptic } from "../lib/telegram";

export function AppCopyButton(props: { text: string; label?: string }) {
  return <CopyButton {...props} onCopied={haptic} />;
}
