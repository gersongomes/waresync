import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import {
  PackageCheck, PackageMinus, RotateCcw, Download, Loader2, Calendar as CalendarIcon, MapPin, User as UserIcon, Undo2,
} from "lucide-react";
import { PageHeader } from "@/components/dashboards/page-header";
import { StatCard } from "@/components/dashboards/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/app/relatorios")({
  component: RelatoriosPage,
});

interface MovementRow {
  id: string;
  material_name: string;
  movement_type: "entrada" | "saida" | "devolucao" | "ajuste";
  quantity: number;
  unit: string | null;
  location: string | null;
  taken_by_name: string | null;
  delivered_by_name: string | null;
  purpose: string | null;
  notes: string | null;
  request_id: string | null;
  returned_movement_id: string | null;
  is_returned: boolean;
  created_at: string;
}

function today() { return new Date().toISOString().slice(0, 10); }
function daysAgo(n: number) { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }

function RelatoriosPage() {
  const { company, primaryRole } = useAuth();
  const qc = useQueryClient();
  const isWarehouse = primaryRole === "warehouse" || primaryRole === "admin" || primaryRole === "super_admin";

  const [from, setFrom] = useState(daysAgo(7));
  const [to, setTo] = useState(today());

  const { data, isLoading } = useQuery({
    enabled: !!company?.id,
    queryKey: ["report-movements", company?.id, from, to],
    queryFn: async () => {
      const start = new Date(from + "T00:00:00").toISOString();
      const end = new Date(to + "T23:59:59").toISOString();
      const { data, error } = await supabase
        .from("warehouse_movements")
        .select("id, material_name, movement_type, quantity, unit, location, taken_by_name, delivered_by_name, purpose, notes, request_id, returned_movement_id, is_returned, created_at")
        .eq("company_id", company!.id)
        .gte("created_at", start)
        .lte("created_at", end)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as MovementRow[];
    },
  });

  const groups = useMemo(() => {
    const all = data ?? [];
    return {
      entregues: all.filter((r) => r.movement_type === "saida" && r.request_id !== null),
      saidas: all.filter((r) => r.movement_type === "saida" && r.request_id === null),
      devolucoes: all.filter((r) => r.movement_type === "devolucao"),
      entradas: all.filter((r) => r.movement_type === "entrada"),
    };
  }, [data]);

  const setQuickRange = (days: number) => { setFrom(daysAgo(days)); setTo(today()); };

  const exportXlsx = () => {
    const all = data ?? [];
    const rows = all.map((r) => ({
      Data: new Date(r.created_at).toLocaleString("pt-PT"),
      Tipo: r.movement_type,
      Material: r.material_name,
      Quantidade: Number(r.quantity),
      Unidade: r.unit ?? "un",
      Local: r.location ?? "",
      "Retirou/Devolveu": r.taken_by_name ?? "",
      "Entregou/Recebeu": r.delivered_by_name ?? "",
      Finalidade: r.purpose ?? "",
      "Origem pedido": r.request_id ? "Sim" : "Não",
      Devolvido: r.is_returned ? "Sim" : "",
      Notas: r.notes ?? "",
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Movimentos");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groups.entregues.map(mapRow)), "Entregues");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groups.saidas.map(mapRow)), "Saídas");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groups.devolucoes.map(mapRow)), "Devoluções");
    XLSX.writeFile(wb, `waresync_${from}_a_${to}.xlsx`);
  };

  const returnMutation = useMutation({
    mutationFn: async ({ id, location, notes }: { id: string; location: string; notes: string }) => {
      const { error } = await supabase.rpc("mark_movement_returned", {
        p_movement_id: id, p_location: location || null, p_notes: notes || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Marcado como devolvido. Stock atualizado.");
      qc.invalidateQueries({ queryKey: ["report-movements"] });
      qc.invalidateQueries({ queryKey: ["movements"] });
      qc.invalidateQueries({ queryKey: ["materials"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <PageHeader title="Relatórios" subtitle="Movimentos por período — exportável e em tempo real." />

      <div className="rounded-2xl border border-border bg-card p-4 shadow-card mb-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label className="text-xs">De</Label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Até</Label>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setQuickRange(0)}>Hoje</Button>
            <Button variant="outline" size="sm" onClick={() => setQuickRange(7)}>7d</Button>
            <Button variant="outline" size="sm" onClick={() => setQuickRange(30)}>30d</Button>
          </div>
          <div className="flex-1" />
          <Button onClick={exportXlsx} disabled={!data?.length} className="gap-2">
            <Download className="h-4 w-4" />Exportar XLSX
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 mb-6">
        <StatCard label="Entregues (pedidos)" value={groups.entregues.length} icon={PackageCheck} tone="success" />
        <StatCard label="Saídas (manuais)" value={groups.saidas.length} icon={PackageMinus} tone="info" />
        <StatCard label="Devoluções" value={groups.devolucoes.length} icon={RotateCcw} tone="warning" />
      </div>

      <Tabs defaultValue="entregues" className="space-y-4">
        <TabsList>
          <TabsTrigger value="entregues">Entregues ({groups.entregues.length})</TabsTrigger>
          <TabsTrigger value="saidas">Saídas ({groups.saidas.length})</TabsTrigger>
          <TabsTrigger value="devolucoes">Devoluções ({groups.devolucoes.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="entregues" className="m-0">
          <List rows={groups.entregues} loading={isLoading} tone="success" emptyText="Sem entregas neste período." canReturn={isWarehouse} onReturn={(args) => returnMutation.mutate(args)} returning={returnMutation.isPending} />
        </TabsContent>
        <TabsContent value="saidas" className="m-0">
          <List rows={groups.saidas} loading={isLoading} tone="info" emptyText="Sem saídas neste período." canReturn={isWarehouse} onReturn={(args) => returnMutation.mutate(args)} returning={returnMutation.isPending} />
        </TabsContent>
        <TabsContent value="devolucoes" className="m-0">
          <List rows={groups.devolucoes} loading={isLoading} tone="warning" emptyText="Sem devoluções neste período." canReturn={false} onReturn={() => {}} returning={false} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function mapRow(r: MovementRow) {
  return {
    Data: new Date(r.created_at).toLocaleString("pt-PT"),
    Material: r.material_name,
    Quantidade: Number(r.quantity),
    Unidade: r.unit ?? "un",
    Local: r.location ?? "",
    Notas: r.notes ?? "",
  };
}

// ------------------------------ List ------------------------------

const TONE_CLS: Record<string, string> = {
  success: "bg-success/15 text-success",
  info: "bg-info/15 text-info",
  warning: "bg-warning/15 text-warning",
};

function List({
  rows, loading, tone, emptyText, canReturn, onReturn, returning,
}: {
  rows: MovementRow[]; loading: boolean; tone: "success" | "info" | "warning"; emptyText: string;
  canReturn: boolean; onReturn: (a: { id: string; location: string; notes: string }) => void; returning: boolean;
}) {
  if (loading) return <div className="p-12 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!rows.length) return <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">{emptyText}</div>;

  return (
    <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <Row key={r.id} r={r} tone={tone} canReturn={canReturn} onReturn={onReturn} returning={returning} />
        ))}
      </ul>
    </div>
  );
}

function Row({
  r, tone, canReturn, onReturn, returning,
}: {
  r: MovementRow; tone: "success" | "info" | "warning";
  canReturn: boolean; onReturn: (a: { id: string; location: string; notes: string }) => void; returning: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState(r.location ?? "");
  const [notes, setNotes] = useState("");
  const eligible = canReturn && r.movement_type === "saida" && !r.is_returned;

  return (
    <li className="group relative px-5 py-4 hover:bg-accent/40 transition-base">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-medium truncate">{r.material_name}</p>
            {r.is_returned && <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-info/15 text-info uppercase tracking-wider">Devolvido</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><CalendarIcon className="h-3 w-3" />{new Date(r.created_at).toLocaleString("pt-PT")}</span>
            {r.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{r.location}</span>}
            {r.taken_by_name && <span className="inline-flex items-center gap-1"><UserIcon className="h-3 w-3" />{r.taken_by_name}</span>}
            {r.purpose && <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] uppercase tracking-wider">{r.purpose}</span>}
          </div>
          {r.notes && <p className="mt-2 text-sm text-muted-foreground">{r.notes}</p>}
        </div>
        <div className="shrink-0 text-right">
          <div className="text-sm font-semibold">{Number(r.quantity)} <span className="text-xs font-normal text-muted-foreground">{r.unit ?? "un"}</span></div>
          <span className={`mt-1 inline-block px-2 py-0.5 rounded-full text-[10px] font-medium uppercase tracking-wider ${TONE_CLS[tone]}`}>{r.movement_type}</span>
        </div>
      </div>

      {eligible && (
        <Dialog open={open} onOpenChange={setOpen}>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-base inline-flex items-center gap-1 rounded-full bg-card border border-border shadow-card px-2.5 py-1 text-xs font-medium hover:bg-accent"
          >
            <Undo2 className="h-3 w-3" /> Devolvido?
          </button>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Marcar como devolvido?</DialogTitle>
              <DialogDescription>
                {r.material_name} · {Number(r.quantity)} {r.unit ?? "un"} voltará ao stock.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-2">
                <Label>Local onde foi arrumado</Label>
                <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Ex: Prateleira A3" />
              </div>
              <div className="space-y-2">
                <Label>Notas</Label>
                <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>Não</Button>
              <Button
                disabled={returning}
                onClick={() => { onReturn({ id: r.id, location, notes }); setOpen(false); }}
              >
                {returning && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Sim, devolvido
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </li>
  );
}
