-- =====================================================================
-- WARESYNC — 001_init.sql
-- Schema completo: multi-tenant, RBAC, RLS, realtime-ready, auditoria
-- =====================================================================

-- ---------- EXTENSIONS ----------
create extension if not exists "pgcrypto";

-- ---------- ENUMS ----------
do $$ begin
  create type public.app_role as enum ('super_admin', 'admin', 'warehouse', 'employee');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.request_status as enum ('pendente', 'entregue', 'em_falta', 'devolvido', 'cancelado');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.priority_level as enum ('normal', 'importante', 'urgente');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.movement_type as enum ('entrada', 'saida', 'devolucao', 'ajuste');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_ack as enum ('pendente', 'recebido', 'nao_recebido');
exception when duplicate_object then null; end $$;

-- =====================================================================
-- 1. COMPANIES
-- =====================================================================
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  logo_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select on public.companies to anon, authenticated;
grant insert, update, delete on public.companies to authenticated;
grant all on public.companies to service_role;

-- =====================================================================
-- 2. PROFILES (extende auth.users)
-- =====================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid references public.companies(id) on delete set null,
  full_name text not null default '',
  email text not null,
  avatar_url text,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_company on public.profiles(company_id);

grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;

-- =====================================================================
-- 3. USER_ROLES (separado, evita escalonamento)
-- =====================================================================
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  company_id uuid references public.companies(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, role, company_id)
);

create index if not exists idx_user_roles_user on public.user_roles(user_id);
create index if not exists idx_user_roles_company on public.user_roles(company_id);

grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;

-- =====================================================================
-- 4. SECURITY DEFINER FUNCTIONS
-- =====================================================================

-- Verifica se utilizador tem dado role (globalmente ou na sua empresa)
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role = _role
  )
$$;

-- Verifica se é super admin
create or replace function public.is_super_admin(_user_id uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role = 'super_admin'
  )
$$;

-- Devolve company_id do utilizador
create or replace function public.current_company_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select company_id from public.profiles where id = auth.uid()
$$;

-- Verifica se utilizador é admin da própria empresa
create or replace function public.is_company_admin(_user_id uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role in ('admin', 'super_admin')
  )
$$;

-- Verifica se utilizador é staff de armazém
create or replace function public.is_warehouse(_user_id uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role in ('warehouse', 'admin', 'super_admin')
  )
$$;

-- Devolve papel principal do utilizador (prioridade: super > admin > warehouse > employee)
create or replace function public.primary_role(_user_id uuid default auth.uid())
returns public.app_role
language sql stable security definer set search_path = public
as $$
  select role from public.user_roles
  where user_id = _user_id
  order by case role
    when 'super_admin' then 1
    when 'admin' then 2
    when 'warehouse' then 3
    when 'employee' then 4
  end
  limit 1
$$;

-- =====================================================================
-- 5. MATERIALS (catálogo)
-- =====================================================================
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  sku text,
  category text,
  unit text default 'un',
  current_stock numeric not null default 0,
  min_stock numeric not null default 0,
  location text,
  image_url text,
  notes text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_materials_company on public.materials(company_id);
create index if not exists idx_materials_name on public.materials(company_id, name);

grant select, insert, update, delete on public.materials to authenticated;
grant all on public.materials to service_role;

-- =====================================================================
-- 6. WAREHOUSE_MOVEMENTS (entradas / saídas / devoluções)
-- =====================================================================
create table if not exists public.warehouse_movements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  material_id uuid references public.materials(id) on delete set null,
  material_name text not null,
  movement_type public.movement_type not null,
  quantity numeric not null,
  unit text default 'un',
  location text,
  received_by uuid references auth.users(id),
  performed_by uuid references auth.users(id),
  related_user uuid references auth.users(id),
  reason text,
  notes text,
  image_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_movements_company on public.warehouse_movements(company_id, created_at desc);
create index if not exists idx_movements_material on public.warehouse_movements(material_id);

grant select, insert, update, delete on public.warehouse_movements to authenticated;
grant all on public.warehouse_movements to service_role;

-- =====================================================================
-- 7. REQUESTS (pedidos de funcionários)
-- =====================================================================
create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  material_id uuid references public.materials(id) on delete set null,
  material_name text not null,
  quantity numeric not null,
  unit text default 'un',
  priority public.priority_level not null default 'normal',
  status public.request_status not null default 'pendente',
  notes text,
  handled_by uuid references auth.users(id),
  handled_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_requests_company_status on public.requests(company_id, status);
create index if not exists idx_requests_requester on public.requests(requester_id);

grant select, insert, update, delete on public.requests to authenticated;
grant all on public.requests to service_role;

-- =====================================================================
-- 8. NOTIFICATIONS
-- =====================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text,
  priority public.priority_level not null default 'normal',
  link text,
  ack_status public.notification_ack not null default 'pendente',
  ack_comment text,
  ack_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_recipient on public.notifications(recipient_id, created_at desc);
create index if not exists idx_notifications_company on public.notifications(company_id);

grant select, insert, update, delete on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- =====================================================================
-- 9. CONVERSATIONS + MESSAGES (mini Slack interno)
-- =====================================================================
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  title text,
  is_group boolean not null default false,
  is_broadcast boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create index if not exists idx_conversations_company on public.conversations(company_id, last_message_at desc);

grant select, insert, update, delete on public.conversations to authenticated;
grant all on public.conversations to service_role;

create table if not exists public.conversation_participants (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz default now(),
  added_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists idx_participants_user on public.conversation_participants(user_id);

grant select, insert, update, delete on public.conversation_participants to authenticated;
grant all on public.conversation_participants to service_role;

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  body text not null,
  attachment_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conv on public.messages(conversation_id, created_at desc);

grant select, insert, update, delete on public.messages to authenticated;
grant all on public.messages to service_role;

-- Função helper: utilizador é participante da conversa
create or replace function public.is_conversation_participant(_conv uuid, _user uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.conversation_participants
    where conversation_id = _conv and user_id = _user
  )
$$;

-- =====================================================================
-- 10. ACTIVITY_LOGS (auditoria)
-- =====================================================================
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text,
  entity_id uuid,
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_logs_company on public.activity_logs(company_id, created_at desc);

grant select, insert on public.activity_logs to authenticated;
grant all on public.activity_logs to service_role;

-- =====================================================================
-- 11. TRIGGERS
-- =====================================================================

-- Auto-criar profile no signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  _company uuid;
  _role public.app_role;
begin
  _company := nullif(new.raw_user_meta_data->>'company_id', '')::uuid;
  _role := coalesce(nullif(new.raw_user_meta_data->>'role', '')::public.app_role, 'employee'::public.app_role);

  insert into public.profiles (id, email, full_name, company_id)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    _company
  )
  on conflict (id) do nothing;

  if _company is not null then
    insert into public.user_roles (user_id, role, company_id)
    values (new.id, _role, _company)
    on conflict do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- updated_at automático
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists trg_companies_updated on public.companies;
create trigger trg_companies_updated before update on public.companies
  for each row execute function public.set_updated_at();

drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_materials_updated on public.materials;
create trigger trg_materials_updated before update on public.materials
  for each row execute function public.set_updated_at();

drop trigger if exists trg_requests_updated on public.requests;
create trigger trg_requests_updated before update on public.requests
  for each row execute function public.set_updated_at();

-- Bump last_message_at na conversa quando há mensagem nova
create or replace function public.bump_conversation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.conversations set last_message_at = now() where id = new.conversation_id;
  return new;
end $$;

drop trigger if exists trg_messages_bump on public.messages;
create trigger trg_messages_bump after insert on public.messages
  for each row execute function public.bump_conversation();

-- =====================================================================
-- 12. RLS
-- =====================================================================
alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.materials enable row level security;
alter table public.warehouse_movements enable row level security;
alter table public.requests enable row level security;
alter table public.notifications enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;
alter table public.activity_logs enable row level security;

-- COMPANIES
drop policy if exists "companies_select_all_auth" on public.companies;
create policy "companies_select_all_auth" on public.companies for select
  to authenticated using (true);

-- Lista pública (signup dropdown) — apenas id + name + slug expostos via view ou direto
drop policy if exists "companies_select_anon_active" on public.companies;
create policy "companies_select_anon_active" on public.companies for select
  to anon using (is_active = true);

drop policy if exists "companies_super_admin_all" on public.companies;
create policy "companies_super_admin_all" on public.companies for all
  to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

-- PROFILES
drop policy if exists "profiles_select_own_company" on public.profiles;
create policy "profiles_select_own_company" on public.profiles for select
  to authenticated using (
    id = auth.uid()
    or public.is_super_admin()
    or company_id = public.current_company_id()
  );

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self" on public.profiles for insert
  to authenticated with check (id = auth.uid());

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_self_or_admin" on public.profiles for update
  to authenticated using (
    id = auth.uid() or public.is_super_admin() or
    (public.is_company_admin() and company_id = public.current_company_id())
  );

-- USER_ROLES
drop policy if exists "user_roles_select_own" on public.user_roles;
create policy "user_roles_select_own" on public.user_roles for select
  to authenticated using (
    user_id = auth.uid()
    or public.is_super_admin()
    or (public.is_company_admin() and company_id = public.current_company_id())
  );

-- MATERIALS
drop policy if exists "materials_company_isolation" on public.materials;
create policy "materials_company_isolation" on public.materials for all
  to authenticated using (
    public.is_super_admin() or company_id = public.current_company_id()
  ) with check (
    public.is_super_admin() or company_id = public.current_company_id()
  );

-- WAREHOUSE_MOVEMENTS
drop policy if exists "movements_company_isolation" on public.warehouse_movements;
create policy "movements_company_isolation" on public.warehouse_movements for all
  to authenticated using (
    public.is_super_admin() or company_id = public.current_company_id()
  ) with check (
    public.is_super_admin() or company_id = public.current_company_id()
  );

-- REQUESTS
drop policy if exists "requests_company_isolation" on public.requests;
create policy "requests_company_isolation" on public.requests for all
  to authenticated using (
    public.is_super_admin() or company_id = public.current_company_id()
  ) with check (
    public.is_super_admin() or company_id = public.current_company_id()
  );

-- NOTIFICATIONS
drop policy if exists "notifications_recipient_or_admin" on public.notifications;
create policy "notifications_recipient_or_admin" on public.notifications for select
  to authenticated using (
    recipient_id = auth.uid() or sender_id = auth.uid()
    or public.is_super_admin()
    or (public.is_company_admin() and company_id = public.current_company_id())
  );

drop policy if exists "notifications_insert_company" on public.notifications;
create policy "notifications_insert_company" on public.notifications for insert
  to authenticated with check (
    public.is_super_admin() or company_id = public.current_company_id()
  );

drop policy if exists "notifications_update_recipient" on public.notifications;
create policy "notifications_update_recipient" on public.notifications for update
  to authenticated using (
    recipient_id = auth.uid() or public.is_super_admin()
  );

-- CONVERSATIONS
drop policy if exists "conversations_participant" on public.conversations;
create policy "conversations_participant" on public.conversations for select
  to authenticated using (
    public.is_super_admin()
    or public.is_conversation_participant(id)
    or (public.is_company_admin() and company_id = public.current_company_id())
  );

drop policy if exists "conversations_insert_company" on public.conversations;
create policy "conversations_insert_company" on public.conversations for insert
  to authenticated with check (
    company_id = public.current_company_id() or public.is_super_admin()
  );

drop policy if exists "conversations_update_owner" on public.conversations;
create policy "conversations_update_owner" on public.conversations for update
  to authenticated using (
    created_by = auth.uid() or public.is_super_admin()
  );

-- CONVERSATION_PARTICIPANTS
drop policy if exists "participants_select" on public.conversation_participants;
create policy "participants_select" on public.conversation_participants for select
  to authenticated using (
    user_id = auth.uid()
    or public.is_conversation_participant(conversation_id)
    or public.is_super_admin()
  );

drop policy if exists "participants_insert" on public.conversation_participants;
create policy "participants_insert" on public.conversation_participants for insert
  to authenticated with check (
    public.is_company_admin() or public.is_super_admin() or user_id = auth.uid()
  );

drop policy if exists "participants_update_self" on public.conversation_participants;
create policy "participants_update_self" on public.conversation_participants for update
  to authenticated using (user_id = auth.uid());

-- MESSAGES
drop policy if exists "messages_select_participant" on public.messages;
create policy "messages_select_participant" on public.messages for select
  to authenticated using (
    public.is_super_admin() or public.is_conversation_participant(conversation_id)
  );

drop policy if exists "messages_insert_participant" on public.messages;
create policy "messages_insert_participant" on public.messages for insert
  to authenticated with check (
    sender_id = auth.uid()
    and (public.is_super_admin() or public.is_conversation_participant(conversation_id))
  );

-- ACTIVITY_LOGS
drop policy if exists "logs_company_admin" on public.activity_logs;
create policy "logs_company_admin" on public.activity_logs for select
  to authenticated using (
    public.is_super_admin()
    or (public.is_company_admin() and company_id = public.current_company_id())
  );

drop policy if exists "logs_insert_auth" on public.activity_logs;
create policy "logs_insert_auth" on public.activity_logs for insert
  to authenticated with check (
    actor_id = auth.uid() and (company_id is null or company_id = public.current_company_id() or public.is_super_admin())
  );

-- =====================================================================
-- 13. REALTIME
-- =====================================================================
do $$ begin
  perform 1 from pg_publication where pubname = 'supabase_realtime';
  if found then
    alter publication supabase_realtime add table public.notifications;
    alter publication supabase_realtime add table public.messages;
    alter publication supabase_realtime add table public.requests;
    alter publication supabase_realtime add table public.warehouse_movements;
    alter publication supabase_realtime add table public.conversations;
  end if;
exception when others then null; end $$;

-- =====================================================================
-- 14. HELPERS para o utilizador (executar no SQL Editor)
-- =====================================================================

-- Promover utilizador a SUPER ADMIN (executar após signup)
create or replace function public.promote_to_super_admin(_email text)
returns void
language plpgsql security definer set search_path = public, auth
as $$
declare
  _uid uuid;
begin
  select id into _uid from auth.users where email = _email;
  if _uid is null then
    raise exception 'Utilizador % não encontrado', _email;
  end if;
  insert into public.user_roles (user_id, role) values (_uid, 'super_admin')
  on conflict do nothing;
end;
$$;

-- Promover a admin da empresa atual
create or replace function public.promote_to_admin(_email text, _company_id uuid)
returns void
language plpgsql security definer set search_path = public, auth
as $$
declare
  _uid uuid;
begin
  select id into _uid from auth.users where email = _email;
  if _uid is null then raise exception 'Utilizador não encontrado'; end if;
  insert into public.user_roles (user_id, role, company_id) values (_uid, 'admin', _company_id)
  on conflict do nothing;
  update public.profiles set company_id = _company_id where id = _uid;
end;
$$;

-- =====================================================================
-- 15. SEED — empresa demo
-- =====================================================================
insert into public.companies (name, slug)
values ('Waresync Demo', 'waresync-demo')
on conflict (slug) do nothing;

-- =====================================================================
-- FIM 001_init.sql
-- Próximos passos:
--   1. Criar conta na app via /auth
--   2. SQL Editor: SELECT public.promote_to_super_admin('seu@email.com');
-- =====================================================================
