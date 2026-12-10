import type { Meta, StoryObj } from "@storybook/react-vite";
import { Logo, LogoMark } from "./Logo";

const meta = { title: "Brand/Logo", component: Logo } satisfies Meta<typeof Logo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Wordmark: Story = { args: { size: 28 } };
export const Mark: Story = {
  render: () => (
    <div className="flex items-end gap-4">
      {[16, 24, 44, 64].map((size) => (
        <LogoMark key={size} size={size} />
      ))}
    </div>
  ),
};
