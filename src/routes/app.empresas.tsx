import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/dashboards/page-header";

export const Route = createFileRoute("/app/empresas")({
  component: () => (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <PageHeader title="Empresas" subtitle="Gestão global de empresas da plataforma." />
      <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
        CRUD de empresas — disponível na próxima fase.
      </div>
    </div>
  ),
});
