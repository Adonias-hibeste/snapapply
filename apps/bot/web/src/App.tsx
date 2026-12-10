import type { ReactNode } from "react";
import { Route, Router, Switch } from "wouter";
import { Shell } from "./components/Shell";
import { Skeleton } from "@applyvue/ui/feedback";
import { AuthProvider, useAuth } from "./lib/auth";
import { Detail } from "./pages/Detail";
import { Evals } from "./pages/Evals";
import { FollowUps } from "./pages/FollowUps";
import { Settings } from "./pages/Settings";
import { SignIn } from "./pages/SignIn";
import { Stats } from "./pages/Stats";
import { Tracker } from "./pages/Tracker";

const page = (title: string | null, content: ReactNode) => <Shell title={title}>{content}</Shell>;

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
      <Route path="/applications/:id">
        {(params: { id: string }) => page(null, <Detail key={params.id} id={params.id} />)}
      </Route>
      <Route path="/follow-ups">{page("Follow-ups", <FollowUps />)}</Route>
      <Route path="/stats">{page("Stats", <Stats />)}</Route>
      <Route path="/evals">{page("Evals", <Evals />)}</Route>
      <Route path="/settings">{page("Settings", <Settings />)}</Route>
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
