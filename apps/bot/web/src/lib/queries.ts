import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@applyvue/ui/toast";
import { STATUS_LABELS } from "../components/status";
import { haptic } from "./telegram";
import { api, type Application, type ApplicationDetail, type Settings, type Status } from "./api";

type List = { applications: Application[] };

export const useApplications = () =>
  useQuery({ queryKey: ["applications"], queryFn: () => api<List>("/applications") });

export const useApplication = (id: string) =>
  useQuery({
    queryKey: ["application", id],
    queryFn: () => api<ApplicationDetail>(`/applications/${id}`),
  });

export const useConfig = () =>
  useQuery({
    queryKey: ["config"],
    queryFn: () => api<{ botUsername: string; demo: boolean }>("/config"),
    staleTime: Infinity,
  });

export const useSettings = () =>
  useQuery({ queryKey: ["settings"], queryFn: () => api<Settings>("/settings") });

// Moves the card at once, then asks the server. On failure the card goes back.
export function useSetStatus() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: Status }) =>
      api<{ message: string; application: Application | null }>(`/applications/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onMutate: async ({ id, status }) => {
      await client.cancelQueries({ queryKey: ["applications"] });
      const before = client.getQueryData<List>(["applications"]);
      client.setQueryData<List>(["applications"], (list) =>
        list
          ? { applications: list.applications.map((a) => (a.id === id ? { ...a, status } : a)) }
          : list,
      );
      haptic();
      return { before };
    },
    onError: (error, _vars, context) => {
      if (context?.before) client.setQueryData(["applications"], context.before);
      toast(error.message);
    },
    onSuccess: (_data, { id, status }) => {
      toast(`Moved to ${STATUS_LABELS[status]}`);
      void client.invalidateQueries({ queryKey: ["application", id] });
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["applications"] });
      void client.invalidateQueries({ queryKey: ["follow-ups"] });
      void client.invalidateQueries({ queryKey: ["stats"] });
    },
  });
}

export function useFollowUpActions() {
  const client = useQueryClient();
  const toast = useToast();
  const refresh = (id: string) => {
    void client.invalidateQueries({ queryKey: ["follow-ups"] });
    void client.invalidateQueries({ queryKey: ["applications"] });
    void client.invalidateQueries({ queryKey: ["application", id] });
  };
  const draft = useMutation({
    mutationFn: (id: string) => api(`/applications/${id}/follow-up`, { method: "POST" }),
    onSuccess: (_d, id) => {
      toast("Drafting the follow-up. It arrives in Telegram.");
      // In demo mode the draft is ready almost at once, so check again shortly.
      setTimeout(() => {
        refresh(id);
      }, 600);
    },
    onError: (error) => {
      toast(error.message);
    },
  });
  const snooze = useMutation({
    mutationFn: (id: string) => api(`/applications/${id}/snooze`, { method: "POST" }),
    onSuccess: (_d, id) => {
      toast("Snoozed for 3 days");
      refresh(id);
    },
    onError: (error) => {
      toast(error.message);
    },
  });
  return { draft, snooze };
}
