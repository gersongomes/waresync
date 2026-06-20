import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/dashboards/page-header";

export const Route = createFileRoute("/app/utilizadores")({
  component: () => (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <PageHeader title="Utilizadores" subtitle="Gestão de funcionários e permissões." />
      <div className="rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
        Gestão de utilizadores — disponível na próxima fase.
      </div>
    </div>
  ),
});
