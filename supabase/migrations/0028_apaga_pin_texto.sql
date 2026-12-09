-- Apaga o PIN em texto puro dos acessos antigos.
--
-- Desde a 0015 o login confere só o `pin_hash` (bcrypt). A coluna `pin`
-- ficou preenchida nas casas criadas antes disso, à toa: qualquer um com
-- leitura do banco via os PINs. Só zera onde já existe hash, para nenhuma
-- casa ficar sem como entrar. A coluna continua existindo (nula) porque o
-- caminho de reserva da edge function ainda a menciona.
update casas
   set pin = null
 where pin is not null
   and pin_hash is not null;
