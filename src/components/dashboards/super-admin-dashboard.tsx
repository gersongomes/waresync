import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Building2, Users, Activity, Package, ShieldCheck, Download, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { StatCard } from "./stat-card";
import { PageHeader } from "./page-header";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function SuperAdminDashboard() {
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Sessão expirada. Inicie sessão novamente.");
      const res = await fetch("/api/download-source", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!res.ok) throw new Error(res.status === 403 ? "Apenas super-admins podem descarregar o código." : `Erro ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `waresync-source-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Código-fonte descarregado.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDownloading(false);
    }
  };

  const { data: stats } = useQuery({
    queryKey: ["super-admin-stats"],
    queryFn: async () => {
      const [companies, profiles, materials, movements] = await Promise.all([
        supabase.from("companies").select("id", { count: "exact", head: true }),
        supabase.from("profiles").select("id", { count: "exact", head: true }),
        supabase.from("materials").select("id", { count: "exact", head: true }),
        supabase.from("warehouse_movements").select("id", { count: "exact", head: true }),
      ]);
      return {
        companies: companies.count ?? 0,
        users: profiles.count ?? 0,
        materials: materials.count ?? 0,
        movements: movements.count ?? 0,
      };
    },
  });

  const { data: recent } = useQuery({
    queryKey: ["recent-companies"],
    queryFn: async () => {
      const { data } = await supabase
        .from("companies")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(8);
      return data ?? [];
    },
  });

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <PageHeader
        title="Plataforma"
        subtitle="Visão global de todas as empresas e atividade do sistema."
        actions={
          <Button onClick={handleDownload} disabled={downloading}>
            {downloading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
            {downloading ? "A preparar…" : "Descarregar código"}
          </Button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard label="Empresas" value={stats?.companies ?? "—"} icon={Building2} tone="info" />
        <StatCard label="Utilizadores" value={stats?.users ?? "—"} icon={Users} tone="success" />
        <StatCard label="Materiais" value={stats?.materials ?? "—"} icon={Package} />
        <StatCard label="Movimentos" value={stats?.movements ?? "—"} icon={Activity} tone="warning" />
      </div>

      <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
        <div className="px-6 py-4 border-b border-border flex items-center justify-between">
          <h2 className="font-semibold flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" /> Empresas recentes
          </h2>
        </div>
        <div className="divide-y divide-border">
          {(recent ?? []).length === 0 && (
            <div className="px-6 py-10 text-center text-sm text-muted-foreground">
              Sem empresas. Crie a primeira em Plataforma → Empresas.
            </div>
          )}
          {(recent ?? []).map((c) => (
            <div key={c.id} className="px-6 py-3 flex items-center justify-between hover:bg-accent/50 transition-base">
              <div>
                <div className="font-medium text-sm">{c.name}</div>
                <div className="text-xs text-muted-foreground">{c.slug}</div>
              </div>
              <div className="text-xs text-muted-foreground">{new Date(c.created_at).toLocaleDateString("pt-PT")}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
