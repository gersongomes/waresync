-- =====================================================================
-- WARESYNC — 003_movements_extended.sql
-- Saídas (uso / devolução) + Devoluções ao armazém, com localização,
-- nome de quem retirou e nome do responsável pela entrega.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Colunas adicionais em warehouse_movements
-- ---------------------------------------------------------------------
alter table public.warehouse_movements
  add column if not exists taken_by_name text,
  add column if not exists delivered_by_name text,
  add column if not exists purpose text;  -- 'uso' | 'devolucao' (apenas para saídas)

-- ---------------------------------------------------------------------
-- 2. RPC: register_material_arrival (substitui — adiciona p_location)
-- ---------------------------------------------------------------------
drop function if exists public.register_material_arrival(text, numeric, text, timestamptz, text);

create or replace function public.register_material_arrival(
  p_name text,
  p_quantity numeric default 1,
  p_unit text default 'un',
  p_received_at timestamptz default now(),
  p_location text default null,
  p_notes text default null
)
returns uuid
language plpgsql security definer set search_path = public, auth
as $$
declare
  _uid uuid := auth.uid();
  _company uuid;
  _movement_id uuid;
  _sender_name text;
  _recipient record;
begin
  if _uid is null then raise exception 'Não autenticado'; end if;

  select company_id, coalesce(nullif(full_name,''), email)
    into _company, _sender_name
  from public.profiles where id = _uid;

  if _company is null then raise exception 'Utilizador sem empresa associada'; end if;

  if not exists (
    select 1 from public.user_roles
    where user_id = _uid and role in ('warehouse','admin','super_admin')
  ) then
    raise exception 'Sem permissão para registar chegadas';
  end if;

  insert into public.warehouse_movements (
    company_id, material_name, movement_type, quantity, unit, location,
    received_by, performed_by, notes, created_at
  ) values (
    _company, p_name, 'entrada', coalesce(p_quantity,1), coalesce(p_unit,'un'),
    nullif(p_location,''), _uid, _uid, p_notes, coalesce(p_received_at, now())
  )
  returning id into _movement_id;

  for _recipient in
    select distinct ur.user_id
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.role in ('warehouse','admin','super_admin')
      and (p.company_id = _company or ur.role = 'super_admin')
      and ur.user_id <> _uid
  loop
    insert into public.notifications (
      company_id, sender_id, recipient_id, title, body, priority, link, ack_status
    ) values (
      _company, _uid, _recipient.user_id,
      'Nova chegada: ' || p_name,
      coalesce(_sender_name,'Alguém') || ' registou a chegada de ' ||
        coalesce(p_quantity::text,'?') || ' ' || coalesce(p_unit,'un') ||
        ' de "' || p_name || '"' ||
        case when p_location is not null and p_location <> '' then ' (local: ' || p_location || ')' else '' end ||
        case when p_notes is not null and p_notes <> '' then '. Notas: ' || p_notes else '' end,
      'normal', '/app/armazem', 'pendente'
    );
  end loop;

  insert into public.activity_logs(company_id, actor_id, action, entity_type, entity_id, metadata)
  values (_company, _uid, 'material_arrival', 'warehouse_movement', _movement_id,
          jsonb_build_object('name', p_name, 'quantity', p_quantity, 'unit', p_unit, 'location', p_location));

  return _movement_id;
end;
$$;

grant execute on function public.register_material_arrival(text, numeric, text, timestamptz, text, text)
  to authenticated;

-- ---------------------------------------------------------------------
-- 3. RPC: register_material_departure (saída — uso ou devolução p/ obra)
-- ---------------------------------------------------------------------
create or replace function public.register_material_departure(
  p_name text,
  p_quantity numeric default 1,
  p_unit text default 'un',
  p_taken_at timestamptz default now(),
  p_taken_by_name text default null,        -- quem retirou
  p_delivered_by_name text default null,    -- responsável pela entrega
  p_purpose text default 'uso',             -- 'uso' | 'devolucao'
  p_location text default null,
  p_notes text default null
)
returns uuid
language plpgsql security definer set search_path = public, auth
as $$
declare
  _uid uuid := auth.uid();
  _company uuid;
  _movement_id uuid;
  _sender_name text;
  _recipient record;
  _label text;
begin
  if _uid is null then raise exception 'Não autenticado'; end if;
  if p_purpose not in ('uso','devolucao') then
    raise exception 'Finalidade inválida (use "uso" ou "devolucao")';
  end if;

  select company_id, coalesce(nullif(full_name,''), email)
    into _company, _sender_name
  from public.profiles where id = _uid;

  if _company is null then raise exception 'Utilizador sem empresa associada'; end if;

  if not exists (
    select 1 from public.user_roles
    where user_id = _uid and role in ('warehouse','admin','super_admin')
  ) then
    raise exception 'Sem permissão para registar saídas';
  end if;

  insert into public.warehouse_movements (
    company_id, material_name, movement_type, quantity, unit, location,
    taken_by_name, delivered_by_name, purpose,
    performed_by, notes, created_at
  ) values (
    _company, p_name, 'saida', coalesce(p_quantity,1), coalesce(p_unit,'un'),
    nullif(p_location,''),
    nullif(p_taken_by_name,''), nullif(p_delivered_by_name,''), p_purpose,
    _uid, p_notes, coalesce(p_taken_at, now())
  )
  returning id into _movement_id;

  _label := case when p_purpose = 'devolucao' then 'devolução' else 'uso' end;

  for _recipient in
    select distinct ur.user_id
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.role in ('warehouse','admin','super_admin')
      and (p.company_id = _company or ur.role = 'super_admin')
      and ur.user_id <> _uid
  loop
    insert into public.notifications (
      company_id, sender_id, recipient_id, title, body, priority, link, ack_status
    ) values (
      _company, _uid, _recipient.user_id,
      'Saída registada: ' || p_name,
      coalesce(_sender_name,'Alguém') || ' registou a saída de ' ||
        coalesce(p_quantity::text,'?') || ' ' || coalesce(p_unit,'un') ||
        ' de "' || p_name || '" para ' || _label ||
        case when p_taken_by_name is not null and p_taken_by_name <> '' then '. Retirado por: ' || p_taken_by_name else '' end ||
        case when p_delivered_by_name is not null and p_delivered_by_name <> '' then '. Entregue por: ' || p_delivered_by_name else '' end ||
        case when p_notes is not null and p_notes <> '' then '. Notas: ' || p_notes else '' end,
      'normal', '/app/armazem', 'pendente'
    );
  end loop;

  insert into public.activity_logs(company_id, actor_id, action, entity_type, entity_id, metadata)
  values (_company, _uid, 'material_departure', 'warehouse_movement', _movement_id,
          jsonb_build_object('name', p_name, 'quantity', p_quantity, 'purpose', p_purpose));

  return _movement_id;
end;
$$;

grant execute on function public.register_material_departure(text, numeric, text, timestamptz, text, text, text, text, text)
  to authenticated;

-- ---------------------------------------------------------------------
-- 4. RPC: register_material_return (devolução ao armazém)
-- ---------------------------------------------------------------------
create or replace function public.register_material_return(
  p_name text,
  p_quantity numeric default 1,
  p_unit text default 'un',
  p_returned_at timestamptz default now(),
  p_returned_by_name text default null,    -- quem devolveu
  p_received_by_name text default null,    -- quem recebeu no armazém
  p_location text default null,
  p_notes text default null
)
returns uuid
language plpgsql security definer set search_path = public, auth
as $$
declare
  _uid uuid := auth.uid();
  _company uuid;
  _movement_id uuid;
  _sender_name text;
  _recipient record;
begin
  if _uid is null then raise exception 'Não autenticado'; end if;

  select company_id, coalesce(nullif(full_name,''), email)
    into _company, _sender_name
  from public.profiles where id = _uid;

  if _company is null then raise exception 'Utilizador sem empresa associada'; end if;

  if not exists (
    select 1 from public.user_roles
    where user_id = _uid and role in ('warehouse','admin','super_admin')
  ) then
    raise exception 'Sem permissão para registar devoluções';
  end if;

  insert into public.warehouse_movements (
    company_id, material_name, movement_type, quantity, unit, location,
    taken_by_name, delivered_by_name, purpose,
    received_by, performed_by, notes, created_at
  ) values (
    _company, p_name, 'devolucao', coalesce(p_quantity,1), coalesce(p_unit,'un'),
    nullif(p_location,''),
    nullif(p_returned_by_name,''), nullif(p_received_by_name,''), 'devolucao',
    _uid, _uid, p_notes, coalesce(p_returned_at, now())
  )
  returning id into _movement_id;

  for _recipient in
    select distinct ur.user_id
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.role in ('warehouse','admin','super_admin')
      and (p.company_id = _company or ur.role = 'super_admin')
      and ur.user_id <> _uid
  loop
    insert into public.notifications (
      company_id, sender_id, recipient_id, title, body, priority, link, ack_status
    ) values (
      _company, _uid, _recipient.user_id,
      'Devolução: ' || p_name,
      coalesce(_sender_name,'Alguém') || ' registou a devolução de ' ||
        coalesce(p_quantity::text,'?') || ' ' || coalesce(p_unit,'un') ||
        ' de "' || p_name || '"' ||
        case when p_returned_by_name is not null and p_returned_by_name <> '' then '. Devolvido por: ' || p_returned_by_name else '' end ||
        case when p_received_by_name is not null and p_received_by_name <> '' then '. Recebido por: ' || p_received_by_name else '' end ||
        case when p_location is not null and p_location <> '' then ' (local: ' || p_location || ')' else '' end ||
        case when p_notes is not null and p_notes <> '' then '. Notas: ' || p_notes else '' end,
      'normal', '/app/armazem', 'pendente'
    );
  end loop;

  insert into public.activity_logs(company_id, actor_id, action, entity_type, entity_id, metadata)
  values (_company, _uid, 'material_return', 'warehouse_movement', _movement_id,
          jsonb_build_object('name', p_name, 'quantity', p_quantity));

  return _movement_id;
end;
$$;

grant execute on function public.register_material_return(text, numeric, text, timestamptz, text, text, text, text)
  to authenticated;

-- =====================================================================
-- FIM 003_movements_extended.sql
-- =====================================================================
