-- Número da nota fiscal ou do cupom que comprova o lançamento. Opcional,
-- texto livre (NF 1234, cupom 000567, NFS-e 2026/88...), até 40 caracteres.
-- A tela mostra o campo na empresa; no banco vale para os dois ambientes.
alter table public.saidas add column if not exists documento text
  check (documento is null or length(btrim(documento)) between 1 and 40);
alter table public.entradas add column if not exists documento text
  check (documento is null or length(btrim(documento)) between 1 and 40);
