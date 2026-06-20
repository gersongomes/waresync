import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Search, Pencil, Trash2, Package, AlertTriangle, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/dashboards/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/app/materiais")({
  component: MateriaisPage,
});

interface Material {
  id: string;
  name: string;
  sku: string | null;
  category: string | null;
  unit: string | null;
  current_stock: number;
  min_stock: number;
  location: string | null;
  notes: string | null;
  is_active: boolean;
  updated_at: string;
}

function MateriaisPage() {
  const { company, primaryRole } = useAuth();
  const qc = useQueryClient();
  const canWrite = primaryRole === "warehouse" || primaryRole === "admin" || primaryRole === "super_admin";
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Material | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Material | null>(null);

  const { data: materials, isLoading } = useQuery({
    enabled: !!company?.id,
    queryKey: ["materials", company?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("materials")
        .select("id,name,sku,category,unit,current_stock,min_stock,location,notes,is_active,updated_at")
        .eq("company_id", company!.id)
        .eq("is_active", true)
        .order("name", { ascending: true });
      if (error) throw error;
      return data as Material[];
    },
  });

  useEffect(() => {
    if (!company?.id) return;
    const ch = supabase
      .channel(`materials-${company.id}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "materials", filter: `company_id=eq.${company.id}` },
        () => qc.invalidateQueries({ queryKey: ["materials", company.id] }),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [company?.id, qc]);

  const filtered = useMemo(() => {
    if (!materials) return [];
    const q = search.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter((m) =>
      m.name.toLowerCase().includes(q) ||
      m.sku?.toLowerCase().includes(q) ||
      m.category?.toLowerCase().includes(q) ||
      m.location?.toLowerCase().includes(q),
    );
  }, [materials, search]);

  const lowCount = materials?.filter((m) => Number(m.current_stock) <= Number(m.min_stock) && Number(m.min_stock) > 0).length ?? 0;

  const delMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("materials").update({ is_active: false }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Material removido."); setDeleting(null); qc.invalidateQueries({ queryKey: ["materials", company?.id] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <PageHeader
        title="Materiais"
        subtitle="Catálogo de materiais do armazém, com stock e localização."
        actions={canWrite ? (
          <Dialog open={creating} onOpenChange={setCreating}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" /> Novo material</Button>
            </DialogTrigger>
            <MaterialFormDialog
              key={creating ? "new" : "closed"}
              companyId={company?.id}
              onClose={() => setCreating(false)}
              onSaved={() => { setCreating(false); qc.invalidateQueries({ queryKey: ["materials", company?.id] }); }}
            />
          </Dialog>
        ) : null}
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <Stat label="Total" value={materials?.length ?? 0} icon={Package} />
        <Stat label="Em falta / baixo" value={lowCount} icon={AlertTriangle} tone="warning" />
      </div>

      <div className="flex items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Pesquisar nome, SKU, categoria, local…" className="pl-9" />
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
        {isLoading ? (
          <div className="p-16 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : !filtered.length ? (
          <div className="p-16 text-center text-sm text-muted-foreground">
            {search ? "Sem resultados para a pesquisa." : "Sem materiais. Crie o primeiro."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Material</th>
                  <th className="text-left px-4 py-3 font-medium">Categoria</th>
                  <th className="text-right px-4 py-3 font-medium">Stock</th>
                  <th className="text-right px-4 py-3 font-medium">Mínimo</th>
                  <th className="text-left px-4 py-3 font-medium">Local</th>
                  {canWrite && <th className="px-4 py-3 w-20" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((m) => {
                  const low = Number(m.min_stock) > 0 && Number(m.current_stock) <= Number(m.min_stock);
                  return (
                    <tr key={m.id} className="hover:bg-accent/30 transition-base">
                      <td className="px-4 py-3">
                        <div className="font-medium">{m.name}</div>
                        {m.sku && <div className="text-xs text-muted-foreground">{m.sku}</div>}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{m.category ?? "—"}</td>
                      <td className="px-4 py-3 text-right">
                        <span className={`tabular-nums font-medium ${low ? "text-warning" : ""}`}>
                          {Number(m.current_stock)}
                        </span>{" "}
                        <span className="text-xs text-muted-foreground">{m.unit ?? "un"}</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{Number(m.min_stock)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{m.location ?? "—"}</td>
                      {canWrite && (
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1">
                            <Button size="icon" variant="ghost" onClick={() => setEditing(m)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button size="icon" variant="ghost" onClick={() => setDeleting(m)}>
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <MaterialFormDialog
            key={editing.id}
            companyId={company?.id}
            material={editing}
            onClose={() => setEditing(null)}
            onSaved={() => { setEditing(null); qc.invalidateQueries({ queryKey: ["materials", company?.id] }); }}
          />
        )}
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover material?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.name}” será desactivado. O histórico de movimentos é mantido.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && delMut.mutate(deleting.id)}>
              {delMut.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Stat({ label, value, icon: Icon, tone = "default" }: { label: string; value: number | string; icon: React.ComponentType<{ className?: string }>; tone?: "default" | "warning" }) {
  const cls = tone === "warning" ? "bg-warning/15 text-warning" : "bg-primary/15 text-primary";
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card flex items-center gap-3">
      <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${cls}`}><Icon className="h-5 w-5" /></div>
      <div>
        <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
        <p className="text-2xl font-bold tabular-nums">{value}</p>
      </div>
    </div>
  );
}

function MaterialFormDialog({ companyId, material, onClose, onSaved }: {
  companyId?: string;
  material?: Material;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState({
    name: material?.name ?? "",
    sku: material?.sku ?? "",
    category: material?.category ?? "",
    unit: material?.unit ?? "un",
    current_stock: String(material?.current_stock ?? 0),
    min_stock: String(material?.min_stock ?? 0),
    location: material?.location ?? "",
    notes: material?.notes ?? "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const m = useMutation({
    mutationFn: async () => {
      if (!companyId) throw new Error("Empresa não definida.");
      if (!f.name.trim()) throw new Error("Indique o nome do material.");
      const payload = {
        company_id: companyId,
        name: f.name.trim(),
        sku: f.sku.trim() || null,
        category: f.category.trim() || null,
        unit: f.unit.trim() || "un",
        current_stock: Number(f.current_stock) || 0,
        min_stock: Number(f.min_stock) || 0,
        location: f.location.trim() || null,
        notes: f.notes.trim() || null,
      };
      if (material) {
        const { error } = await supabase.from("materials").update(payload).eq("id", material.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("materials").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => { toast.success(material ? "Material actualizado." : "Material criado."); onSaved(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle>{material ? "Editar material" : "Novo material"}</DialogTitle>
      </DialogHeader>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <Field label="Nome"><Input value={f.name} onChange={set("name")} required autoFocus /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="SKU"><Input value={f.sku} onChange={set("sku")} placeholder="Opcional" /></Field>
          <Field label="Categoria"><Input value={f.category} onChange={set("category")} placeholder="Ex: Ferramentas" /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Stock atual"><Input type="number" min="0" step="any" value={f.current_stock} onChange={set("current_stock")} /></Field>
          <Field label="Stock mínimo"><Input type="number" min="0" step="any" value={f.min_stock} onChange={set("min_stock")} /></Field>
          <Field label="Unidade"><Input value={f.unit} onChange={set("unit")} /></Field>
        </div>
        <Field label="Localização"><Input value={f.location} onChange={set("location")} placeholder="Ex: Prateleira A3" /></Field>
        <Field label="Notas"><Textarea rows={3} value={f.notes} onChange={set("notes")} /></Field>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={m.isPending}>
            {m.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {material ? "Guardar" : "Criar"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
