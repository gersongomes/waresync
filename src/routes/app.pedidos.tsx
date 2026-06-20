import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, PackageCheck, Clock3, Loader2, Send, Box } from "lucide-react";
import { PageHeader } from "@/components/dashboards/page-header";
import { StatCard } from "@/components/dashboards/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/app/pedidos")({
  component: PedidosPage,
});

interface RequestRow {
  id: string;
  material_id: string | null;
  material_name: string;
  quantity: number;
  unit: string | null;
  priority: "normal" | "importante" | "urgente";
  status: "pendente" | "entregue" | "em_falta" | "devolvido" | "cancelado";
  notes: string | null;
  requester_id: string;
  created_at: string;
  delivered_at: string | null;
  requester?: { full_name: string | null; email: string };
}

interface Material {
  id: string;
  name: string;
  unit: string | null;
  current_stock: number;
  min_stock: number;
  category: string | null;
}

function PedidosPage() {
  const { company, user, primaryRole } = useAuth();
  const qc = useQueryClient();
  const isWarehouse = primaryRole === "warehouse" || primaryRole === "admin" || primaryRole === "super_admin";

  const { data: requests, isLoading } = useQuery({
    enabled: !!company?.id,
    queryKey: ["requests", company?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("requests")
        .select("id, material_id, material_name, quantity, unit, priority, status, notes, requester_id, created_at, delivered_at, requester:profiles!requests_requester_id_fkey(full_name, email)")
        .eq("company_id", company!.id)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as unknown as RequestRow[];
    },
  });

  useEffect(() => {
    if (!company?.id) return;
    const ch = supabase
      .channel(`requests-${company.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "requests", filter: `company_id=eq.${company.id}` },
        () => qc.invalidateQueries({ queryKey: ["requests", company.id] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [company?.id, qc]);

  const mine = useMemo(() => (requests ?? []).filter((r) => r.requester_id === user?.id), [requests, user?.id]);
  const pending = useMemo(() => (requests ?? []).filter((r) => r.status === "pendente"), [requests]);
  const done = useMemo(() => (requests ?? []).filter((r) => r.status === "entregue" || r.status === "devolvido"), [requests]);

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <PageHeader title="Pedidos" subtitle="Solicitação e entrega de materiais." />

      <div className="grid gap-4 sm:grid-cols-3 mb-6">
        <StatCard label="Pendentes" value={pending.length} icon={Clock3} tone="warning" />
        <StatCard label="Entregues" value={done.filter((r) => r.status === "entregue").length} icon={PackageCheck} tone="success" />
        <StatCard label="Total" value={requests?.length ?? 0} icon={Box} tone="info" />
      </div>

      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">{isWarehouse ? "Gestão de pedidos" : "Os meus pedidos"}</h2>
        <NewRequestDialog companyId={company?.id} />
      </div>

      <Tabs defaultValue={isWarehouse ? "pendentes" : "meus"} className="space-y-4">
        <TabsList>
          {isWarehouse && <TabsTrigger value="pendentes">Pendentes ({pending.length})</TabsTrigger>}
          <TabsTrigger value="meus">Os meus ({mine.length})</TabsTrigger>
          <TabsTrigger value="todos">Todos ({requests?.length ?? 0})</TabsTrigger>
        </TabsList>
        {isWarehouse && (
          <TabsContent value="pendentes" className="m-0">
            <RequestList rows={pending} loading={isLoading} isWarehouse />
          </TabsContent>
        )}
        <TabsContent value="meus" className="m-0">
          <RequestList rows={mine} loading={isLoading} isWarehouse={isWarehouse} />
        </TabsContent>
        <TabsContent value="todos" className="m-0">
          <RequestList rows={requests ?? []} loading={isLoading} isWarehouse={isWarehouse} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ------------------------------- New request ----------------------------

function NewRequestDialog({ companyId }: { companyId?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [materialId, setMaterialId] = useState<string>("");
  const [quantity, setQuantity] = useState("1");
  const [priority, setPriority] = useState<"normal" | "importante" | "urgente">("normal");
  const [notes, setNotes] = useState("");

  const { data: materials } = useQuery({
    enabled: !!companyId && open,
    queryKey: ["materials-options", companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("materials")
        .select("id, name, unit, current_stock, min_stock, category")
        .eq("company_id", companyId!)
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data as Material[];
    },
  });

  const m = useMutation({
    mutationFn: async () => {
      if (!materialId) throw new Error("Escolha um material");
      const qty = Number(quantity);
      if (!qty || qty <= 0) throw new Error("Quantidade inválida");
      const { error } = await supabase.rpc("create_material_request", {
        p_material_id: materialId,
        p_quantity: qty,
        p_priority: priority,
        p_notes: notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Pedido criado. Armazém notificado.");
      qc.invalidateQueries({ queryKey: ["requests", companyId] });
      setOpen(false);
      setMaterialId(""); setQuantity("1"); setPriority("normal"); setNotes("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const selected = materials?.find((x) => x.id === materialId);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2"><Plus className="h-4 w-4" />Novo pedido</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Novo pedido de material</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Material</Label>
            <Select value={materialId} onValueChange={setMaterialId}>
              <SelectTrigger><SelectValue placeholder="Escolha um material…" /></SelectTrigger>
              <SelectContent>
                {(materials ?? []).map((mt) => (
                  <SelectItem key={mt.id} value={mt.id}>
                    {mt.name} <span className="text-muted-foreground text-xs ml-2">({mt.current_stock} {mt.unit ?? "un"})</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selected && selected.current_stock <= selected.min_stock && (
              <p className="text-xs text-warning">⚠️ Stock baixo: {selected.current_stock} {selected.unit}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Quantidade</Label>
              <Input type="number" min="0" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Prioridade</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as typeof priority)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="importante">Importante</SelectItem>
                  <SelectItem value="urgente">Urgente</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Notas (opcional)</Label>
            <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Obra, motivo, observações…" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button onClick={() => m.mutate()} disabled={m.isPending} className="gap-2">
            {m.isPending && <Loader2 className="h-4 w-4 animate-spin" />}<Send className="h-4 w-4" />Enviar pedido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------- List + Deliver ----------------------------

const STATUS_TONE: Record<RequestRow["status"], string> = {
  pendente: "bg-warning/15 text-warning",
  entregue: "bg-success/15 text-success",
  devolvido: "bg-info/15 text-info",
  em_falta: "bg-destructive/15 text-destructive",
  cancelado: "bg-muted text-muted-foreground",
};

function RequestList({ rows, loading, isWarehouse }: { rows: RequestRow[]; loading: boolean; isWarehouse: boolean }) {
  if (loading) return <div className="p-12 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!rows.length) return <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">Sem pedidos.</div>;
  return (
    <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <li key={r.id} className="px-5 py-4 hover:bg-accent/40 transition-base">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-medium truncate">{r.material_name}</p>
                  <Badge variant="outline" className={STATUS_TONE[r.status]}>{r.status}</Badge>
                  {r.priority !== "normal" && <Badge variant="outline" className="capitalize">{r.priority}</Badge>}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Por {r.requester?.full_name || r.requester?.email || "—"} · {new Date(r.created_at).toLocaleString("pt-PT")}
                </div>
                {r.notes && <p className="mt-1 text-sm text-muted-foreground">{r.notes}</p>}
              </div>
              <div className="shrink-0 text-right space-y-2">
                <div className="text-sm font-semibold">{Number(r.quantity)} <span className="text-xs font-normal text-muted-foreground">{r.unit ?? "un"}</span></div>
                {isWarehouse && r.status === "pendente" && <DeliverButton request={r} />}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DeliverButton({ request }: { request: RequestRow }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");

  const m = useMutation({
    mutationFn: async () => {
      if (!location.trim()) throw new Error("Indique o local de armazenamento");
      const { error } = await supabase.rpc("deliver_request", {
        p_request_id: request.id,
        p_location: location.trim(),
        p_notes: notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Entrega registada e stock atualizado.");
      qc.invalidateQueries({ queryKey: ["requests"] });
      qc.invalidateQueries({ queryKey: ["movements"] });
      qc.invalidateQueries({ queryKey: ["materials"] });
      setOpen(false); setLocation(""); setNotes("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1"><PackageCheck className="h-3.5 w-3.5" />Entregue</Button>
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Marcar como entregue</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">{request.material_name} · {request.quantity} {request.unit ?? "un"}</p>
          <div className="space-y-2">
            <Label>Local de armazenamento *</Label>
            <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Ex: Obra 1 / Prateleira B2" autoFocus />
          </div>
          <div className="space-y-2">
            <Label>Notas</Label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button onClick={() => m.mutate()} disabled={m.isPending}>
            {m.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Confirmar entrega
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
