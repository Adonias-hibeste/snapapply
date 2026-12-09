import { BellRing, CalendarClock, ChartColumn, Gauge, Settings, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { Route, Router, Switch } from "wouter";
import { Shell } from "./components/Shell";
import { Skeleton } from "./components/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import { Planned } from "./pages/Planned";
import { SignIn } from "./pages/SignIn";
import { Tracker } from "./pages/Tracker";

const page = (title: string, content: ReactNode) => <Shell title={title}>{content}</Shell>;

function Screens() {
  const { state } = useAuth();
  if (state.kind === "checking") {
    return (
      <div className="grid min-h-dvh place-items-center" aria-label="Loading">
        <Skeleton className="h-8 w-40" />
      </div>
    );
  }
  if (state.kind === "signedOut") return <SignIn />;

  return (
    <Switch>
      <Route path="/">{page("Applications", <Tracker />)}</Route>
      <Route path="/follow-ups">
        {page(
          "Follow-ups",
          <Planned
            icon={BellRing}
            title="Follow-ups"
            what="Overdue, due today and upcoming follow-ups, each with a ready message to copy or snooze."
          />,
        )}
      </Route>
      <Route path="/interviews">
        {page(
          "Interviews",
          <Planned
            icon={CalendarClock}
            title="Interviews"
            what="Upcoming interviews with calendar sync and a short prep note from the job post."
          />,
        )}
      </Route>
      <Route path="/stats">
        {page(
          "Stats",
          <Planned
            icon={ChartColumn}
            title="Stats"
            what="Applications per week and reply and interview rates by platform."
          />,
        )}
      </Route>
      <Route path="/evals">
        {page(
          "Evals",
          <Planned
            icon={Gauge}
            title="Evals"
            what="Extraction accuracy, style compliance and truth-check results from every evaluation run."
          />,
        )}
      </Route>
      <Route path="/profile">
        {page(
          "Profile and style",
          <Planned
            icon={UserRound}
            title="Profile and style"
            what="Edit your facts, proofs, style rules and banned phrases with a live preview."
          />,
        )}
      </Route>
      <Route path="/settings">
        {page(
          "Settings",
          <Planned
            icon={Settings}
            title="Settings"
            what="Reminders, tone, CV files, AI budget and connected accounts."
          />,
        )}
      </Route>
      <Route>{page("Not found", <p className="text-muted">This page doesn't exist.</p>)}</Route>
    </Switch>
  );
}

export function App() {
  return (
    <AuthProvider>
      <Router base="/app">
        <Screens />
      </Router>
    </AuthProvider>
  );
}
