import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ToastProvider } from "@applyvue/ui/toast";
import { ApiError } from "./lib/api";
import { startTelegram } from "./lib/telegram";
import { applyThemeChoice, savedTheme } from "./lib/theme";
import "./styles.css";

startTelegram();
applyThemeChoice(savedTheme());

const queries = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // A missing session will not fix itself, so only network and server errors are retried.
      retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
    },
  },
});

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queries}>
        <ToastProvider>
          <App />
        </ToastProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
