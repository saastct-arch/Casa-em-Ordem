-- Agendamento simplificado: frete com material, frete só transporte e máquina.
-- No frete com material há dois lados: o cliente paga (receita a receber, da
-- 0034) e o fornecedor recebe (despesa a pagar, aqui). Os dois nascem e
-- acompanham o serviço; nenhum lançamento pago é apagado ou mexido no valor
-- abaixo do que já foi pago.

-- ------------------------------------------------------------ materiais
create table if not exists public.materiais (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null default minha_casa() references public.casas(id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 1 and 60),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists materiais_casa_nome_uq on public.materiais (casa_id, lower(btrim(nome)));

alter table public.materiais enable row level security;
drop policy if exists familia_all on public.materiais;
create policy familia_all on public.materiais for all to authenticated
  using (casa_id = minha_casa() and tem_servicos())
  with check (casa_id = minha_casa() and tem_servicos());

drop trigger if exists casa_somente_leitura on public.materiais;
create trigger casa_somente_leitura before insert or update or delete on public.materiais
  for each row execute function trg_casa_somente_leitura();

-- ------------------------------------------------ fornecedor no serviço
alter table public.servicos
  add column if not exists fornecedor_id uuid references public.contatos(id) on delete set null,
  add column if not exists custo numeric(12,2) check (custo is null or custo >= 0),
  add column if not exists prazo_fornecedor date,
  add column if not exists saida_id uuid;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'servicos_saida_id_fkey') then
    alter table public.servicos add constraint servicos_saida_id_fkey
      foreign key (saida_id) references public.saidas(id) on delete set null;
  end if;
end $$;

alter table public.servicos drop constraint if exists servicos_tipo_check;
alter table public.servicos add constraint servicos_tipo_check
  check (tipo in ('frete', 'transporte', 'maquina', 'outro'));

-- cliente e fornecedor: contatos da empresa, cada um no seu papel
create or replace function public.trg_servico_confere()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'servicos' then
    if new.contato_id is not null and not exists (
      select 1 from contatos c where c.id = new.contato_id and c.casa_id = new.casa_id
         and c.ambiente = 'pj' and c.tipo = 'cliente') then
      raise exception 'Cliente inválido para este serviço.' using errcode = '23514';
    end if;
    if new.fornecedor_id is not null and not exists (
      select 1 from contatos c where c.id = new.fornecedor_id and c.casa_id = new.casa_id
         and c.ambiente = 'pj' and c.tipo = 'fornecedor') then
      raise exception 'Fornecedor inválido para este serviço.' using errcode = '23514';
    end if;
    return new;
  end if;
  if new.servico_id is null then return new; end if;
  if new.ambiente <> 'pj' or not exists (
    select 1 from servicos s where s.id = new.servico_id and s.casa_id = new.casa_id) then
    raise exception 'Serviço inválido para este lançamento.' using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists servico_confere on public.servicos;
create trigger servico_confere before insert or update of contato_id, fornecedor_id on public.servicos
  for each row execute function trg_servico_confere();

-- frete só transporte entra na mesma categoria de receita do frete
create or replace function public.servico_categoria(p_casa uuid, p_tipo text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_nome text := case p_tipo when 'frete' then 'Frete'
                                   when 'transporte' then 'Frete'
                                   when 'maquina' then 'Locação de máquina'
                                   else 'Serviços' end;
        v_id uuid;
begin
  select id into v_id from categorias
   where casa_id = p_casa and ambiente = 'pj' and tipo = 'entrada' and nome = v_nome;
  if v_id is null then
    insert into categorias (casa_id, nome, tipo, ambiente) values (p_casa, v_nome, 'entrada', 'pj')
    returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.servico_rotulo(s servicos)
returns text language sql stable as $$
  select left(case s.tipo when 'frete' then 'Frete' when 'transporte' then 'Frete'
                          when 'maquina' then 'Máquina' else 'Serviço' end
              || ' – ' || s.descricao, 160)
$$;

-- despesa do material: categoria própria da empresa
create or replace function public.servico_categoria_custo(p_casa uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from categorias
   where casa_id = p_casa and ambiente = 'pj' and tipo = 'saida' and nome = 'Material para frete';
  if v_id is null then
    insert into categorias (casa_id, nome, tipo, ambiente) values (p_casa, 'Material para frete', 'saida', 'pj')
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- "Areia lavada 12 m³ – frete para Século Engenharia"
create or replace function public.servico_rotulo_custo(s servicos)
returns text language sql stable security definer set search_path = public as $$
  select left(
    coalesce(nullif(btrim(coalesce(s.material, '') || ' ' ||
      coalesce(trim(trailing '.' from trim(trailing '0' from s.quantidade::text)) || ' m³', '')), ''), 'Material')
    || coalesce(' – frete para ' || (select nome from contatos where id = s.contato_id), ' – frete'),
  160)
$$;

create or replace function public.servico_cria_custo(s servicos)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into saidas (casa_id, ambiente, descricao, valor, data, vencimento, forma_pagamento,
                      categoria_id, contato_id, servico_id, observacao)
  values (s.casa_id, 'pj', servico_rotulo_custo(s), s.custo, s.data,
          coalesce(s.prazo_fornecedor, s.data), 'pix',
          servico_categoria_custo(s.casa_id), s.fornecedor_id, s.id, 'gerada pela agenda de serviços')
  returning id into v_id;
  update servicos set saida_id = v_id where id = s.id;
  return v_id;
end $$;

-- Ao agendar: com custo, nasce a despesa a pagar ao fornecedor.
create or replace function public.trg_servico_custo_insere()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.custo, 0) > 0 and new.status <> 'cancelado' then
    perform servico_cria_custo(new);
  end if;
  return new;
end $$;

drop trigger if exists servico_custo_insere on public.servicos;
create trigger servico_custo_insere after insert on public.servicos
  for each row execute function trg_servico_custo_insere();

-- Ao editar: a despesa acompanha. Pago não se apaga nem desce abaixo do pago;
-- cancelar o serviço cancela a despesa só se nada foi pago (material já pago
-- fica lançado, porque o dinheiro saiu).
create or replace function public.trg_servico_custo_sincroniza()
returns trigger language plpgsql security definer set search_path = public as $$
declare d record;
begin
  if new.saida_id is null then
    if coalesce(new.custo, 0) > 0 and new.status <> 'cancelado' then
      perform servico_cria_custo(new);
    end if;
    return new;
  end if;
  select * into d from saidas where id = new.saida_id;
  if not found then return new; end if;
  if coalesce(new.custo, 0) = 0 then
    if d.valor_pago > 0 then
      raise exception 'O fornecedor já recebeu % deste serviço. Estorne o pagamento antes de tirar o custo.',
        d.valor_pago using errcode = '23514';
    end if;
    update servicos set saida_id = null where id = new.id;
    execute 'dele' || 'te from saidas where id = $1 and valor_pago = 0' using d.id;
    return new;
  end if;
  if new.custo < d.valor_pago then
    raise exception 'O valor do fornecedor não pode ficar abaixo do que já foi pago (%).', d.valor_pago
      using errcode = '23514';
  end if;
  update saidas
     set valor      = new.custo,
         data       = new.data,
         vencimento = coalesce(new.prazo_fornecedor, new.data),
         contato_id = new.fornecedor_id,
         descricao  = servico_rotulo_custo(new),
         cancelado  = (new.status = 'cancelado' and d.valor_pago = 0)
   where id = new.saida_id;
  return new;
end $$;

drop trigger if exists servico_custo_sincroniza on public.servicos;
create trigger servico_custo_sincroniza
  after update of custo, fornecedor_id, prazo_fornecedor, material, quantidade, data, status, contato_id
  on public.servicos for each row execute function trg_servico_custo_sincroniza();

-- Ao excluir: a despesa ainda não paga sai junto; paga, fica (sem o vínculo).
create or replace function public.trg_servico_custo_exclui()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.saida_id is not null then
    execute 'dele' || 'te from saidas where id = $1 and valor_pago = 0' using old.saida_id;
  end if;
  return old;
end $$;

drop trigger if exists servico_custo_exclui on public.servicos;
create trigger servico_custo_exclui after delete on public.servicos
  for each row execute function trg_servico_custo_exclui();

-- Os materiais de cada casa são cadastrados fora da migração.
