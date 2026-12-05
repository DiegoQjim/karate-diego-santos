# KARATE DIEGO SANTOS

> ⚠️ **Este é um segundo site, cópia do sistema ACMK, com o nome KARATE DIEGO SANTOS.**
> É um sistema **vazio** (nenhum aluno, turma ou pagamento foi copiado — os dados ficam no Supabase, não no código).
> Para publicar, crie um **novo projeto no Supabase** (não reuse o do ACMK, senão os dois sites vão compartilhar os mesmos dados),
> um **novo repositório no GitHub** (`karate-diego-santos`) e um **novo projeto na Vercel**.
> Os administradores são os mesmos 3 e-mails do ACMK, mas precisam ser criados de novo no novo projeto Supabase (Authentication → Users → Add user).

Sistema de gestão da escola de karatê: alunos, turmas, presença, mensalidades,
pagamento de exame de faixa (com parcelamento), convocações para exame de faixa
(com imagem do convite), aniversariantes do mês, e campeonatos Estadual e
Brasileiro com até 6 etapas por ano e colocações por atleta e categoria.
e cobrança por WhatsApp/e-mail.

- **Visual:** vermelho, preto e branco. Todos os rótulos/enunciados em vermelho.
- **Ordem das faixas:** Branca, Branca ponta amarela, Amarela, Vermelha, Laranja,
  Verde, Roxa, Marrom, Preta. Não há faixa azul — ela foi substituída pela verde.
  8º Kyu Branca · 7º Branca ponta amarela · 6º Amarela · 5º Vermelha ·
  4º Laranja · 3º Verde · 2º Roxa · 1º Marrom · Dan Preta. Apenas um Kyu de
  faixa marrom (1º Kyu).
- **Idioma:** português (pt-BR).
- **Administradores (todos com acesso total):**
  - Diego — diegoqjim@gmail.com
  - Adm1 — digovysk@gmail.com
  - Adm2 — digovysk@hotmail.com

> ⚠️ **Nada foi publicado ainda.** Este pacote é a preparação para hospedar fora
> do Muse. Nenhuma conta foi criada e nenhum e-mail foi enviado. Siga os passos
> abaixo com as contas do Diego.

---

## O que tem neste pacote

| Arquivo/pasta | O que é |
|---|---|
| `src/App.tsx` | O app completo (Início, Turmas, Alunos, Professores, Presença, Pagamentos, Convocações, Campeonatos) |
| `src/types.ts` | Tipos, ordem das faixas e lista dos 3 e-mails de administrador |
| `src/store.ts` | Persistência local (localStorage) + sincronização opcional com Supabase |
| `supabase/schema.sql` | Tabelas, índices e RLS para rodar no Supabase |
| `.env.example` | Modelo das variáveis de ambiente |
| `package.json` | Scripts `dev`, `build` e `preview` (Vite + React + TypeScript) |

**Modo local:** sem Supabase configurado, o app funciona só com `localStorage`
(escolha o administrador na tela inicial, sem senha). Serve para testar no
próprio computador, mas os dados ficam só naquele navegador e não são
compartilhados com os outros administradores.

**Modo Supabase (o recomendado para uso real):** com as variáveis configuradas,
o login passa a ser por e-mail/senha do Supabase Auth e só os 3 e-mails acima
entram. Os dados ficam no banco Postgres e aparecem em qualquer aparelho.

---

## Passo a passo para colocar em uso

### 1. Contas que o Diego precisa criar (gratuitas)

1. **GitHub** — https://github.com — conta gratuita. Serve para guardar o código
   e ligar com a Vercel.
2. **Supabase** — https://supabase.com — conta gratuita (pode entrar com o
   Google/GitHub). É o banco de dados + login.
3. **Vercel** — https://vercel.com — conta gratuita (pode entrar com o GitHub).
   É a hospedagem do site.

Nenhuma delas cobra no plano gratuito para o volume da KARATE DIEGO SANTOS (~100 alunos).

### 2. Criar o projeto no Supabase

1. No Supabase, clique em **New project**, dê o nome `karate-diego-santos`, escolha uma senha
   forte para o banco e anote-a (não é a senha de login dos administradores).
2. Aguarde o projeto ficar pronto.
3. Vá em **SQL Editor → New query**, cole todo o conteúdo de
   `supabase/schema.sql` e clique em **Run**. Tem que aparecer “Success”.
4. Copie as credenciais em **Project Settings → API**:
   - **Project URL** → vai para `VITE_SUPABASE_URL`
   - **anon public key** → vai para `VITE_SUPABASE_ANON_KEY`
   - ⚠️ Nunca use a `service_role` key no site — ela dá acesso total e não
     pode ir para o frontend.

### 3. Criar os 3 usuários administradores no Supabase

Em **Authentication → Users → Add user**, crie um por vez:

| E-mail | Senha |
|---|---|
| diegoqjim@gmail.com | crie uma senha forte e anote |
| digovysk@gmail.com | crie uma senha forte e anote |
| digovysk@hotmail.com | crie uma senha forte e anote |

Marque **Auto Confirm User** em cada um (ou confirme pelo e-mail que o
Supabase enviar). Avise cada administrador da senha dele por WhatsApp —
não compartilhe senhas por aqui.

> Se um administrador sair no futuro: apague o usuário em Authentication
> e retire o e-mail da lista `ADMIN_EMAILS` em `src/types.ts`, depois faça
> novo deploy.

### 4. Subir o código para o GitHub

```bash
cd karate-diego-santos-deploy
git init
git add .
git commit -m "KARATE DIEGO SANTOS v1 - gestão da escola de karatê"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/karate-diego-santos.git
git push -u origin main
```

Troque `SEU-USUARIO` pelo nome de usuário do GitHub do Diego.

### 5. Publicar na Vercel

1. Na Vercel, clique em **Add New → Project** e escolha o repositório `karate-diego-santos`.
2. Em **Environment Variables**, adicione:
   - `VITE_SUPABASE_URL` = a Project URL copiada no passo 2
   - `VITE_SUPABASE_ANON_KEY` = a anon key copiada no passo 2
3. Clique em **Deploy** e aguarde. A Vercel vai mostrar um link, por exemplo
   `https://karate-diego-santos.vercel.app`.
4. Envie esse link para os outros dois administradores. Cada um entra com
   o próprio e-mail e senha criados no passo 3.

### 6. Testar antes de cadastrar os alunos de verdade

1. Abra o link, entre com o e-mail do Diego e crie uma turma de teste.
2. Cadastre um aluno de teste (foto, CPF/RG, responsável, faixa).
3. Gere a mensalidade do mês, faça uma chamada e crie uma convocação de teste.
4. Apague os dados de teste e comece o cadastro real, na mão, aluno por aluno.

---

## Testar no computador (sem publicar)

```bash
cd karate-diego-santos-deploy
npm install
npm run dev
```

Abra http://localhost:5173. Sem `.env`, o app abre em modo local.
Para testar com Supabase localmente, copie `.env.example` para `.env` e
preencha as duas variáveis, depois rode `npm run dev` de novo.

Para conferir se o build de produção passa:

```bash
npm run build
npm run preview
```

## Funcionalidades

- **Início:** totais, barra de estatísticas, alunos por faixa,
  convocados/confirmados/aguardando, busca por nome, responsável, WhatsApp, CPF ou RG.
- **Turmas:** nome, dias, horários, sensei e capacidade.
- **Professores:** nome, telefone, WhatsApp, e-mail, graduação atual (kyu preenche a faixa sozinho) e histórico de graduações, com papel Professor ou Estagiário.
- **Alunos:** foto (câmera dentro do app, câmera do celular ou galeria), CPF e
  RG digitados (com máscara) + foto/PDF do documento, endereço, telefone e
  WhatsApp separados, dois responsáveis, graduação atual (kyu preenche a faixa
  sozinho) e histórico de graduações com data.
- **Presença:** chamada por turma e data.
- **Pagamentos:** geração de mensalidades do mês em lote, status
  pago/pendente/atrasado, cobrança por WhatsApp (`wa.me`, abre o WhatsApp no
  número do responsável ou do aluno, com mensagem pronta) e por e-mail
  (`mailto`, abre o app de e-mail). **Exame de faixa:** valor total, à vista
  ou 2x–12x, prévia parcela a parcela com valor e vencimento, barra de progresso.
- **Convocações:** aluno, faixa/kyu, data, horário, local, imagem do convite
  (upload da galeria ou câmera do celular, aparece na prévia e na convocação
  salva; o link do WhatsApp não anexa a imagem — depois que o WhatsApp abrir,
  anexe a imagem na conversa), prévia do convite,
  envio pelo WhatsApp (abre o `wa.me` — não envia sozinho; é preciso tocar em
  enviar no WhatsApp), registro de “convite enviado”, confirmação de presença
  (Aguardando / Confirmado / Não vai + quem confirmou e como).
- **Aniversariantes do mês:** no Início e na aba Alunos, lista os alunos que
  fazem aniversário no mês atual (nome, graduação, turma e data do aniversário
  dia/mês, ordenados pelo dia). Alunos sem data de nascimento não aparecem.

> O envio por WhatsApp/e-mail abre o aplicativo com a mensagem pronta. O envio
> automático, sem abrir o WhatsApp, só existe com a API oficial do WhatsApp
> Business (conta Meta, número business, templates aprovados e custo por
> conversa) — não está incluído neste pacote.

## Backup

- **Supabase:** o banco fica na nuvem. Em **Database → Backups** dá para ver os
  backups do plano. Para uma cópia extra, exporte as tabelas em
  **Table Editor → … → Export** (CSV) e guarde no Google Drive do Diego.
- **Modo local:** não há backup automático — os dados ficam só no navegador.

> **Atualização do banco:** depois de publicar esta versão, rode o
> `supabase/schema.sql` mais uma vez no SQL Editor (é seguro repetir: usa
> `IF NOT EXISTS` e a migração é idempotente). Isso cria a coluna
> `pago_em` em `parcelas_exame`, sem a qual a data do pagamento da parcela
> não é salva no banco e o "Recebido no mês" não aparece em outro aparelho.
> No app, ao entrar, os dados do Supabase são baixados e mesclados com o
> local; o botão **Recarregar dados do Supabase** faz isso manualmente.
> "Recebido no mês" soma o que foi pago neste mês (pela data do pagamento);
> lançar um exame sem marcar a parcela como paga conta em **A receber**,
> não em recebido.

## O que ainda falta para o uso real

- [ ] Criar as contas GitHub, Supabase e Vercel (passo 1).
- [ ] Rodar `supabase/schema.sql` e criar os 3 usuários (passos 2 e 3).
- [ ] Subir o código e publicar na Vercel com as variáveis de ambiente (passos 4 e 5).
- [ ] Testar com uma turma e um aluno de teste e apagar os testes (passo 6).
- [ ] Cadastrar as turmas e os ~100 alunos na mão.
- [ ] (Opcional, depois) envio automático por WhatsApp Business API e
      importação em lote de alunos por planilha — não estão neste pacote.
