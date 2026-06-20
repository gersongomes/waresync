import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Users, Package, ClipboardList, AlertTriangle, TrendingUp,
  PackagePlus, PackageMinus, RotateCcw, Bell, Activity, ArrowUpRight,
} from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
  BarChart, Bar,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { StatCard } from "./stat-card";
import { PageHeader } from "./page-header";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";

interface MovementRow { id: string; movement_type: string; created_at: string; material_name: string; quantity: number; }
interface RequestRow { id: string; status: string; material_name: string; created_at: string; }
interface NotificationRow { id: string; title: string; body: string | null; created_at: string; ack_status: string; }

function dayKey(d: Date) {
  return d.toLocaleDateString("pt-PT", { weekday: "short" }).replace(".", "");
}
function shortDay(d: Date) {
  return d.toLocaleDateString("pt-PT", { day: "2-digit", month: "short" });
}
function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return `há ${d} d`;
}

export function AdminDashboard() {
  const { company, profile } = useAuth();
  const companyId = company?.id;
  const qc = useQueryClient();

  // -------- stats
  const { data: stats } = useQuery({
    enabled: !!companyId,
    queryKey: ["admin-stats", companyId],
    queryFn: async () => {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const monthAgo = new Date(); monthAgo.setDate(monthAgo.getDate() - 30);
      const [users, materials, pending, missing, entradasHoje, saidasHoje, devolucoes, entreguesMes] = await Promise.all([
        supabase.from("profiles").select("id", { count: "exact", head: true }).eq("company_id", companyId!),
        supabase.from("materials").select("id", { count: "exact", head: true }).eq("company_id", companyId!),
        supabase.from("requests").select("id", { count: "exact", head: true }).eq("company_id", companyId!).eq("status", "pendente"),
        supabase.from("requests").select("id", { count: "exact", head: true }).eq("company_id", companyId!).eq("status", "em_falta"),
        supabase.from("warehouse_movements").select("id", { count: "exact", head: true })
          .eq("company_id", companyId!).eq("movement_type", "entrada").gte("created_at", today.toISOString()),
        supabase.from("warehouse_movements").select("id", { count: "exact", head: true })
          .eq("company_id", companyId!).eq("movement_type", "saida").gte("created_at", today.toISOString()),
        supabase.from("warehouse_movements").select("id", { count: "exact", head: true })
          .eq("company_id", companyId!).eq("movement_type", "devolucao").gte("created_at", monthAgo.toISOString()),
        supabase.from("requests").select("id", { count: "exact", head: true })
          .eq("company_id", companyId!).eq("status", "entregue").gte("created_at", monthAgo.toISOString()),
      ]);
      return {
        users: users.count ?? 0,
        materials: materials.count ?? 0,
        pending: pending.count ?? 0,
        missing: missing.count ?? 0,
        entradasHoje: entradasHoje.count ?? 0,
        saidasHoje: saidasHoje.count ?? 0,
        devolucoes: devolucoes.count ?? 0,
        entreguesMes: entreguesMes.count ?? 0,
      };
    },
  });

  // -------- movements last 14d
  const { data: movements } = useQuery({
    enabled: !!companyId,
    queryKey: ["admin-movements", companyId],
    queryFn: async () => {
      const since = new Date(); since.setDate(since.getDate() - 13); since.setHours(0, 0, 0, 0);
      const { data } = await supabase
        .from("warehouse_movements")
        .select("id, movement_type, created_at, material_name, quantity")
        .eq("company_id", companyId!)
        .gte("created_at", since.toISOString())
        .order("created_at", { ascending: false });
      return (data ?? []) as MovementRow[];
    },
  });

  // -------- requests last 7d
  const { data: requests } = useQuery({
    enabled: !!companyId,
    queryKey: ["admin-requests", companyId],
    queryFn: async () => {
      const since = new Date(); since.setDate(since.getDate() - 6); since.setHours(0, 0, 0, 0);
      const { data } = await supabase
        .from("requests")
        .select("id, status, material_name, created_at")
        .eq("company_id", companyId!)
        .gte("created_at", since.toISOString());
      return (data ?? []) as RequestRow[];
    },
  });

  // -------- recent notifications
  const { data: notifs } = useQuery({
    enabled: !!profile?.id,
    queryKey: ["admin-notifs", profile?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("notifications")
        .select("id, title, body, created_at, ack_status")
        .eq("recipient_id", profile!.id)
        .order("created_at", { ascending: false })
        .limit(6);
      return (data ?? []) as NotificationRow[];
    },
  });

  // -------- recent activity (mix movements + requests)
  const activity = useMemo(() => {
    const mov = (movements ?? []).slice(0, 8).map((m) => ({
      id: `m-${m.id}`,
      kind: m.movement_type,
      title:
        m.movement_type === "entrada" ? "Novo material recebido" :
        m.movement_type === "saida" ? "Saída de material" :
        m.movement_type === "devolucao" ? "Devolução registada" : "Ajuste de stock",
      body: `${m.material_name} — ${Number(m.quantity)} un.`,
      at: m.created_at,
    }));
    const req = (requests ?? []).slice(0, 6).map((r) => ({
      id: `r-${r.id}`,
      kind: r.status === "em_falta" ? "falta" : "pedido",
      title: r.status === "em_falta" ? "Material em falta" :
             r.status === "entregue" ? "Pedido entregue" : "Novo pedido criado",
      body: r.material_name,
      at: r.created_at,
    }));
    return [...mov, ...req]
      .sort((a, b) => +new Date(b.at) - +new Date(a.at))
      .slice(0, 10);
  }, [movements, requests]);

  // -------- chart data: 14d entradas vs saidas
  const movementSeries = useMemo(() => {
    const days: { key: string; date: Date; entradas: number; saidas: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      days.push({ key: shortDay(d), date: d, entradas: 0, saidas: 0 });
    }
    (movements ?? []).forEach((m) => {
      const md = new Date(m.created_at); md.setHours(0, 0, 0, 0);
      const idx = days.findIndex((x) => x.date.getTime() === md.getTime());
      if (idx >= 0) {
        if (m.movement_type === "entrada") days[idx].entradas += 1;
        else if (m.movement_type === "saida") days[idx].saidas += 1;
      }
    });
    return days.map(({ key, entradas, saidas }) => ({ key, entradas, saidas }));
  }, [movements]);

  // -------- chart data: 7d pedidos
  const requestSeries = useMemo(() => {
    const days: { key: string; date: Date; total: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      days.push({ key: dayKey(d), date: d, total: 0 });
    }
    (requests ?? []).forEach((r) => {
      const md = new Date(r.created_at); md.setHours(0, 0, 0, 0);
      const idx = days.findIndex((x) => x.date.getTime() === md.getTime());
      if (idx >= 0) days[idx].total += 1;
    });
    return days.map(({ key, total }) => ({ key, total }));
  }, [requests]);

  // -------- realtime
  useEffect(() => {
    if (!companyId) return;
    const ch = supabase
      .channel(`admin-rt-${companyId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "warehouse_movements", filter: `company_id=eq.${companyId}` },
        () => {
          qc.invalidateQueries({ queryKey: ["admin-movements", companyId] });
          qc.invalidateQueries({ queryKey: ["admin-stats", companyId] });
        })
      .on("postgres_changes", { event: "*", schema: "public", table: "requests", filter: `company_id=eq.${companyId}` },
        () => {
          qc.invalidateQueries({ queryKey: ["admin-requests", companyId] });
          qc.invalidateQueries({ queryKey: ["admin-stats", companyId] });
        })
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${profile?.id}` },
        () => qc.invalidateQueries({ queryKey: ["admin-notifs", profile?.id] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [companyId, profile?.id, qc]);

  const today = new Date().toLocaleDateString("pt-PT", { day: "2-digit", month: "long", year: "numeric" });

  return (
    <div className="relative">
      <div className="absolute inset-x-0 top-0 h-72 bg-gradient-glow pointer-events-none" />
      <div className="relative p-6 md:p-8 max-w-[1600px] mx-auto">

        <PageHeader
          title={`Bem-vindo, ${profile?.full_name?.split(" ")[0] || "Admin"} 👋`}
          subtitle={`${company?.name ?? ""} · ${today}`}
          actions={
            <Link to="/app/relatorios">
              <Button className="bg-gradient-primary shadow-elegant hover:shadow-glow transition-base">
                <TrendingUp className="h-4 w-4 mr-2" /> Exportar relatório
              </Button>
            </Link>
          }
        />

        {/* KPI row */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
          <StatCard label="Materiais" value={stats?.materials ?? 0} icon={Package} tone="info" delta="catálogo" />
          <StatCard label="Pendentes" value={stats?.pending ?? 0} icon={ClipboardList} tone="warning" delta="por entregar" />
          <StatCard label="Entregues / mês" value={stats?.entreguesMes ?? 0} icon={ArrowUpRight} tone="success" delta="últimos 30 d" />
          <StatCard label="Em falta" value={stats?.missing ?? 0} icon={AlertTriangle} tone="destructive" delta="atenção" />
          <StatCard label="Funcionários" value={stats?.users ?? 0} icon={Users} delta="ativos" />
          <StatCard label="Devoluções / mês" value={stats?.devolucoes ?? 0} icon={RotateCcw} tone="info" delta="últimos 30 d" />
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
          <div className="lg:col-span-2 rounded-2xl border border-border bg-card p-5 shadow-card">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-semibold">Movimentação de Stock</h3>
                <p className="text-xs text-muted-foreground">Entradas vs Saídas — últimos 14 dias</p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[color:var(--chart-1)]" /> Entradas</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[color:var(--chart-2)]" /> Saídas</span>
              </div>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={movementSeries} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gEnt" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.45} />
                      <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gSai" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" vertical={false} />
                  <XAxis dataKey="key" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
                    labelStyle={{ color: "var(--muted-foreground)" }}
                  />
                  <Area type="monotone" dataKey="entradas" stroke="var(--chart-1)" strokeWidth={2} fill="url(#gEnt)" />
                  <Area type="monotone" dataKey="saidas" stroke="var(--chart-2)" strokeWidth={2} fill="url(#gSai)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-semibold">Pedidos / semana</h3>
                <p className="text-xs text-muted-foreground">Últimos 7 dias</p>
              </div>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={requestSeries} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" vertical={false} />
                  <XAxis dataKey="key" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
                    cursor={{ fill: "var(--accent)", opacity: 0.4 }}
                  />
                  <Bar dataKey="total" radius={[6, 6, 0, 0]} fill="var(--primary)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Activity + Notifications */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
          <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                <h3 className="font-semibold">Atividade em tempo real</h3>
              </div>
              <Link to="/app/armazem" className="text-xs text-primary hover:underline">Ver tudo</Link>
            </div>
            {activity.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">Sem atividade recente.</div>
            ) : (
              <ul className="divide-y divide-border">
                {activity.map((a) => {
                  const tone =
                    a.kind === "entrada" ? "bg-success/15 text-success" :
                    a.kind === "saida" ? "bg-info/15 text-info" :
                    a.kind === "devolucao" ? "bg-warning/15 text-warning" :
                    a.kind === "falta" ? "bg-destructive/15 text-destructive" :
                    "bg-primary/15 text-primary";
                  const Icon =
                    a.kind === "entrada" ? PackagePlus :
                    a.kind === "saida" ? PackageMinus :
                    a.kind === "devolucao" ? RotateCcw :
                    a.kind === "falta" ? AlertTriangle : ClipboardList;
                  return (
                    <li key={a.id} className="px-5 py-3.5 flex items-start gap-3 hover:bg-accent/30 transition-base">
                      <div className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${tone}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{a.title}</p>
                        <p className="text-xs text-muted-foreground truncate">{a.body}</p>
                      </div>
                      <span className="text-[11px] text-muted-foreground shrink-0">{timeAgo(a.at)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-primary" />
                <h3 className="font-semibold">Notificações</h3>
              </div>
              <Link to="/app/notificacoes" className="text-xs text-primary hover:underline">Ver todas</Link>
            </div>
            {(!notifs || notifs.length === 0) ? (
              <div className="p-10 text-center text-sm text-muted-foreground">Sem notificações.</div>
            ) : (
              <ul className="divide-y divide-border">
                {notifs.map((n) => {
                  const pending = n.ack_status === "pendente";
                  return (
                    <li key={n.id} className="px-5 py-3.5 flex items-start gap-3 hover:bg-accent/30 transition-base">
                      <div className={`h-2.5 w-2.5 rounded-full mt-2 shrink-0 ${pending ? "bg-primary shadow-glow" : "bg-muted-foreground/40"}`} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{n.title}</p>
                        {n.body && <p className="text-xs text-muted-foreground line-clamp-2">{n.body}</p>}
                      </div>
                      <span className="text-[11px] text-muted-foreground shrink-0">{timeAgo(n.created_at)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
