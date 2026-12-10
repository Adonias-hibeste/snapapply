import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopyButton } from "./CopyButton";

// Clicking copies to the clipboard and shows a toast (the preview wraps stories in ToastProvider).
const meta = {
  title: "Components/CopyButton",
  component: CopyButton,
  args: { text: "Hi Dana, I build Flutter apps for small teams." },
} satisfies Meta<typeof CopyButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const CustomLabel: Story = { args: { label: "Copy message" } };
