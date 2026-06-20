import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard, Package, ClipboardList, Bell, MessageSquare,
  FileBarChart, Building2, Users, LogOut, Settings, Warehouse,
} from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarHeader, SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";


const baseNav = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, roles: ["super_admin", "admin", "warehouse", "employee"] },
  { to: "/app/armazem", label: "Armazém", icon: Warehouse, roles: ["super_admin", "admin", "warehouse"] },
  { to: "/app/materiais", label: "Materiais", icon: Package, roles: ["super_admin", "admin", "warehouse"] },
  { to: "/app/pedidos", label: "Pedidos", icon: ClipboardList, roles: ["super_admin", "admin", "warehouse", "employee"] },
  { to: "/app/notificacoes", label: "Notificações", icon: Bell, roles: ["super_admin", "admin", "warehouse", "employee"] },
  { to: "/app/mensagens", label: "Mensagens", icon: MessageSquare, roles: ["super_admin", "admin", "warehouse", "employee"] },
  { to: "/app/relatorios", label: "Relatórios", icon: FileBarChart, roles: ["super_admin", "admin"] },
] as const;

const adminNav = [
  { to: "/app/utilizadores", label: "Utilizadores", icon: Users, roles: ["super_admin", "admin"] },
] as const;

const superNav = [
  { to: "/app/empresas", label: "Empresas", icon: Building2, roles: ["super_admin"] },
  { to: "/app/plataforma", label: "Plataforma", icon: Settings, roles: ["super_admin"] },
] as const;

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const { profile, company, primaryRole, signOut } = useAuth();

  const role = primaryRole ?? "employee";
  const filtered = (list: readonly { to: string; label: string; icon: React.ComponentType<{ className?: string }>; roles: readonly string[] }[]) =>
    list.filter((n) => n.roles.includes(role));

  const isActive = (to: string) => pathname === to || (to !== "/app" && pathname.startsWith(to + "/"));

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="px-2 py-2">
          <Logo
            to="/"
            iconSize={32}
            textClassName="text-sm"
            className={collapsed ? "justify-center" : ""}
            showText={!collapsed}
          />
          {!collapsed && (
            <div className="mt-1 text-xs text-sidebar-foreground/60 truncate pl-11">
              {company?.name ?? "Sem empresa"}
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {filtered(baseNav).map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton asChild isActive={isActive(item.to)}>
                    <Link to={item.to} className="flex items-center gap-2">
                      <item.icon className="h-4 w-4" />
                      {!collapsed && <span>{item.label}</span>}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {(role === "admin" || role === "super_admin") && (
          <SidebarGroup>
            <SidebarGroupLabel>Administração</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {filtered(adminNav).map((item) => (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton asChild isActive={isActive(item.to)}>
                      <Link to={item.to} className="flex items-center gap-2">
                        <item.icon className="h-4 w-4" />
                        {!collapsed && <span>{item.label}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        {role === "super_admin" && (
          <SidebarGroup>
            <SidebarGroupLabel>Plataforma</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {filtered(superNav).map((item) => (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton asChild isActive={isActive(item.to)}>
                      <Link to={item.to} className="flex items-center gap-2">
                        <item.icon className="h-4 w-4" />
                        {!collapsed && <span>{item.label}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        {!collapsed ? (
          <div className="px-2 py-2 space-y-2">
            <div className="text-xs">
              <div className="font-medium truncate">{profile?.full_name || profile?.email}</div>
              <div className="text-sidebar-foreground/60 capitalize">{role.replace("_", " ")}</div>
            </div>
            <Button variant="ghost" size="sm" className="w-full justify-start" onClick={signOut}>
              <LogOut className="h-4 w-4 mr-2" /> Sair
            </Button>
          </div>
        ) : (
          <Button variant="ghost" size="icon" onClick={signOut} title="Sair">
            <LogOut className="h-4 w-4" />
          </Button>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
