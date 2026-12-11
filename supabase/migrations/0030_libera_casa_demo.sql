-- A casa da senha 0000 deixa de ser somente leitura: todas as casas lançam,
-- editam e excluem os próprios dados. A RLS continua igual (cada acesso só
-- enxerga a própria casa, e PJ só com pode_pj); o gatilho casa_somente_leitura
-- fica no lugar e volta a valer se a flag for ligada de novo.
update casas set somente_leitura = false where somente_leitura;
