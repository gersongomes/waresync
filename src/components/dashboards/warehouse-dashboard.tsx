import { useQuery } from "@tanstack/react-query";
import { PackagePlus, PackageMinus, RotateCcw, AlertTriangle, ClipboardList, Bell } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { StatCard } from "./stat-card";
import { PageHeader } from "./page-header";
import { useAuth } from "@/lib/auth";

export function WarehouseDashboard() {
  const { company, profile } = useAuth();
  const companyId = company?.id;

  const { data } = useQuery({
    enabled: !!companyId,
    queryKey: ["warehouse-stats", companyId],
    queryFn: async () => {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const [entradas, saidas, devolucoes, pendentes, faltas, notif] = await Promise.all([
        supabase.from("warehouse_movements").select("id", { count: "exact", head: true })
          .eq("company_id", companyId!).eq("movement_type", "entrada").gte("created_at", today.toISOString()),
        supabase.from("warehouse_movements").select("id", { count: "exact", head: true })
          .eq("company_id", companyId!).eq("movement_type", "saida").gte("created_at", today.toISOString()),
        supabase.from("warehouse_movements").select("id", { count: "exact", head: true })
          .eq("company_id", companyId!).eq("movement_type", "devolucao"),
        supabase.from("requests").select("id", { count: "exact", head: true }).eq("company_id", companyId!).eq("status", "pendente"),
        supabase.from("requests").select("id", { count: "exact", head: true }).eq("company_id", companyId!).eq("status", "em_falta"),
        supabase.from("notifications").select("id", { count: "exact", head: true })
          .eq("recipient_id", profile!.id).eq("ack_status", "pendente"),
      ]);
      return {
        entradasHoje: entradas.count ?? 0,
        saidasHoje: saidas.count ?? 0,
        devolucoes: devolucoes.count ?? 0,
        pendentes: pendentes.count ?? 0,
        faltas: faltas.count ?? 0,
        notif: notif.count ?? 0,
      };
    },
  });

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <PageHeader title="Armazém" subtitle="Operações em tempo real do seu armazém." />

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        <StatCard label="Entradas hoje" value={data?.entradasHoje ?? "—"} icon={PackagePlus} tone="success" />
        <StatCard label="Saídas hoje" value={data?.saidasHoje ?? "—"} icon={PackageMinus} tone="info" />
        <StatCard label="Devoluções" value={data?.devolucoes ?? "—"} icon={RotateCcw} />
        <StatCard label="Pedidos pendentes" value={data?.pendentes ?? "—"} icon={ClipboardList} tone="warning" />
        <StatCard label="Em falta" value={data?.faltas ?? "—"} icon={AlertTriangle} tone="destructive" />
        <StatCard label="Notificações" value={data?.notif ?? "—"} icon={Bell} />
      </div>

      <div className="rounded-2xl border border-border bg-gradient-surface p-8 text-center shadow-card">
        <h3 className="font-semibold text-lg">Operações do armazém</h3>
        <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
          Registo de entradas, saídas e devoluções será activado na próxima fase.
        </p>
      </div>
    </div>
  );
}
