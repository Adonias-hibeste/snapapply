import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus, Send } from "lucide-react";
import { Button } from "./Button";

const meta = {
  title: "Components/Button",
  component: Button,
  args: { children: "Save" },
  argTypes: { variant: { control: "inline-radio", options: ["primary", "secondary", "ghost"] } },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = { args: { variant: "primary", children: "Send draft", icon: Send } };
export const Secondary: Story = { args: { variant: "secondary" } };
export const Ghost: Story = { args: { variant: "ghost", children: "Cancel" } };
export const WithIcon: Story = { args: { icon: Plus, children: "Add project" } };
export const Disabled: Story = {
  args: { variant: "primary", disabled: true, children: "Saving…" },
};

export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="primary" icon={Send}>
        Primary
      </Button>
      <Button>Secondary</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="primary" disabled>
        Disabled
      </Button>
    </div>
  ),
};
