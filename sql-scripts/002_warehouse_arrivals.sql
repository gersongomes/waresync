-- =====================================================================
-- WARESYNC — 002_warehouse_arrivals.sql
-- Registo de chegada de materiais + broadcast de notificações
-- =====================================================================

-- ---------------------------------------------------------------------
-- RPC: register_material_arrival
-- Cria um movimento de ENTRADA e notifica todo o pessoal de armazém,
-- admins e super_admins da MESMA empresa do utilizador.
-- ---------------------------------------------------------------------
create or replace function public.register_material_arrival(
  p_name text,
  p_quantity numeric default 1,
  p_unit text default 'un',
  p_received_at timestamptz default now(),
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  _uid uuid := auth.uid();
  _company uuid;
  _movement_id uuid;
  _sender_name text;
  _recipient record;
begin
  if _uid is null then
    raise exception 'Não autenticado';
  end if;

  select company_id, coalesce(nullif(full_name,''), email)
    into _company, _sender_name
  from public.profiles where id = _uid;

  if _company is null then
    raise exception 'Utilizador sem empresa associada';
  end if;

  -- Apenas warehouse / admin / super_admin podem registar chegadas
  if not exists (
    select 1 from public.user_roles
    where user_id = _uid and role in ('warehouse','admin','super_admin')
  ) then
    raise exception 'Sem permissão para registar chegadas';
  end if;

  insert into public.warehouse_movements (
    company_id, material_name, movement_type, quantity, unit,
    received_by, performed_by, notes, created_at
  ) values (
    _company, p_name, 'entrada', coalesce(p_quantity,1), coalesce(p_unit,'un'),
    _uid, _uid, p_notes, coalesce(p_received_at, now())
  )
  returning id into _movement_id;

  -- Broadcast: notifica todos os warehouse + admin + super_admin
  -- da mesma empresa (excepto o próprio remetente). Super admins globais
  -- (sem company_id atribuído) também recebem.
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
      _company,
      _uid,
      _recipient.user_id,
      'Nova chegada: ' || p_name,
      coalesce(_sender_name,'Alguém') || ' registou a chegada de ' ||
        coalesce(p_quantity::text,'?') || ' ' || coalesce(p_unit,'un') ||
        ' de "' || p_name || '"' ||
        case when p_notes is not null and p_notes <> '' then '. Notas: ' || p_notes else '' end,
      'normal',
      '/app/armazem',
      'pendente'
    );
  end loop;

  -- Log de auditoria
  insert into public.activity_logs(company_id, actor_id, action, entity_type, entity_id, metadata)
  values (_company, _uid, 'material_arrival', 'warehouse_movement', _movement_id,
          jsonb_build_object('name', p_name, 'quantity', p_quantity, 'unit', p_unit));

  return _movement_id;
end;
$$;

grant execute on function public.register_material_arrival(text, numeric, text, timestamptz, text)
  to authenticated;

-- ---------------------------------------------------------------------
-- RPC: ack_notification — marcar uma notificação como "recebido"
-- ---------------------------------------------------------------------
create or replace function public.ack_notification(
  p_notification_id uuid,
  p_comment text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
begin
  if _uid is null then
    raise exception 'Não autenticado';
  end if;

  update public.notifications
     set ack_status = 'recebido',
         ack_comment = p_comment,
         ack_at = now(),
         read_at = coalesce(read_at, now())
   where id = p_notification_id
     and recipient_id = _uid;

  if not found then
    raise exception 'Notificação não encontrada ou sem permissão';
  end if;
end;
$$;

grant execute on function public.ack_notification(uuid, text) to authenticated;

-- =====================================================================
-- FIM 002_warehouse_arrivals.sql
-- =====================================================================
