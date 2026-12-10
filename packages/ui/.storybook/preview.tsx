import type { Decorator, Preview } from "@storybook/react-vite";
import { ToastProvider } from "../src/toast";
import "./storybook.css";

// The app sets data-theme on <html>; the toolbar does the same here.
const withTheme: Decorator = (Story, context) => {
  document.documentElement.dataset.theme = context.globals.theme as string;
  return (
    <ToastProvider>
      <div className="min-h-screen bg-bg p-8 text-text">
        <Story />
      </div>
    </ToastProvider>
  );
};

const preview: Preview = {
  globalTypes: {
    theme: {
      description: "Colour theme",
      toolbar: {
        title: "Theme",
        icon: "mirror",
        items: [
          { value: "dark", title: "Dark" },
          { value: "light", title: "Light" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "dark" },
  decorators: [withTheme],
  parameters: { layout: "fullscreen", controls: { expanded: true } },
};

export default preview;
