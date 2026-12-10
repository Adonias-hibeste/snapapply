import type { Meta, StoryObj } from "@storybook/react-vite";
import { FitRing } from "./FitRing";

const meta = {
  title: "Components/FitRing",
  component: FitRing,
  args: { score: 72 },
  argTypes: { score: { control: { type: "range", min: 0, max: 100 } } },
} satisfies Meta<typeof FitRing>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Small: Story = { args: { score: 48, size: 32 } };
export const Range: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      {[12, 48, 72, 100].map((score) => (
        <FitRing key={score} score={score} />
      ))}
    </div>
  ),
};
