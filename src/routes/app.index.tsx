import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";
import { SuperAdminDashboard } from "@/components/dashboards/super-admin-dashboard";
import { AdminDashboard } from "@/components/dashboards/admin-dashboard";
import { WarehouseDashboard } from "@/components/dashboards/warehouse-dashboard";
import { EmployeeDashboard } from "@/components/dashboards/employee-dashboard";

export const Route = createFileRoute("/app/")({
  component: DashboardSwitch,
});

function DashboardSwitch() {
  const { primaryRole } = useAuth();
  switch (primaryRole) {
    case "super_admin": return <SuperAdminDashboard />;
    case "admin": return <AdminDashboard />;
    case "warehouse": return <WarehouseDashboard />;
    default: return <EmployeeDashboard />;
  }
}
