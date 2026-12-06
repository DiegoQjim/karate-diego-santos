-- KARATE DIEGO SANTOS
-- Rode este SQL no Supabase: Dashboard > SQL Editor > New query > colar > Run.
-- Ordem das faixas do KARATE DIEGO SANTOS (sem faixa azul): Branca, Branca ponta amarela, Amarela,
-- Vermelha, Laranja, Verde, Roxa, Marrom, Preta.
-- 8º Kyu Branca | 7º Branca ponta amarela | 6º Amarela | 5º Vermelha |
-- 4º Laranja | 3º Verde | 2º Roxa | 1º Marrom | Dan Preta
-- Apenas um Kyu de faixa marrom: o 1º Kyu. Depois dele vem direto o Dan.

create extension if not exists "pgcrypto";

-- ============ TABELAS ============

create table if not exists public.turmas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  dias text not null default '',
  horario_inicio time,
  horario_fim time,
  sensei text default '',
  capacidade int default 30,
  created_at timestamptz default now()
);

create table if not exists public.alunos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  data_nascimento date,
  telefone text default '',
  whatsapp text default '',
  email text default '',
  endereco text default '',
  cidade text default '',
  cep text default '',
  cpf_numero text default '',
  rg_numero text default '',
  foto_data_url text,
  cpf_imagem_data_url text,
  rg_imagem_data_url text,
  turma_id uuid references public.turmas(id) on delete set null,
  kyu_atual text not null default '8º Kyu',
  faixa_atual text not null default 'Branca',
  data_graduacao_atual date,
  graduacoes jsonb not null default '[]'::jsonb,
  responsavel1 jsonb not null default '{}'::jsonb,
  responsavel2 jsonb not null default '{}'::jsonb,
  mensalidade_valor numeric(10,2) not null default 150,
  ativo boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists public.professores (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  telefone text default '',
  whatsapp text default '',
  email text default '',
  kyu_atual text not null default '8º Kyu',
  faixa_atual text not null default 'Branca',
  data_graduacao_atual date,
  graduacoes jsonb not null default '[]'::jsonb,
  papel text not null default 'Professor' check (papel in ('Professor', 'Estagiário')),
  ativo boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists public.graduacoes (
  id uuid primary key default gen_random_uuid(),
  aluno_id uuid not null references public.alunos(id) on delete cascade,
  kyu text not null,
  faixa text not null,
  data date not null,
  created_at timestamptz default now()
);

create table if not exists public.presencas (
  id uuid primary key default gen_random_uuid(),
  turma_id uuid references public.turmas(id) on delete cascade,
  aluno_id uuid not null references public.alunos(id) on delete cascade,
  data date not null,
  presente boolean not null default true,
  unique (turma_id, aluno_id, data)
);

create table if not exists public.mensalidades (
  id uuid primary key default gen_random_uuid(),
  aluno_id uuid not null references public.alunos(id) on delete cascade,
  competencia text not null, -- YYYY-MM
  valor numeric(10,2) not null,
  vencimento date not null,
  status text not null default 'pendente' check (status in ('pendente','pago','atrasado')),
  pago_em date,
  unique (aluno_id, competencia)
);

create table if not exists public.exames_faixa (
  id uuid primary key default gen_random_uuid(),
  aluno_id uuid not null references public.alunos(id) on delete cascade,
  kyu text not null,
  faixa text not null,
  data_exame date not null,
  valor_total numeric(10,2) not null,
  parcelas int not null default 1,
  primeiro_vencimento date not null,
  created_at timestamptz default now()
);

create table if not exists public.parcelas_exame (
  id uuid primary key default gen_random_uuid(),
  exame_id uuid not null references public.exames_faixa(id) on delete cascade,
  numero int not null,
  valor numeric(10,2) not null,
  vencimento date not null,
  status text not null default 'pendente' check (status in ('pendente','pago','atrasado')),
  pago_em date
);

-- Parcela paga registra a data do pagamento (usada no "Recebido no mês").
alter table public.parcelas_exame add column if not exists pago_em date;

-- Imagem do convite de exame de faixa (anexada à convocação).
-- As colunas imagem_data_url e imagem_nome já estão no CREATE TABLE abaixo;
-- não é preciso ALTER aqui (num banco novo a tabela ainda não existe).

create table if not exists public.convocacoes (
  id uuid primary key default gen_random_uuid(),
  aluno_id uuid not null references public.alunos(id) on delete cascade,
  kyu text not null,
  faixa text not null,
  data date not null,
  horario time,
  local text default 'Dojo KARATE DIEGO SANTOS',
  observacoes text default '',
  imagem_data_url text,
  imagem_nome text,
  convite_enviado boolean not null default false,
  data_envio_convite date,
  status_confirmacao text not null default 'aguardando'
    check (status_confirmacao in ('aguardando','confirmado','nao_vai')),
  info_confirmacao text default '',
  data_confirmacao date,
  created_at timestamptz default now()
);

-- ============ CAMPEONATOS (Estadual e Brasileiro) ============
-- Cada campeonato é de um ano e tem até 6 etapas. Em cada etapa, cada
-- atleta tem uma colocação numa categoria digitada livremente
-- (ex.: "Kata Júnior", "Kumite -60kg") — sem lista fixa de categorias.
create table if not exists public.campeonatos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('Estadual', 'Brasileiro')),
  ano int not null,
  unique (tipo, ano),
  created_at timestamptz default now()
);

create table if not exists public.etapas_campeonato (
  id uuid primary key default gen_random_uuid(),
  campeonato_id uuid not null references public.campeonatos(id) on delete cascade,
  numero int not null check (numero between 1 and 6),
  nome text not null default '',
  data date,
  local text default '',
  unique (campeonato_id, numero),
  created_at timestamptz default now()
);

create table if not exists public.resultados_campeonato (
  id uuid primary key default gen_random_uuid(),
  etapa_id uuid not null references public.etapas_campeonato(id) on delete cascade,
  aluno_id uuid not null references public.alunos(id) on delete cascade,
  categoria text not null default '',
  colocacao int not null check (colocacao >= 1),
  unique (etapa_id, aluno_id, categoria),
  created_at timestamptz default now()
);

-- ============ CONTAS DIVERSAS (financeiro) ============
-- Receitas e despesas fora de mensalidades e exames de faixa
-- (ex.: aluguel do dojo, material, inscrições, venda de kimono).
create table if not exists public.contas_diversas (
  id uuid primary key default gen_random_uuid(),
  descricao text not null,
  tipo text not null check (tipo in ('receita','despesa')),
  valor numeric(10,2) not null,
  vencimento date not null,
  status text not null default 'pendente' check (status in ('pendente','pago')),
  pago_em date,
  observacao text default '',
  created_at timestamptz default now()
);

-- ============ USUÁRIOS REGISTRADOS (aba Usuários) ============
-- Registro local dos logins criados dentro do app (aba Usuários).
-- O login em si vive no Supabase Auth (auth.users); aqui fica só
-- nome, e-mail, papel, quem criou e quando. A tela de login consulta
-- esta tabela ANTES de entrar, por isso a leitura anônima é liberada
-- (só nome/e-mail/papel — nenhuma outra tabela é exposta assim).
-- Remover um registro daqui NÃO apaga o login: para apagar o login,
-- remova o usuário em Authentication > Users no painel do Supabase.
-- Papel: 'Administrador' vê tudo; 'Usuário comum' vê tudo MENOS o
-- Financeiro (aba Pagamentos e os cartões de resumo financeiro).
create table if not exists public.usuarios_registrados (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  nome text default '',
  papel text not null default 'Administrador' check (papel in ('Administrador', 'Usuário comum')),
  criado_em timestamptz default now(),
  criado_por text default ''
);

-- Índices úteis
create index if not exists idx_alunos_turma on public.alunos(turma_id);
create index if not exists idx_alunos_nome on public.alunos(nome);
create index if not exists idx_professores_nome on public.professores(nome);
create index if not exists idx_mensalidades_comp on public.mensalidades(competencia);
create index if not exists idx_presencas_data on public.presencas(data);
create index if not exists idx_etapas_campeonato on public.etapas_campeonato(campeonato_id);
create index if not exists idx_resultados_etapa on public.resultados_campeonato(etapa_id);
create index if not exists idx_resultados_aluno on public.resultados_campeonato(aluno_id);
create index if not exists idx_contas_diversas_venc on public.contas_diversas(vencimento);
create index if not exists idx_usuarios_registrados_email on public.usuarios_registrados(email);

-- ============ RLS (Row Level Security) ============
-- Política simples e adequada para 3 administradores autenticados:
-- qualquer usuário autenticado pode ler/escrever todas as tabelas.
-- NÃO use a chave service_role no frontend. Use apenas a anon key pública.
-- Se no futuro houver perfis com menos acesso (ex.: só leitura), crie uma
-- tabela profiles (id uuid references auth.users, role text) e restrinja
-- por role em vez de apenas authenticated.

alter table public.turmas enable row level security;
alter table public.alunos enable row level security;
alter table public.professores enable row level security;
alter table public.graduacoes enable row level security;
alter table public.presencas enable row level security;
alter table public.mensalidades enable row level security;
alter table public.exames_faixa enable row level security;
alter table public.parcelas_exame enable row level security;
alter table public.convocacoes enable row level security;
alter table public.campeonatos enable row level security;
alter table public.etapas_campeonato enable row level security;
alter table public.resultados_campeonato enable row level security;
alter table public.contas_diversas enable row level security;
alter table public.usuarios_registrados enable row level security;

drop policy if exists "admins_all" on public.turmas;
create policy "admins_all" on public.turmas for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.alunos;
create policy "admins_all" on public.alunos for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.professores;
create policy "admins_all" on public.professores for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.graduacoes;
create policy "admins_all" on public.graduacoes for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.presencas;
create policy "admins_all" on public.presencas for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.mensalidades;
create policy "admins_all" on public.mensalidades for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.exames_faixa;
create policy "admins_all" on public.exames_faixa for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.parcelas_exame;
create policy "admins_all" on public.parcelas_exame for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.convocacoes;
create policy "admins_all" on public.convocacoes for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.campeonatos;
create policy "admins_all" on public.campeonatos for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.etapas_campeonato;
create policy "admins_all" on public.etapas_campeonato for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.resultados_campeonato;
create policy "admins_all" on public.resultados_campeonato for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.contas_diversas;
create policy "admins_all" on public.contas_diversas for all to authenticated using (true) with check (true);
drop policy if exists "admins_all" on public.usuarios_registrados;
create policy "admins_all" on public.usuarios_registrados for all to authenticated using (true) with check (true);
-- Leitura anônima só para a tela de login conferir se o e-mail é um
-- usuário registrado (antes de entrar não há sessão autenticada).
drop policy if exists "login_check" on public.usuarios_registrados;
create policy "login_check" on public.usuarios_registrados for select to anon using (true);

-- ============ MIGRAÇÃO — NOVA NUMERAÇÃO DOS KYUS ============
-- Nova ordem (confirmada): 8º Branca, 7º Branca ponta amarela, 6º Amarela,
-- 5º Vermelha, 4º Laranja, 3º Verde, 2º Roxa, 1º Marrom (único Kyu marrom),
-- Dan Preta. Renumeração antiga → nova, por faixa:
-- 10º→8º, 9º→7º, 8º→6º, 7º→5º, 6º→4º, 5º→3º, 4º→2º, 3º/2º Marrom→1º Marrom.
-- ATENÇÃO: a migração é guiada pela FAIXA de cada registro, não só pelo kyu.
-- Os valores antigos e novos se sobrepõem (ex.: '8º Kyu' era Amarela e agora
-- é Branca); mapear só pelo kyu deslocaria tudo de novo a cada execução.
-- Com a faixa como referência, pode rodar de novo sem efeito (idempotente):
-- depois da primeira execução nenhum registro casa mais com os pares antigos.
update public.alunos set kyu_atual = case
  when kyu_atual = '10º Kyu' and faixa_atual = 'Branca' then '8º Kyu'
  when kyu_atual = '9º Kyu' and faixa_atual = 'Branca ponta amarela' then '7º Kyu'
  when kyu_atual = '8º Kyu' and faixa_atual = 'Amarela' then '6º Kyu'
  when kyu_atual = '7º Kyu' and faixa_atual = 'Vermelha' then '5º Kyu'
  when kyu_atual = '6º Kyu' and faixa_atual = 'Laranja' then '4º Kyu'
  when kyu_atual = '5º Kyu' and faixa_atual = 'Verde' then '3º Kyu'
  when kyu_atual = '4º Kyu' and faixa_atual = 'Roxa' then '2º Kyu'
  when kyu_atual in ('3º Kyu', '2º Kyu') and faixa_atual = 'Marrom' then '1º Kyu'
  else kyu_atual end
where (kyu_atual, faixa_atual) in (
  ('10º Kyu', 'Branca'), ('9º Kyu', 'Branca ponta amarela'), ('8º Kyu', 'Amarela'),
  ('7º Kyu', 'Vermelha'), ('6º Kyu', 'Laranja'), ('5º Kyu', 'Verde'),
  ('4º Kyu', 'Roxa'), ('3º Kyu', 'Marrom'), ('2º Kyu', 'Marrom'));
update public.professores set kyu_atual = case
  when kyu_atual = '10º Kyu' and faixa_atual = 'Branca' then '8º Kyu'
  when kyu_atual = '9º Kyu' and faixa_atual = 'Branca ponta amarela' then '7º Kyu'
  when kyu_atual = '8º Kyu' and faixa_atual = 'Amarela' then '6º Kyu'
  when kyu_atual = '7º Kyu' and faixa_atual = 'Vermelha' then '5º Kyu'
  when kyu_atual = '6º Kyu' and faixa_atual = 'Laranja' then '4º Kyu'
  when kyu_atual = '5º Kyu' and faixa_atual = 'Verde' then '3º Kyu'
  when kyu_atual = '4º Kyu' and faixa_atual = 'Roxa' then '2º Kyu'
  when kyu_atual in ('3º Kyu', '2º Kyu') and faixa_atual = 'Marrom' then '1º Kyu'
  else kyu_atual end
where (kyu_atual, faixa_atual) in (
  ('10º Kyu', 'Branca'), ('9º Kyu', 'Branca ponta amarela'), ('8º Kyu', 'Amarela'),
  ('7º Kyu', 'Vermelha'), ('6º Kyu', 'Laranja'), ('5º Kyu', 'Verde'),
  ('4º Kyu', 'Roxa'), ('3º Kyu', 'Marrom'), ('2º Kyu', 'Marrom'));
update public.graduacoes set kyu = case
  when kyu = '10º Kyu' and faixa = 'Branca' then '8º Kyu'
  when kyu = '9º Kyu' and faixa = 'Branca ponta amarela' then '7º Kyu'
  when kyu = '8º Kyu' and faixa = 'Amarela' then '6º Kyu'
  when kyu = '7º Kyu' and faixa = 'Vermelha' then '5º Kyu'
  when kyu = '6º Kyu' and faixa = 'Laranja' then '4º Kyu'
  when kyu = '5º Kyu' and faixa = 'Verde' then '3º Kyu'
  when kyu = '4º Kyu' and faixa = 'Roxa' then '2º Kyu'
  when kyu in ('3º Kyu', '2º Kyu') and faixa = 'Marrom' then '1º Kyu'
  else kyu end
where (kyu, faixa) in (
  ('10º Kyu', 'Branca'), ('9º Kyu', 'Branca ponta amarela'), ('8º Kyu', 'Amarela'),
  ('7º Kyu', 'Vermelha'), ('6º Kyu', 'Laranja'), ('5º Kyu', 'Verde'),
  ('4º Kyu', 'Roxa'), ('3º Kyu', 'Marrom'), ('2º Kyu', 'Marrom'));
update public.exames_faixa set kyu = case
  when kyu = '10º Kyu' and faixa = 'Branca' then '8º Kyu'
  when kyu = '9º Kyu' and faixa = 'Branca ponta amarela' then '7º Kyu'
  when kyu = '8º Kyu' and faixa = 'Amarela' then '6º Kyu'
  when kyu = '7º Kyu' and faixa = 'Vermelha' then '5º Kyu'
  when kyu = '6º Kyu' and faixa = 'Laranja' then '4º Kyu'
  when kyu = '5º Kyu' and faixa = 'Verde' then '3º Kyu'
  when kyu = '4º Kyu' and faixa = 'Roxa' then '2º Kyu'
  when kyu in ('3º Kyu', '2º Kyu') and faixa = 'Marrom' then '1º Kyu'
  else kyu end
where (kyu, faixa) in (
  ('10º Kyu', 'Branca'), ('9º Kyu', 'Branca ponta amarela'), ('8º Kyu', 'Amarela'),
  ('7º Kyu', 'Vermelha'), ('6º Kyu', 'Laranja'), ('5º Kyu', 'Verde'),
  ('4º Kyu', 'Roxa'), ('3º Kyu', 'Marrom'), ('2º Kyu', 'Marrom'));
update public.convocacoes set kyu = case
  when kyu = '10º Kyu' and faixa = 'Branca' then '8º Kyu'
  when kyu = '9º Kyu' and faixa = 'Branca ponta amarela' then '7º Kyu'
  when kyu = '8º Kyu' and faixa = 'Amarela' then '6º Kyu'
  when kyu = '7º Kyu' and faixa = 'Vermelha' then '5º Kyu'
  when kyu = '6º Kyu' and faixa = 'Laranja' then '4º Kyu'
  when kyu = '5º Kyu' and faixa = 'Verde' then '3º Kyu'
  when kyu = '4º Kyu' and faixa = 'Roxa' then '2º Kyu'
  when kyu in ('3º Kyu', '2º Kyu') and faixa = 'Marrom' then '1º Kyu'
  else kyu end
where (kyu, faixa) in (
  ('10º Kyu', 'Branca'), ('9º Kyu', 'Branca ponta amarela'), ('8º Kyu', 'Amarela'),
  ('7º Kyu', 'Vermelha'), ('6º Kyu', 'Laranja'), ('5º Kyu', 'Verde'),
  ('4º Kyu', 'Roxa'), ('3º Kyu', 'Marrom'), ('2º Kyu', 'Marrom'));
-- Históricos guardados em jsonb (coluna graduacoes de alunos/professores):
-- o mesmo remapeamento por (kyu, faixa) dentro de cada elemento.
update public.alunos a set graduacoes = (
  select coalesce(jsonb_agg(jsonb_set(elem, '{kyu}', to_jsonb(case
    when (elem->>'kyu') = '10º Kyu' and (elem->>'faixa') = 'Branca' then '8º Kyu'
    when (elem->>'kyu') = '9º Kyu' and (elem->>'faixa') = 'Branca ponta amarela' then '7º Kyu'
    when (elem->>'kyu') = '8º Kyu' and (elem->>'faixa') = 'Amarela' then '6º Kyu'
    when (elem->>'kyu') = '7º Kyu' and (elem->>'faixa') = 'Vermelha' then '5º Kyu'
    when (elem->>'kyu') = '6º Kyu' and (elem->>'faixa') = 'Laranja' then '4º Kyu'
    when (elem->>'kyu') = '5º Kyu' and (elem->>'faixa') = 'Verde' then '3º Kyu'
    when (elem->>'kyu') = '4º Kyu' and (elem->>'faixa') = 'Roxa' then '2º Kyu'
    when (elem->>'kyu') in ('3º Kyu', '2º Kyu') and (elem->>'faixa') = 'Marrom' then '1º Kyu'
    else (elem->>'kyu') end))), '[]'::jsonb)
  from jsonb_array_elements(a.graduacoes) as elem
) where a.graduacoes::text like '%º Kyu%';
update public.professores p set graduacoes = (
  select coalesce(jsonb_agg(jsonb_set(elem, '{kyu}', to_jsonb(case
    when (elem->>'kyu') = '10º Kyu' and (elem->>'faixa') = 'Branca' then '8º Kyu'
    when (elem->>'kyu') = '9º Kyu' and (elem->>'faixa') = 'Branca ponta amarela' then '7º Kyu'
    when (elem->>'kyu') = '8º Kyu' and (elem->>'faixa') = 'Amarela' then '6º Kyu'
    when (elem->>'kyu') = '7º Kyu' and (elem->>'faixa') = 'Vermelha' then '5º Kyu'
    when (elem->>'kyu') = '6º Kyu' and (elem->>'faixa') = 'Laranja' then '4º Kyu'
    when (elem->>'kyu') = '5º Kyu' and (elem->>'faixa') = 'Verde' then '3º Kyu'
    when (elem->>'kyu') = '4º Kyu' and (elem->>'faixa') = 'Roxa' then '2º Kyu'
    when (elem->>'kyu') in ('3º Kyu', '2º Kyu') and (elem->>'faixa') = 'Marrom' then '1º Kyu'
    else (elem->>'kyu') end))), '[]'::jsonb)
  from jsonb_array_elements(p.graduacoes) as elem
) where p.graduacoes::text like '%º Kyu%';

-- ============ AUTH — 3 ADMINISTRADORES ============
-- O Supabase Auth NÃO é criado por SQL. Os 3 administradores iniciais
-- foram criados no painel (Authentication > Users > Add user, com
-- "Auto Confirm User"):
--   1. diegoqjim@gmail.com
--   2. digovysk@gmail.com
--   3. digovysk@hotmail.com
-- Novos usuários de login podem ser criados dentro do app, na aba
-- Usuários (depois de entrar): o app cria o login no Supabase Auth e
-- registra nome, e-mail e papel (Administrador ou Usuário comum) na
-- tabela usuarios_registrados. A tela de login só deixa entrar quem
-- estiver na lista ADMIN_EMAILS (src/types.ts) ou no registro de
-- usuários. Quem não tem papel definido é Administrador — os 3
-- administradores iniciais não perdem acesso.
-- Para remover um usuário no futuro: apague o login em Authentication
-- > Users no painel do Supabase e retire o registro na aba Usuários
-- do app (o registro sozinho não apaga o login).

-- ============ GRANTs — PERMISSÕES DA API (PostgREST) ============
-- Sem estes GRANTs o PostgREST devolve 403 em todas as tabelas, mesmo
-- com as políticas RLS existindo: o RLS só é avaliado depois que o papel
-- tem permissão de tabela. Foi exatamente o que aconteceu no projeto
-- karate-diego-santos em 2026-12-06 (o acmk já tinha os GRANTs e funcionava).
-- O RLS continua sendo o controle real de acesso: anon só lê
-- usuarios_registrados (política login_check) e authenticated faz tudo
-- (política admins_all).
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
-- Tabelas criadas no futuro já nascem com as permissões:
alter default privileges for role postgres in schema public grant select, insert, update, delete on tables to anon, authenticated;
