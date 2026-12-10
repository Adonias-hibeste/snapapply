import type { Meta, StoryObj } from "@storybook/react-vite";
import { CircleAlert, Inbox } from "lucide-react";
import { Button } from "./Button";
import { Skeleton, StateMessage } from "./feedback";

const meta = {
  title: "Components/StateMessage",
  component: StateMessage,
  args: { icon: Inbox, title: "No applications yet" },
} satisfies Meta<typeof StateMessage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  args: {
    children: "Connect Telegram in Settings, then send the bot a job post or a screenshot.",
  },
};
export const ErrorState: Story = {
  args: {
    icon: CircleAlert,
    tone: "danger",
    title: "Couldn't load the tracker",
    children: "Check your connection and try again.",
    action: <Button>Try again</Button>,
  },
};
export const Loading: Story = {
  render: () => (
    <div className="max-w-md space-y-3">
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
    </div>
  ),
};
