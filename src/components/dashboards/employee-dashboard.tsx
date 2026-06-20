import { useQuery } from "@tanstack/react-query";
import { ClipboardList, CheckCircle2, AlertTriangle, Bell } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { StatCard } from "./stat-card";
import { PageHeader } from "./page-header";
import { useAuth } from "@/lib/auth";

export function EmployeeDashboard() {
  const { profile, company } = useAuth();
  const uid = profile?.id;

  const { data } = useQuery({
    enabled: !!uid,
    queryKey: ["employee-stats", uid],
    queryFn: async () => {
      const [pend, entregues, faltas, notif] = await Promise.all([
        supabase.from("requests").select("id", { count: "exact", head: true }).eq("requester_id", uid!).eq("status", "pendente"),
        supabase.from("requests").select("id", { count: "exact", head: true }).eq("requester_id", uid!).eq("status", "entregue"),
        supabase.from("requests").select("id", { count: "exact", head: true }).eq("requester_id", uid!).eq("status", "em_falta"),
        supabase.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", uid!).eq("ack_status", "pendente"),
      ]);
      return {
        pend: pend.count ?? 0,
        entregues: entregues.count ?? 0,
        faltas: faltas.count ?? 0,
        notif: notif.count ?? 0,
      };
    },
  });

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <PageHeader title={`Olá, ${profile?.full_name?.split(" ")[0] ?? ""}`} subtitle={company?.name ?? "Bem-vindo ao Waresync."} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard label="Pedidos pendentes" value={data?.pend ?? "—"} icon={ClipboardList} tone="warning" />
        <StatCard label="Entregues" value={data?.entregues ?? "—"} icon={CheckCircle2} tone="success" />
        <StatCard label="Em falta" value={data?.faltas ?? "—"} icon={AlertTriangle} tone="destructive" />
        <StatCard label="Notificações" value={data?.notif ?? "—"} icon={Bell} tone="info" />
      </div>

      <div className="rounded-2xl border border-border bg-gradient-surface p-8 text-center shadow-card">
        <h3 className="font-semibold text-lg">Faça pedidos ao armazém</h3>
        <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
          Em breve poderá criar e acompanhar os seus pedidos diretamente daqui.
        </p>
      </div>
    </div>
  );
}
