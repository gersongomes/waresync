import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import {
  ArrowRight, Boxes, MessageSquare, Zap, ShieldCheck, BarChart3, Bell,
  CheckCircle2, Building2, PackagePlus, PackageMinus, RotateCcw,
} from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
} from "recharts";
import { Logo } from "@/components/logo";


export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Waresync — Gestão de Armazém em Tempo Real" },
      { name: "description", content: "Plataforma SaaS multi-empresa para gestão de armazém, pedidos internos, devoluções e comunicação em tempo real." },
      { property: "og:title", content: "Waresync — Gestão de Armazém em Tempo Real" },
      { property: "og:description", content: "Centralize entradas, saídas, pedidos e comunicação do seu armazém numa única plataforma." },
    ],
  }),
  component: Landing,
});

function Landing() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && session) navigate({ to: "/app" });
  }, [loading, session, navigate]);

  return (
    <div className="min-h-screen bg-background relative overflow-x-hidden">
      {/* Ambient glow background */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[900px] bg-gradient-glow opacity-80" />
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 h-[600px] w-[1100px] rounded-full bg-primary/20 blur-[140px]" />

      <Header />

      <main className="relative z-10">
        <Hero />
        <DashboardPreview />
        <Features />
        <CTASection />
      </main>

      <footer className="relative z-10 border-t border-border/60 mt-10 py-10">
        <div className="container mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
          <Logo iconSize={20} />
          <span>© {new Date().getFullYear()} Waresync. Todos os direitos reservados.</span>
          </div>
          <div className="flex items-center gap-5">
            <span>Privacidade</span>
            <span>Termos</span>
            <span>Contacto</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Header() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`sticky top-0 z-30 transition-base ${scrolled ? "border-b border-border/60 bg-background/70 backdrop-blur-xl" : "bg-transparent"}`}>
      <div className="container mx-auto px-6 h-16 flex items-center justify-between">
        <Logo />
        <div className="flex items-center gap-2">
          <Link to="/auth">
            <Button variant="ghost" className="hidden sm:inline-flex">Entrar</Button>
          </Link>
          <Link to="/auth">
            <Button className="bg-gradient-primary text-primary-foreground shadow-elegant hover:shadow-glow transition-base">
              Criar conta <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="container mx-auto px-6 pt-16 md:pt-24 pb-12 text-center">
      <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-xs font-medium text-primary backdrop-blur">
        <Zap className="h-3.5 w-3.5" />
        SaaS multiempresa · realtime
      </div>

      <h1 className="mt-8 text-5xl sm:text-6xl md:text-7xl font-bold tracking-tight leading-[1.02] max-w-5xl mx-auto">
        <span className="block text-foreground">O seu armazém,</span>
        <span className="block bg-gradient-primary bg-clip-text text-transparent">sincronizado em tempo real.</span>
      </h1>

      <p className="mt-6 text-base md:text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
        Waresync centraliza entradas, saídas, pedidos, devoluções e comunicação interna
        num só sítio. Notificações instantâneas, controlo de stocks e relatórios prontos a exportar.
      </p>

      <div className="mt-10 flex flex-wrap justify-center gap-3">
        <Link to="/auth">
          <Button size="lg" className="h-12 px-6 bg-gradient-primary text-primary-foreground shadow-elegant hover:shadow-glow transition-base">
            Começar agora <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
        <Link to="/auth">
          <Button size="lg" variant="outline" className="h-12 px-6 border-border bg-card/40 backdrop-blur hover:bg-card">
            Já tenho conta
          </Button>
        </Link>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
        {["Sem cartão de crédito", "Setup em minutos", "Multi-empresa", "Permissões granulares"].map((t) => (
          <span key={t} className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
            {t}
          </span>
        ))}
      </div>
    </section>
  );
}

// (DashboardPreview removed — landing exibe apenas conteúdo real após login.)


const features = [
  { icon: Boxes, title: "Controlo de stock", desc: "Entradas, saídas, devoluções e materiais em falta — tudo registado com histórico completo." },
  { icon: Bell, title: "Notificações realtime", desc: "A sua equipa do armazém é avisada no instante em que algo acontece, com confirmação obrigatória." },
  { icon: MessageSquare, title: "Mensagens internas", desc: "Comunicação direta entre funcionários, armazém e administração. Broadcasts e conversas 1-1." },
  { icon: BarChart3, title: "Relatórios", desc: "Exporta para CSV pedidos, entradas, saídas e atividade por período. Pronto para auditoria." },
  { icon: ShieldCheck, title: "Permissões enterprise", desc: "Super admin, admin, armazém e funcionário — cada um vê só o que deve, com isolamento por RLS." },
  { icon: Building2, title: "Multi-empresa", desc: "Várias empresas no mesmo sistema, totalmente isoladas. Ideal para grupos e franchises." },
];

const previewChartData = [
  { d: "Seg", entradas: 12, saidas: 8 },
  { d: "Ter", entradas: 18, saidas: 11 },
  { d: "Qua", entradas: 14, saidas: 16 },
  { d: "Qui", entradas: 22, saidas: 13 },
  { d: "Sex", entradas: 28, saidas: 19 },
  { d: "Sáb", entradas: 17, saidas: 9 },
  { d: "Dom", entradas: 24, saidas: 14 },
];

function DashboardPreview() {
  return (
    <section className="container mx-auto px-4 sm:px-6 pb-8">
      <div className="relative mx-auto max-w-6xl rounded-3xl border border-border bg-card/70 backdrop-blur shadow-elegant overflow-hidden">
        <div className="absolute -inset-px rounded-3xl bg-gradient-to-b from-primary/20 via-transparent to-transparent pointer-events-none" />
        {/* Window chrome */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border/70 bg-background/40">
          <span className="h-2.5 w-2.5 rounded-full bg-destructive/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-success/70" />
          <span className="ml-3 text-xs text-muted-foreground">app.waresync.io / dashboard</span>
        </div>

        <div className="p-4 sm:p-6">
          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
            {[
              { label: "Materiais", value: "1.482", tone: "text-primary", Icon: Boxes },
              { label: "Pedidos", value: "32", tone: "text-warning", Icon: PackagePlus },
              { label: "Entregues", value: "187", tone: "text-success", Icon: PackageMinus },
              { label: "Em falta", value: "14", tone: "text-destructive", Icon: RotateCcw },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl border border-border bg-background/40 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">{k.label}</p>
                  <k.Icon className={`h-4 w-4 ${k.tone}`} />
                </div>
                <p className={`mt-1.5 text-2xl font-bold tabular-nums ${k.tone}`}>{k.value}</p>
              </div>
            ))}
          </div>

          {/* Chart + activity */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2 rounded-2xl border border-border bg-background/40 p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold">Movimentação de Estoque</h3>
                <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-primary" /> Entradas</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-info" /> Saídas</span>
                </div>
              </div>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={previewChartData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="pE" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.5} />
                        <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="pS" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--info)" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="var(--info)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 6" vertical={false} />
                    <XAxis dataKey="d" stroke="var(--muted-foreground)" fontSize={10} tickLine={false} axisLine={false} />
                    <YAxis stroke="var(--muted-foreground)" fontSize={10} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 11 }} />
                    <Area type="monotone" dataKey="entradas" stroke="var(--primary)" strokeWidth={2} fill="url(#pE)" />
                    <Area type="monotone" dataKey="saidas" stroke="var(--info)" strokeWidth={2} fill="url(#pS)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-background/40 p-4">
              <h3 className="text-sm font-semibold mb-3">Atividade</h3>
              <ul className="space-y-3">
                {[
                  { t: "Novo material recebido", s: "Cimento — 50 sacos", c: "bg-success" },
                  { t: "Pedido entregue", s: "Tintas brancas — 12 un.", c: "bg-primary" },
                  { t: "Devolução registada", s: "Pregos 3mm — 4 caixas", c: "bg-warning" },
                  { t: "Saída para obra", s: "Madeira — 30 placas", c: "bg-info" },
                ].map((a) => (
                  <li key={a.t} className="flex items-start gap-2.5">
                    <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${a.c}`} />
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{a.t}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{a.s}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section className="container mx-auto px-6 py-20">
      <div className="text-center mb-14 max-w-2xl mx-auto">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary mb-3">Tudo o que precisa</p>
        <h2 className="text-3xl md:text-4xl font-bold tracking-tight">
          Uma plataforma. <span className="text-muted-foreground">Toda a operação.</span>
        </h2>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-6xl mx-auto">
        {features.map((f) => (
          <div
            key={f.title}
            className="group relative rounded-2xl border border-border bg-card/60 backdrop-blur p-6 shadow-card hover:border-primary/40 hover:shadow-elegant transition-base"
          >
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent opacity-0 group-hover:opacity-100 transition-base" />
            <div className="h-11 w-11 rounded-xl bg-primary/15 text-primary flex items-center justify-center mb-4 group-hover:bg-gradient-primary group-hover:text-primary-foreground group-hover:shadow-glow transition-base">
              <f.icon className="h-5 w-5" />
            </div>
            <h3 className="font-semibold text-lg mb-1.5">{f.title}</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function CTASection() {
  return (
    <section className="container mx-auto px-6 pb-24">
      <div className="relative overflow-hidden rounded-3xl border border-border bg-card/60 backdrop-blur p-10 md:p-16 text-center">
        <div className="pointer-events-none absolute inset-0 bg-gradient-glow opacity-70" />
        <div className="relative">
          <h2 className="text-3xl md:text-5xl font-bold tracking-tight max-w-3xl mx-auto leading-tight">
            Pronto para <span className="bg-gradient-primary bg-clip-text text-transparent">sincronizar</span> o seu armazém?
          </h2>
          <p className="mt-4 text-muted-foreground max-w-xl mx-auto">
            Crie a sua conta e comece a registar movimentos em menos de 2 minutos.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/auth">
              <Button size="lg" className="h-12 px-7 bg-gradient-primary text-primary-foreground shadow-elegant hover:shadow-glow transition-base">
                Criar conta grátis <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/auth">
              <Button size="lg" variant="outline" className="h-12 px-7 border-border bg-card/40 backdrop-blur hover:bg-card">
                Entrar
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
