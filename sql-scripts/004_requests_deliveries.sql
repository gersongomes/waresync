-- =====================================================================
-- WARESYNC — 004_requests_deliveries.sql
-- Workflow completo de pedidos: empregado pede → armazém entrega → opção
-- de marcar como devolvido. Ajusta stock automaticamente.
-- =====================================================================

-- ---------- Colunas extra em warehouse_movements ----------
alter table public.warehouse_movements
  add column if not exists request_id uuid references public.requests(id) on delete set null,
  add column if not exists returned_movement_id uuid references public.warehouse_movements(id) on delete set null,
  add column if not exists is_returned boolean not null default false;

create index if not exists idx_movements_request on public.warehouse_movements(request_id);

-- =====================================================================
-- create_material_request — empregado cria pedido
-- =====================================================================
create or replace function public.create_material_request(
  p_material_id uuid,
  p_quantity numeric,
  p_priority public.priority_level default 'normal',
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _mat public.materials;
  _company uuid;
  _req_id uuid;
  _warehouser record;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;

  select * into _mat from public.materials where id = p_material_id and is_active = true;
  if _mat.id is null then raise exception 'Material indisponível'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Quantidade inválida'; end if;

  _company := _mat.company_id;

  insert into public.requests(company_id, requester_id, material_id, material_name, quantity, unit, priority, status, notes)
  values (_company, auth.uid(), _mat.id, _mat.name, p_quantity, _mat.unit, p_priority, 'pendente', p_notes)
  returning id into _req_id;

  -- Notifica todos os utilizadores warehouse/admin da empresa
  for _warehouser in
    select ur.user_id from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where p.company_id = _company and ur.role in ('warehouse','admin')
  loop
    insert into public.notifications(company_id, sender_id, recipient_id, title, body, priority, link)
    values (_company, auth.uid(), _warehouser.user_id, 'Novo pedido de material',
            _mat.name || ' — ' || p_quantity::text || ' ' || coalesce(_mat.unit,'un'),
            p_priority, '/app/pedidos');
  end loop;

  insert into public.activity_logs(company_id, actor_id, action, entity_type, entity_id, metadata)
  values (_company, auth.uid(), 'request.created', 'request', _req_id,
          jsonb_build_object('material', _mat.name, 'quantity', p_quantity));

  return _req_id;
end;
$$;

-- =====================================================================
-- deliver_request — armazém marca pedido como entregue (1 clique + local)
-- =====================================================================
create or replace function public.deliver_request(
  p_request_id uuid,
  p_location text,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _req public.requests;
  _mov_id uuid;
begin
  if not public.is_warehouse() then raise exception 'Sem permissão'; end if;
  select * into _req from public.requests where id = p_request_id;
  if _req.id is null then raise exception 'Pedido não encontrado'; end if;
  if _req.status <> 'pendente' then raise exception 'Pedido já processado'; end if;

  insert into public.warehouse_movements(
    company_id, material_id, material_name, movement_type, quantity, unit, location,
    performed_by, related_user, request_id, notes
  ) values (
    _req.company_id, _req.material_id, _req.material_name, 'saida', _req.quantity, _req.unit,
    p_location, auth.uid(), _req.requester_id, _req.id, p_notes
  ) returning id into _mov_id;

  if _req.material_id is not null then
    update public.materials
       set current_stock = greatest(0, current_stock - _req.quantity)
     where id = _req.material_id;
  end if;

  update public.requests
     set status = 'entregue', handled_by = auth.uid(), handled_at = now(), delivered_at = now()
   where id = p_request_id;

  insert into public.notifications(company_id, sender_id, recipient_id, title, body, link)
  values (_req.company_id, auth.uid(), _req.requester_id, 'Pedido entregue',
          _req.material_name || ' disponível em ' || coalesce(p_location,'armazém'), '/app/pedidos');

  insert into public.activity_logs(company_id, actor_id, action, entity_type, entity_id, metadata)
  values (_req.company_id, auth.uid(), 'request.delivered', 'request', _req.id,
          jsonb_build_object('location', p_location));

  return _mov_id;
end;
$$;

-- =====================================================================
-- mark_movement_returned — converte uma saída em devolução (+ stock)
-- =====================================================================
create or replace function public.mark_movement_returned(
  p_movement_id uuid,
  p_location text default null,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _m public.warehouse_movements;
  _new uuid;
begin
  if not public.is_warehouse() then raise exception 'Sem permissão'; end if;
  select * into _m from public.warehouse_movements where id = p_movement_id;
  if _m.id is null then raise exception 'Movimento não encontrado'; end if;
  if _m.movement_type <> 'saida' then raise exception 'Apenas saídas podem ser devolvidas'; end if;
  if _m.is_returned then raise exception 'Já marcado como devolvido'; end if;

  insert into public.warehouse_movements(
    company_id, material_id, material_name, movement_type, quantity, unit, location,
    performed_by, related_user, returned_movement_id, request_id, notes
  ) values (
    _m.company_id, _m.material_id, _m.material_name, 'devolucao', _m.quantity, _m.unit,
    coalesce(p_location, _m.location), auth.uid(), _m.related_user, _m.id, _m.request_id,
    coalesce(p_notes, 'Devolução de saída anterior')
  ) returning id into _new;

  if _m.material_id is not null then
    update public.materials
       set current_stock = current_stock + _m.quantity
     where id = _m.material_id;
  end if;

  update public.warehouse_movements set is_returned = true where id = _m.id;

  if _m.request_id is not null then
    update public.requests set status = 'devolvido', updated_at = now() where id = _m.request_id;
  end if;

  insert into public.activity_logs(company_id, actor_id, action, entity_type, entity_id, metadata)
  values (_m.company_id, auth.uid(), 'movement.returned', 'warehouse_movement', _m.id, '{}'::jsonb);

  return _new;
end;
$$;

grant execute on function public.create_material_request(uuid, numeric, public.priority_level, text) to authenticated;
grant execute on function public.deliver_request(uuid, text, text) to authenticated;
grant execute on function public.mark_movement_returned(uuid, text, text) to authenticated;
