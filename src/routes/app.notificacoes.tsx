import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, Check, Loader2, CheckCircle2 } from "lucide-react";
import { PageHeader } from "@/components/dashboards/page-header";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/notificacoes")({
  component: NotificationsPage,
});

interface Notif {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  ack_status: "pendente" | "recebido" | "nao_recebido";
  ack_at: string | null;
  created_at: string;
  sender_id: string | null;
}

function NotificationsPage() {
  const { profile } = useAuth();
  const qc = useQueryClient();

  const { data: notifs, isLoading } = useQuery({
    enabled: !!profile?.id,
    queryKey: ["notifications", profile?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, title, body, link, ack_status, ack_at, created_at, sender_id")
        .eq("recipient_id", profile!.id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as Notif[];
    },
  });

  // Realtime
  useEffect(() => {
    if (!profile?.id) return;
    const ch = supabase
      .channel(`notif-${profile.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${profile.id}` },
        () => qc.invalidateQueries({ queryKey: ["notifications", profile.id] }),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [profile?.id, qc]);

  const ack = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("ack_notification", { p_notification_id: id, p_comment: null });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Confirmado como recebido");
      qc.invalidateQueries({ queryKey: ["notifications", profile?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const pending = notifs?.filter((n) => n.ack_status === "pendente").length ?? 0;

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto">
      <PageHeader
        title="Notificações"
        subtitle={pending > 0 ? `${pending} por confirmar` : "Tudo em dia."}
      />

      {isLoading ? (
        <div className="p-12 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : !notifs?.length ? (
        <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
          <Bell className="h-8 w-8 mx-auto mb-3 opacity-40" />
          Sem notificações.
        </div>
      ) : (
        <ul className="space-y-3">
          {notifs.map((n) => {
            const isPending = n.ack_status === "pendente";
            return (
              <li
                key={n.id}
                className={cn(
                  "rounded-2xl border bg-card p-4 shadow-card transition-base",
                  isPending ? "border-primary/40 ring-1 ring-primary/10" : "border-border opacity-90",
                )}
              >
                <div className="flex items-start gap-3">
                  <div className={cn(
                    "h-10 w-10 rounded-xl flex items-center justify-center shrink-0",
                    isPending ? "bg-primary/15 text-primary" : "bg-success/15 text-success",
                  )}>
                    {isPending ? <Bell className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold truncate">{n.title}</p>
                      <span className="text-[11px] text-muted-foreground shrink-0">
                        {new Date(n.created_at).toLocaleString("pt-PT")}
                      </span>
                    </div>
                    {n.body && <p className="mt-1 text-sm text-muted-foreground">{n.body}</p>}
                    <div className="mt-3 flex items-center gap-2">
                      {isPending ? (
                        <Button size="sm" onClick={() => ack.mutate(n.id)} disabled={ack.isPending}>
                          <Check className="h-4 w-4 mr-1" /> Recebido
                        </Button>
                      ) : (
                        <span className="text-xs text-success font-medium inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirmado{n.ack_at ? ` em ${new Date(n.ack_at).toLocaleString("pt-PT")}` : ""}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
