import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button";
import { useToast } from "./toast";

function ToastDemo() {
  const toast = useToast();
  return (
    <Button
      onClick={() => {
        toast("Saved to your library");
      }}
    >
      Show a toast
    </Button>
  );
}

const meta = { title: "Components/Toast", component: ToastDemo } satisfies Meta<typeof ToastDemo>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
