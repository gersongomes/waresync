import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PackagePlus, PackageMinus, RotateCcw, Loader2, Calendar, MapPin, User } from "lucide-react";
import { PageHeader } from "@/components/dashboards/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/app/armazem")({
  component: WarehousePage,
});

type Tab = "entrada" | "saida" | "devolucao";

interface Movement {
  id: string;
  material_name: string;
  movement_type: Tab | "ajuste";
  quantity: number;
  unit: string | null;
  location: string | null;
  taken_by_name: string | null;
  delivered_by_name: string | null;
  purpose: string | null;
  notes: string | null;
  created_at: string;
}

const nowLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function WarehousePage() {
  const { company, primaryRole } = useAuth();
  const qc = useQueryClient();
  const canWrite = primaryRole === "warehouse" || primaryRole === "admin" || primaryRole === "super_admin";
  const [tab, setTab] = useState<Tab>("entrada");

  const { data: movements, isLoading } = useQuery({
    enabled: !!company?.id,
    queryKey: ["movements", company?.id, tab],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("warehouse_movements")
        .select("id, material_name, movement_type, quantity, unit, location, taken_by_name, delivered_by_name, purpose, notes, created_at")
        .eq("company_id", company!.id)
        .eq("movement_type", tab)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data as Movement[];
    },
  });

  useEffect(() => {
    if (!company?.id) return;
    const ch = supabase
      .channel(`movements-${company.id}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "warehouse_movements", filter: `company_id=eq.${company.id}` },
        () => qc.invalidateQueries({ queryKey: ["movements", company.id] }),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [company?.id, qc]);

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <PageHeader title="Armazém" subtitle="Registo de entradas, saídas e devoluções de material." />

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="space-y-6">
        <TabsList className="grid w-full max-w-xl grid-cols-3">
          <TabsTrigger value="entrada" className="gap-2"><PackagePlus className="h-4 w-4" />Entradas</TabsTrigger>
          <TabsTrigger value="saida" className="gap-2"><PackageMinus className="h-4 w-4" />Saídas</TabsTrigger>
          <TabsTrigger value="devolucao" className="gap-2"><RotateCcw className="h-4 w-4" />Devoluções</TabsTrigger>
        </TabsList>

        <TabsContent value="entrada" className="m-0">
          <Section
            form={canWrite ? <ArrivalForm companyId={company?.id} onDone={() => qc.invalidateQueries({ queryKey: ["movements", company?.id] })} /> : null}
            history={<History movements={movements} loading={isLoading} kind="entrada" />}
          />
        </TabsContent>
        <TabsContent value="saida" className="m-0">
          <Section
            form={canWrite ? <DepartureForm companyId={company?.id} onDone={() => qc.invalidateQueries({ queryKey: ["movements", company?.id] })} /> : null}
            history={<History movements={movements} loading={isLoading} kind="saida" />}
          />
        </TabsContent>
        <TabsContent value="devolucao" className="m-0">
          <Section
            form={canWrite ? <ReturnForm companyId={company?.id} onDone={() => qc.invalidateQueries({ queryKey: ["movements", company?.id] })} /> : null}
            history={<History movements={movements} loading={isLoading} kind="devolucao" />}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Section({ form, history }: { form: React.ReactNode; history: React.ReactNode }) {
  return (
    <div className={`grid gap-6 ${form ? "lg:grid-cols-[440px_1fr]" : ""}`}>
      {form}
      {history}
    </div>
  );
}

// ----------------------------- Forms -----------------------------

function FormShell({ icon: Icon, title, subtitle, children, onSubmit, pending }: {
  icon: React.ComponentType<{ className?: string }>;
  title: string; subtitle: string;
  children: React.ReactNode;
  onSubmit: (e: React.FormEvent) => void;
  pending: boolean;
}) {
  return (
    <form onSubmit={onSubmit} className="rounded-2xl border border-border bg-card p-5 shadow-card h-fit space-y-4">
      <div className="flex items-center gap-2">
        <div className="h-9 w-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center"><Icon className="h-4 w-4" /></div>
        <div>
          <h3 className="font-semibold">{title}</h3>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      {children}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
        Registar
      </Button>
    </form>
  );
}

function ArrivalForm({ companyId, onDone }: { companyId?: string; onDone: () => void }) {
  const [f, setF] = useState({ name: "", quantity: "1", unit: "un", date: nowLocal(), location: "", notes: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const m = useMutation({
    mutationFn: async () => {
      if (!f.name.trim()) throw new Error("Indique o nome do material");
      const { error } = await supabase.rpc("register_material_arrival", {
        p_name: f.name.trim(),
        p_quantity: Number(f.quantity) || 1,
        p_unit: f.unit || "un",
        p_received_at: new Date(f.date).toISOString(),
        p_location: f.location.trim() || null,
        p_notes: f.notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Chegada registada. Equipa notificada."); setF({ name: "", quantity: "1", unit: "un", date: nowLocal(), location: "", notes: "" }); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <FormShell icon={PackagePlus} title="Nova entrada" subtitle="Material recebido no armazém." pending={m.isPending} onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Material"><Input value={f.name} onChange={set("name")} placeholder="Ex: Parafuso M8" required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Quantidade"><Input type="number" min="0" step="any" value={f.quantity} onChange={set("quantity")} /></Field>
        <Field label="Unidade"><Input value={f.unit} onChange={set("unit")} placeholder="un, kg, cx…" /></Field>
      </div>
      <Field label="Data de recepção"><Input type="datetime-local" value={f.date} onChange={set("date")} /></Field>
      <Field label="Local de armazenamento"><Input value={f.location} onChange={set("location")} placeholder="Ex: Prateleira A3 / Armazém 2" /></Field>
      <Field label="Notas (opcional)"><Textarea rows={3} value={f.notes} onChange={set("notes")} placeholder="Fornecedor, lote, observações…" /></Field>
    </FormShell>
  );
}

function DepartureForm({ companyId, onDone }: { companyId?: string; onDone: () => void }) {
  const [f, setF] = useState({ name: "", quantity: "1", unit: "un", date: nowLocal(), purpose: "uso", takenBy: "", deliveredBy: "", location: "", notes: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const m = useMutation({
    mutationFn: async () => {
      if (!f.name.trim()) throw new Error("Indique o nome do material");
      const { error } = await supabase.rpc("register_material_departure", {
        p_name: f.name.trim(),
        p_quantity: Number(f.quantity) || 1,
        p_unit: f.unit || "un",
        p_taken_at: new Date(f.date).toISOString(),
        p_taken_by_name: f.takenBy.trim() || null,
        p_delivered_by_name: f.deliveredBy.trim() || null,
        p_purpose: f.purpose,
        p_location: f.location.trim() || null,
        p_notes: f.notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Saída registada. Equipa notificada."); setF({ name: "", quantity: "1", unit: "un", date: nowLocal(), purpose: "uso", takenBy: "", deliveredBy: "", location: "", notes: "" }); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <FormShell icon={PackageMinus} title="Nova saída" subtitle="Material retirado do armazém." pending={m.isPending} onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Material"><Input value={f.name} onChange={set("name")} required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Quantidade"><Input type="number" min="0" step="any" value={f.quantity} onChange={set("quantity")} /></Field>
        <Field label="Unidade"><Input value={f.unit} onChange={set("unit")} /></Field>
      </div>
      <Field label="Data da retirada"><Input type="datetime-local" value={f.date} onChange={set("date")} /></Field>
      <Field label="Finalidade">
        <Select value={f.purpose} onValueChange={(v) => setF({ ...f, purpose: v })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="uso">Uso</SelectItem>
            <SelectItem value="devolucao">Devolução (a fornecedor)</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field label="Quem retirou"><Input value={f.takenBy} onChange={set("takenBy")} placeholder="Nome do funcionário" /></Field>
      <Field label="Responsável pela entrega"><Input value={f.deliveredBy} onChange={set("deliveredBy")} placeholder="Nome de quem entregou" /></Field>
      <Field label="Origem (local no armazém)"><Input value={f.location} onChange={set("location")} placeholder="Ex: Prateleira A3" /></Field>
      <Field label="Notas (opcional)"><Textarea rows={3} value={f.notes} onChange={set("notes")} /></Field>
    </FormShell>
  );
}

function ReturnForm({ companyId, onDone }: { companyId?: string; onDone: () => void }) {
  const [f, setF] = useState({ name: "", quantity: "1", unit: "un", date: nowLocal(), returnedBy: "", receivedBy: "", location: "", notes: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const m = useMutation({
    mutationFn: async () => {
      if (!f.name.trim()) throw new Error("Indique o nome do material");
      const { error } = await supabase.rpc("register_material_return", {
        p_name: f.name.trim(),
        p_quantity: Number(f.quantity) || 1,
        p_unit: f.unit || "un",
        p_returned_at: new Date(f.date).toISOString(),
        p_returned_by_name: f.returnedBy.trim() || null,
        p_received_by_name: f.receivedBy.trim() || null,
        p_location: f.location.trim() || null,
        p_notes: f.notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Devolução registada. Equipa notificada."); setF({ name: "", quantity: "1", unit: "un", date: nowLocal(), returnedBy: "", receivedBy: "", location: "", notes: "" }); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <FormShell icon={RotateCcw} title="Nova devolução" subtitle="Material devolvido ao armazém." pending={m.isPending} onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Material"><Input value={f.name} onChange={set("name")} required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Quantidade"><Input type="number" min="0" step="any" value={f.quantity} onChange={set("quantity")} /></Field>
        <Field label="Unidade"><Input value={f.unit} onChange={set("unit")} /></Field>
      </div>
      <Field label="Data da devolução"><Input type="datetime-local" value={f.date} onChange={set("date")} /></Field>
      <Field label="Quem devolveu"><Input value={f.returnedBy} onChange={set("returnedBy")} placeholder="Nome de quem devolveu" /></Field>
      <Field label="Quem recebeu no armazém"><Input value={f.receivedBy} onChange={set("receivedBy")} placeholder="Nome de quem recebeu" /></Field>
      <Field label="Local onde foi arrumado"><Input value={f.location} onChange={set("location")} placeholder="Ex: Prateleira A3" /></Field>
      <Field label="Motivo / Notas"><Textarea rows={3} value={f.notes} onChange={set("notes")} placeholder="Ex: Sobra de obra, material não utilizado…" /></Field>
    </FormShell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

// ----------------------------- History -----------------------------

function History({ movements, loading, kind }: { movements?: Movement[]; loading: boolean; kind: Tab }) {
  const tone = useMemo(() => {
    if (kind === "entrada") return { label: "Entrada", cls: "bg-success/15 text-success" };
    if (kind === "saida") return { label: "Saída", cls: "bg-info/15 text-info" };
    return { label: "Devolução", cls: "bg-warning/15 text-warning" };
  }, [kind]);

  return (
    <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
        <h3 className="font-semibold">Histórico</h3>
        <span className="text-xs text-muted-foreground">{movements?.length ?? 0} registos</span>
      </div>
      {loading ? (
        <div className="p-12 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : !movements?.length ? (
        <div className="p-12 text-center text-sm text-muted-foreground">Sem registos.</div>
      ) : (
        <ul className="divide-y divide-border">
          {movements.map((m) => (
            <li key={m.id} className="px-5 py-4 hover:bg-accent/40 transition-base">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate">{m.material_name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><Calendar className="h-3 w-3" />{new Date(m.created_at).toLocaleString("pt-PT")}</span>
                    {m.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{m.location}</span>}
                    {m.taken_by_name && <span className="inline-flex items-center gap-1"><User className="h-3 w-3" />{kind === "devolucao" ? "Devolveu" : "Retirou"}: {m.taken_by_name}</span>}
                    {m.delivered_by_name && <span className="inline-flex items-center gap-1"><User className="h-3 w-3" />{kind === "devolucao" ? "Recebeu" : "Entregou"}: {m.delivered_by_name}</span>}
                    {m.purpose && kind === "saida" && (
                      <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] uppercase tracking-wider">{m.purpose}</span>
                    )}
                  </div>
                  {m.notes && <p className="mt-2 text-sm text-muted-foreground">{m.notes}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-sm font-semibold">{Number(m.quantity)} <span className="text-xs font-normal text-muted-foreground">{m.unit ?? "un"}</span></div>
                  <span className={`mt-1 inline-block px-2 py-0.5 rounded-full text-[10px] font-medium uppercase tracking-wider ${tone.cls}`}>{tone.label}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
