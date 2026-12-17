import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  ADMIN_EMAILS,
  ORDEM_FAIXAS,
  faixaDeKyu,
  type Aluno,
  type Campeonato,
  type ContaDiversa,
  type Convocacao,
  type DB,
  type EtapaCampeonato,
  type ExameFaixa,
  type Graduacao,
  type Mensalidade,
  type PapelUsuario,
  type Professor,
  type Responsavel,
  type ResultadoCampeonato,
  type TipoCampeonato,
  type Turma,
  type UsuarioRegistrado,
} from './types'
import {
  baixarBackup,
  criarClienteAuthIsolado,
  fileToDataUrl,
  formatarBRL,
  hojeISO,
  isDbVazio,
  isSupabaseConfigured,
  isUuid,
  limparExclusoesPendentes,
  loadLocal,
  mailtoLink,
  mascaraCPF,
  mascaraRG,
  mascaraTelefone,
  mergeDBs,
  registrarExclusoes,
  saveLocal,
  somenteDigitos,
  supabase,
  syncFromSupabase,
  syncToSupabase,
  uid,
  validarBackupJSON,
  waLink,
} from './store'

type Tab = 'inicio' | 'turmas' | 'alunos' | 'professores' | 'presenca' | 'pagamentos' | 'convocacoes' | 'campeonatos' | 'usuarios'

const emptyResp = (): Responsavel => ({ nome: '', parentesco: '', telefone: '', whatsapp: '', email: '' })
const emptyAluno = (): Aluno => ({
  id: uid(), nome: '', dataNascimento: '', telefone: '', whatsapp: '', email: '',
  endereco: '', cidade: '', cep: '', cpfNumero: '', rgNumero: '',
  responsavel1: emptyResp(), responsavel2: emptyResp(), turmaId: '',
  kyuAtual: '8º Kyu', faixaAtual: 'Branca', dataGraduacaoAtual: hojeISO(),
  graduacoes: [], mensalidadeValor: 150, ativo: true, criadoEm: hojeISO(),
})

const emptyProfessor = (): Professor => ({
  id: uid(), nome: '', telefone: '', whatsapp: '', email: '',
  kyuAtual: '8º Kyu', faixaAtual: 'Branca', dataGraduacaoAtual: hojeISO(),
  graduacoes: [], papel: 'Professor', ativo: true, criadoEm: hojeISO(),
})

const emptyContaDiversa = (): ContaDiversa => ({
  id: uid(), descricao: '', tipo: 'despesa', valor: 0, vencimento: hojeISO(),
  status: 'pendente', observacao: '',
})

/** Data ISO (YYYY-MM-DD) → DD/MM/AAAA; vazio vira "—". */
const dataBR = (iso?: string) => (iso ? iso.split('-').reverse().join('/') : '—')

/** Impressão: monta a área de impressão e chama window.print().
 * O CSS (@media print em index.css) esconde o resto da página. */
function useImpressao() {
  const [imprimindo, setImprimindo] = useState(false)
  const imprimir = () => setImprimindo(true)
  useEffect(() => {
    if (!imprimindo) return
    const t = setTimeout(() => window.print(), 150)
    const fim = () => setImprimindo(false)
    window.addEventListener('afterprint', fim)
    return () => { clearTimeout(t); window.removeEventListener('afterprint', fim) }
  }, [imprimindo])
  return { imprimindo, imprimir }
}

/** Área que só aparece na impressão (na tela fica escondida). */
function AreaImpressao({ children }: { children: ReactNode }) {
  return <div className="area-impressao">{children}</div>
}

/* Cor de cada faixa, para o gráfico "Alunos por faixa" (visual do protótipo). */
const FAIXA_CORES: Record<string, string> = {
  Branca: '#f5f5f5',
  'Branca ponta amarela': '#f2e394',
  Amarela: '#ffd400',
  Vermelha: '#e10600',
  Laranja: '#ff7a00',
  Verde: '#1fae4e',
  Roxa: '#8b3fd9',
  Marrom: '#7a4a21',
  Preta: '#000000',
}

function CameraModal({ onCapture, onClose }: { onCapture: (d: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  useEffect(() => {
    let stream: MediaStream | null = null
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: facing } })
      .then((s) => { stream = s; if (videoRef.current) videoRef.current.srcObject = s })
      .catch(() => setError('Não foi possível abrir a câmera neste navegador/aparelho. Use “Câmera do celular” ou a galeria.'))
    return () => { stream?.getTracks().forEach((t) => t.stop()) }
  }, [facing])
  const capturar = () => {
    const v = videoRef.current; if (!v) return
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight
    c.getContext('2d')?.drawImage(v, 0, 0)
    onCapture(c.toDataURL('image/jpeg', 0.85)); onClose()
  }
  return (
    <div className="modal"><div>
      <h2>Tirar foto com a câmera</h2>
      {error ? <p>{error}</p> : <video ref={videoRef} autoPlay playsInline muted />}
      <div className="row">
        <button className="btn" onClick={capturar}>Capturar</button>
        <button className="btn dark" onClick={() => setFacing(facing === 'environment' ? 'user' : 'environment')}>Trocar câmera</button>
        <button className="btn ghost" onClick={onClose}>Fechar</button>
      </div>
    </div></div>
  )
}

export default function App() {
  const [db, setDb] = useState<DB>(() => loadLocal())
  const [tab, setTab] = useState<Tab>('inicio')
  const [busca, setBusca] = useState('')
  const [mostrarBusca, setMostrarBusca] = useState(false)
  const [abrirAlunoId, setAbrirAlunoId] = useState<string | null>(null)
  const [user, setUser] = useState<string>(() => localStorage.getItem('karate-diego-santos-user') || '')
  const [supaUser, setSupaUser] = useState<string>('')
  // Papel do usuário logado, vindo do user_metadata da sessão
  // (definido ao criar o usuário na aba Usuários). Quem não tem papel
  // definido é Administrador (os 3 admins iniciais não perdem acesso).
  const [papelSessao, setPapelSessao] = useState<string | null>(null)
  const [loginEmail, setLoginEmail] = useState('')
  const [loginSenha, setLoginSenha] = useState('')
  const [loginMsg, setLoginMsg] = useState('')
  const [syncMsg, setSyncMsg] = useState('')
  const jaBaixouRef = useRef(false)
  const backupInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { saveLocal(db); syncToSupabase(db) }, [db])
  useEffect(() => {
    if (!supabase) return
    const aplicarSessao = (email: string, papel?: string | null) => {
      setSupaUser(email)
      setPapelSessao(papel ?? null)
    }
    supabase.auth.getSession().then(({ data }) => aplicarSessao(data.session?.user.email ?? '', (data.session?.user.user_metadata as { papel?: string } | undefined)?.papel))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => aplicarSessao(s?.user.email ?? '', (s?.user.user_metadata as { papel?: string } | undefined)?.papel))
    return () => sub.subscription.unsubscribe()
  }, [])

  // Download do Supabase ao entrar: sem ele, num aparelho novo (ou após
  // limpar o cache) o app começava vazio e o "Recebido no mês" zerava,
  // mesmo com os dados no banco. Mescla sem apagar o que só existe no local.
  useEffect(() => {
    if (!supaUser || jaBaixouRef.current) return
    jaBaixouRef.current = true
    syncFromSupabase().then((remoto) => {
      if (!remoto) return
      setDb((atual) => {
        if (isDbVazio(atual)) {
          if (!isDbVazio(remoto)) setSyncMsg('Dados carregados do Supabase.')
          return isDbVazio(remoto) ? atual : mergeDBs(atual, remoto)
        }
        const mesclado = mergeDBs(atual, remoto)
        return mesclado
      })
    })
  }, [supaUser])

  const recarregarDoSupabase = async () => {
    setSyncMsg('Carregando dados do Supabase…')
    const remoto = await syncFromSupabase()
    if (!remoto) { setSyncMsg('Não foi possível carregar do Supabase.'); return }
    setDb((atual) => mergeDBs(atual, remoto))
    setSyncMsg(isDbVazio(remoto) ? 'Supabase sem dados para carregar.' : 'Dados atualizados do Supabase.')
  }

  // Backup: baixa TODOS os dados num arquivo JSON (inclui fotos e
  // documentos). Guardar esse arquivo fora do sistema é o backup.
  const fazerBackup = () => {
    baixarBackup(db)
    setSyncMsg('Backup baixado. Guarde o arquivo num lugar seguro (pendrive, Google Drive ou e-mail).')
  }

  // Restaurar: lê um backup, valida e devolve os dados ao app. A
  // sincronização automática que já existe envia tudo ao Supabase.
  const restaurarBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return
    const texto = await arquivo.text()
    const restaurado = validarBackupJSON(texto)
    if (!restaurado) { setSyncMsg('Arquivo inválido: escolha um backup gerado por este sistema.'); return }
    const nAlunos = restaurado.alunos.length
    const ok = window.confirm(
      `Restaurar o backup de ${arquivo.name}?\n\nO backup tem ${nAlunos} ${nAlunos === 1 ? 'aluno' : 'alunos'}. Os dados atuais serão substituídos pelo conteúdo do backup e enviados ao Supabase. Registros criados depois do backup não são apagados.`,
    )
    if (!ok) return
    limparExclusoesPendentes()
    setDb(restaurado)
    setSyncMsg('Backup restaurado. Os dados foram enviados ao Supabase.')
  }

  const update = (fn: (d: DB) => DB) => setDb((prev) => fn(structuredClone(prev)))
  const alunosAtivos = db.alunos.filter((a) => a.ativo)
  const hoje = hojeISO()
  const mesAtual = hoje.slice(0, 7)
  const presentesHoje = db.presencas.filter((p) => p.data === hoje && p.presente).length
  const mensPendentes = db.mensalidades.filter((m) => m.status !== 'pago')
  // "Recebido no mês" = o que foi PAGO neste mês, pela data do pagamento.
  // Antes: mensalidade só contava se a competência fosse o mês atual
  // (pagou em dezembro uma mensalidade de novembro? não contava) e parcela
  // de exame contava sempre que estivesse paga, sem filtro de mês.
  // Lançar um exame sem marcar a parcela como paga NÃO conta aqui — vai
  // para "A receber" abaixo.
  const recebidoMes =
    db.mensalidades
      .filter((m) => m.status === 'pago' && (m.pagoEm ? m.pagoEm.slice(0, 7) === mesAtual : m.competencia === mesAtual))
      .reduce((s, m) => s + m.valor, 0) +
    db.exames.flatMap((e) =>
      e.parcelasDetalhe.map((p) => ({ p, e })),
    ).filter(({ p, e }) => p.status === 'pago' && (p.pagoEm ? p.pagoEm.slice(0, 7) === mesAtual : e.primeiroVencimento.slice(0, 7) === mesAtual))
      .reduce((s, { p }) => s + p.valor, 0)
  // "A receber" = tudo que ainda não foi pago (mensalidades + parcelas de
  // exame), para não confundir com o que já entrou no mês.
  const aReceber =
    mensPendentes.reduce((s, m) => s + m.valor, 0) +
    db.exames.flatMap((e) => e.parcelasDetalhe).filter((p) => p.status !== 'pago').reduce((s, p) => s + p.valor, 0)
  const convocados = db.convocacoes
  const convocadosConfirmados = convocados.filter((c) => c.statusConfirmacao === 'confirmado').length
  const convocadosAguardando = convocados.filter((c) => c.statusConfirmacao === 'aguardando').length

  const buscaNorm = busca.toLowerCase()
  const buscaDigitos = somenteDigitos(busca)
  // A busca (início e aba Alunos) encontra TODOS os alunos, inclusive os
  // inativos — inativar um aluno não o esconde da lista, só marca "Inativo".
  const alunosFiltrados = db.alunos.filter((a) =>
    !buscaNorm ||
    a.nome.toLowerCase().includes(buscaNorm) ||
    a.responsavel1.nome.toLowerCase().includes(buscaNorm) ||
    (buscaDigitos !== '' && somenteDigitos(a.whatsapp).includes(buscaDigitos)) ||
    (buscaDigitos !== '' && somenteDigitos(a.cpfNumero).includes(buscaDigitos)) ||
    (buscaDigitos !== '' && somenteDigitos(a.rgNumero).includes(buscaDigitos)),
  )

  const usuarioAtual = supaUser || user
  // Papel do usuário logado: primeiro o user_metadata da sessão; se não
  // houver (admins antigos), o registro local por e-mail; sem papel
  // definido, é Administrador — os 3 admins iniciais não perdem acesso.
  const papelAtual: PapelUsuario =
    papelSessao === 'Administrador' || papelSessao === 'Usuário comum'
      ? papelSessao
      : (db.usuariosRegistrados.find((u) => u.email.toLowerCase() === usuarioAtual.toLowerCase())?.papel ?? 'Administrador')
  // Usuário comum não vê o Financeiro: se cair na aba, volta ao Início.
  // IMPORTANTE: este useEffect tem que ficar ANTES dos retornos de login
  // abaixo — hook depois de return quebra a ordem dos hooks e o React
  // derruba o app com erro #310 ("Rendered more hooks than during the
  // previous render"), deixando a tela preta depois do login.
  useEffect(() => {
    if (papelAtual !== 'Administrador' && tab === 'pagamentos') setTab('inicio')
  }, [papelAtual, tab])

  // ---------- Auth ----------
  if (isSupabaseConfigured && !supaUser) {
    return (
      <div className="container"><div className="card" style={{ maxWidth: 480, margin: '40px auto' }}>
        <img src="logo.jpg" className="logo-login" alt="Logo KARATE DIEGO SANTOS" />
        <h1>KARATE DIEGO SANTOS</h1><p><strong>Escola de Karatê</strong></p>
        <p>Entrar com e-mail e senha. Somente usuários cadastrados têm acesso.</p>
        <label>E-mail</label>
        <input value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder="seu@email.com" />
        <label>Senha</label>
        <input type="password" value={loginSenha} onChange={(e) => setLoginSenha(e.target.value)} />
        {loginMsg && <p>{loginMsg}</p>}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={async () => {
            const emailNorm = loginEmail.trim().toLowerCase()
            // Só entra quem é administrador inicial ou usuário registrado
            // (aba Usuários). Num aparelho novo o registro local está vazio,
            // então confere também direto no Supabase antes de entrar.
            let permitido = ADMIN_EMAILS.includes(emailNorm) ||
              db.usuariosRegistrados.some((u) => u.email.toLowerCase() === emailNorm)
            if (!permitido && supabase) {
              const { data } = await supabase.from('usuarios_registrados').select('email')
              permitido = (data ?? []).some((r) => String((r as { email: string }).email).toLowerCase() === emailNorm)
            }
            if (!permitido) { setLoginMsg('Este e-mail não é um usuário do KARATE DIEGO SANTOS. Peça a um administrador para criar seu acesso na aba Usuários.'); return }
            const { error } = await supabase!.auth.signInWithPassword({ email: loginEmail.trim(), password: loginSenha })
            if (!error) { setLoginMsg(''); return }
            const msg = error.message.includes('Invalid login credentials')
              ? 'E-mail ou senha incorretos.'
              : error.message.includes('Email not confirmed')
                ? 'Confirme o e-mail enviado antes do primeiro acesso.'
                : `Não foi possível entrar: ${error.message}`
            setLoginMsg(msg)
          }}>Entrar</button>
        </div>
        <p style={{ fontSize: 13 }}>Primeiro acesso: um administrador pode criar novos usuários na aba Usuários, depois de entrar.</p>
      </div></div>
    )
  }
  if (!isSupabaseConfigured && !user) {
    return (
      <div className="container"><div className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
        <img src="logo.jpg" className="logo-login" alt="Logo KARATE DIEGO SANTOS" />
        <h1>KARATE DIEGO SANTOS</h1><p><strong>Escola de Karatê</strong></p>
        <div className="banner">Modo local (sem Supabase configurado). Os dados ficam neste navegador. Para uso por 3 administradores em vários aparelhos, configure o Supabase conforme o README.</div>
        <label>Quem está usando? (modo local, sem senha)</label>
        <select value="" onChange={(e) => { setUser(e.target.value); localStorage.setItem('karate-diego-santos-user', e.target.value) }}>
          <option value="">Escolher administrador…</option>
          {ADMIN_EMAILS.map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
      </div></div>
    )
  }
  return (
    <div>
      <div className="topbar">
        <span className="topbar-brand"><img src="logo.jpg" className="logo-topbar" alt="Logo KARATE DIEGO SANTOS" /><strong>KARATE DIEGO SANTOS</strong></span>
        <span style={{ fontSize: 13 }}>{usuarioAtual} · {papelAtual} · <button className="btn small ghost" onClick={async () => {
          if (supabase) await supabase.auth.signOut()
          localStorage.removeItem('karate-diego-santos-user'); setUser(''); setSupaUser(''); setPapelSessao(null)
        }}>Sair</button></span>
      </div>

      <div className="hero">
        <div className="hero-inner">
        <div className="hero-top">
        <div className="hero-text">
        <p className="hero-eyebrow">KARATE DIEGO SANTOS</p>
        <h1>Alunos <span>e turmas</span></h1>
        <p className="hero-sub">Busque um aluno por nome, responsável, WhatsApp, CPF ou RG.</p>
        <div className="hero-search-wrap">
          <input className="hero-search" value={busca} onChange={(e) => { setBusca(e.target.value); setMostrarBusca(true) }} onFocus={() => setMostrarBusca(true)} onBlur={() => setTimeout(() => setMostrarBusca(false), 200)} placeholder="Buscar aluno…" />
          {mostrarBusca && busca.trim() && (
            <div className="busca-resultados">
              {alunosFiltrados.length === 0 && <div className="busca-vazio">Nenhum aluno encontrado para “{busca.trim()}”.</div>}
              {alunosFiltrados.slice(0, 8).map((a) => (
                <button key={a.id} type="button" className="busca-item" onMouseDown={(e) => { e.preventDefault(); setAbrirAlunoId(a.id); setTab('alunos'); setMostrarBusca(false); window.scrollTo({ top: 0 }) }}>
                  <strong>{a.nome} {!a.ativo && <span className="badge inativo">Inativo</span>}</strong>
                  <span>{a.kyuAtual} · Faixa {a.faixaAtual}{db.turmas.find((t) => t.id === a.turmaId) ? ` · ${db.turmas.find((t) => t.id === a.turmaId)!.nome}` : ''}{a.whatsapp ? ` · ${a.whatsapp}` : ''}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        </div>
        <img src="logo.jpg" className="logo-hero" alt="Logo KARATE DIEGO SANTOS" />
        </div>
        <div className="grid stats-bar">
          <div className="stat"><span>Alunos ativos</span><b>{alunosAtivos.length}</b></div>
          <div className="stat"><span>Turmas</span><b>{db.turmas.length}</b></div>
          <div className="stat"><span>Presentes hoje</span><b>{presentesHoje}</b></div>
          <div className="stat"><span>Mensalidades pendentes</span><b>{mensPendentes.length}</b></div>
          {papelAtual === 'Administrador' && (
            <>
              <div className="stat stat-money"><span>Recebido no mês</span><b>{formatarBRL(recebidoMes)}</b></div>
              <div className="stat stat-money"><span>A receber</span><b>{formatarBRL(aReceber)}</b></div>
            </>
          )}
          <div className="stat"><span>Convocados p/ exame</span><b>{convocados.length}</b><span className="stat-sub">{convocadosConfirmados} confirmados · {convocadosAguardando} aguardando</span></div>
        </div>
        </div>
      </div>

      <div className="nav">
        {([['inicio', 'Início'], ['turmas', 'Turmas'], ['alunos', 'Alunos'], ['professores', 'Professores'], ['presenca', 'Presença'], ['pagamentos', 'Pagamentos'], ['convocacoes', 'Convocações'], ['campeonatos', 'Campeonatos'], ['usuarios', 'Usuários']] as [Tab, string][])
          // Usuário comum não vê o Financeiro (aba Pagamentos).
          .filter(([k]) => papelAtual === 'Administrador' || k !== 'pagamentos')
          .map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      <div className="container">
        {!isSupabaseConfigured && <div className="banner">Modo local: dados salvos neste navegador. Configure o Supabase (ver README) para sincronizar entre aparelhos e liberar os 3 administradores.</div>}
        {isSupabaseConfigured && (
          <div className="row" style={{ marginBottom: 12 }}>
            <button className="btn small dark" onClick={recarregarDoSupabase}>Recarregar dados do Supabase</button>
            <button className="btn small dark" onClick={fazerBackup}>Fazer backup (baixar dados)</button>
            <button className="btn small dark" onClick={() => backupInputRef.current?.click()}>Restaurar backup</button>
            <input ref={backupInputRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={restaurarBackup} />
            {syncMsg && <span style={{ fontSize: 13 }}>{syncMsg}</span>}
          </div>
        )}

        {tab === 'inicio' && (
          <>
            <div className="home-grid">
            <div className="card"><h2>Alunos por faixa</h2>
              <div className="grid faixa-grid">{ORDEM_FAIXAS.map((k) => {
                const n = alunosAtivos.filter((a) => a.faixaAtual === k.faixa).length
                return <div key={k.kyu} className="faixa-item"><strong><span className="faixa-dot" style={{ background: FAIXA_CORES[k.faixa] ?? '#888' }} />{k.kyu} — {k.faixa}</strong><div className="progress"><i style={{ width: `${alunosAtivos.length ? (n / alunosAtivos.length) * 100 : 0}%`, background: FAIXA_CORES[k.faixa] ?? '#e10600' }} /></div><span className="faixa-count">{n} {n === 1 ? 'aluno' : 'alunos'}</span></div>
              })}</div>
            </div>
            <div className="card"><h2>Convocados para exame</h2>
              <p><strong>{convocados.length}</strong> convocados · <strong>{convocadosConfirmados}</strong> confirmados · <strong>{convocadosAguardando}</strong> aguardando</p>
              <button className="btn" onClick={() => setTab('convocacoes')}>Ver convocações</button>
            </div>
            </div>
            <div style={{ height: 20 }} />
            <AniversariantesCard db={db} />
          </>
        )}

        {tab === 'turmas' && <TurmasTab db={db} update={update} />}
        {tab === 'alunos' && <AlunosTab db={db} update={update} filtrados={alunosFiltrados} abrirAlunoId={abrirAlunoId} onAbrirAluno={() => setAbrirAlunoId(null)} />}
        {tab === 'professores' && <ProfessoresTab db={db} update={update} />}
        {tab === 'presenca' && <PresencaTab db={db} update={update} />}
        {tab === 'pagamentos' && papelAtual === 'Administrador' && <PagamentosTab db={db} update={update} />}
        {tab === 'convocacoes' && <ConvocacoesTab db={db} update={update} />}
        {tab === 'campeonatos' && <CampeonatosTab db={db} update={update} />}
        {tab === 'usuarios' && <UsuariosTab db={db} update={update} usuarioAtual={usuarioAtual} />}
      </div>
    </div>
  )
}

/** Aniversariantes do mês: só nome, graduação, turma e data do aniversário.
 * Filtra alunos ativos com data de nascimento no mês atual, ordenados pelo
 * dia do mês. Alunos sem data de nascimento não aparecem. */
function AniversariantesCard({ db }: { db: DB }) {
  const mesAtual = hojeISO().slice(5, 7)
  const aniversariantes = db.alunos
    .filter((a) => a.ativo && a.dataNascimento && a.dataNascimento.slice(5, 7) === mesAtual)
    .sort((x, y) => Number(x.dataNascimento.slice(8, 10)) - Number(y.dataNascimento.slice(8, 10)))
  const nomeMes = new Date().toLocaleString('pt-BR', { month: 'long' })
  return (
    <div className="card"><h2>Aniversariantes do mês — {nomeMes}</h2>
      {aniversariantes.length ? (
        <table><thead><tr><th>Aluno</th><th>Graduação</th><th>Turma</th><th>Aniversário</th></tr></thead>
        <tbody>{aniversariantes.map((a) => (
          <tr key={a.id}>
            <td>{a.nome}</td>
            <td>{a.kyuAtual} · Faixa {a.faixaAtual}</td>
            <td>{db.turmas.find((t) => t.id === a.turmaId)?.nome || '—'}</td>
            <td>{a.dataNascimento.slice(8, 10)}/{a.dataNascimento.slice(5, 7)}</td>
          </tr>
        ))}</tbody></table>
      ) : (
        <p>Nenhum aniversariante neste mês.</p>
      )}
    </div>
  )
}

function TurmasTab({ db, update }: { db: DB; update: (fn: (d: DB) => DB) => void }) {
  const [nome, setNome] = useState(''); const [dias, setDias] = useState('Segunda e Quarta')
  const [ini, setIni] = useState('19:00'); const [fim, setFim] = useState('20:00')
  const [sensei, setSensei] = useState(''); const [cap, setCap] = useState(30)
  return (
    <div className="card"><h2>Turmas</h2>
      <label>Nome da turma</label><input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Infantil — 18h" />
      <label>Dias</label><input value={dias} onChange={(e) => setDias(e.target.value)} />
      <div className="row"><div style={{ flex: 1 }}><label>Início</label><input type="time" value={ini} onChange={(e) => setIni(e.target.value)} /></div>
      <div style={{ flex: 1 }}><label>Fim</label><input type="time" value={fim} onChange={(e) => setFim(e.target.value)} /></div></div>
      <label>Sensei</label><input value={sensei} onChange={(e) => setSensei(e.target.value)} />
      <label>Capacidade</label><input type="number" value={cap} onChange={(e) => setCap(Number(e.target.value))} />
      <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={() => {
        if (!nome.trim()) return alert('Informe o nome da turma.')
        update((d) => { d.turmas.push({ id: uid(), nome, dias, horarioInicio: ini, horarioFim: fim, sensei, capacidade: cap }); return d })
        setNome(''); setSensei('')
      }}>Adicionar turma</button></div>
      <table style={{ marginTop: 16 }}><thead><tr><th>Turma</th><th>Dias</th><th>Horário</th><th>Sensei</th><th>Alunos</th><th></th></tr></thead>
      <tbody>{db.turmas.map((t) => (
        <tr key={t.id}><td>{t.nome}</td><td>{t.dias}</td><td>{t.horarioInicio}–{t.horarioFim}</td><td>{t.sensei}</td>
        <td>{db.alunos.filter((a) => a.turmaId === t.id && a.ativo).length}/{t.capacidade}</td>
        <td><button className="btn small ghost" onClick={() => update((d) => { d.turmas = d.turmas.filter((x) => x.id !== t.id); return d })}>Excluir</button></td></tr>
      ))}</tbody></table>
      {!db.turmas.length && <p>Nenhuma turma ainda. Crie a primeira acima.</p>}
    </div>
  )
}

function ProfessoresTab({ db, update }: { db: DB; update: (fn: (d: DB) => DB) => void }) {
  const [form, setForm] = useState<Professor | null>(null)
  const [detalhe, setDetalhe] = useState<Professor | null>(null)
  const [novaGradData, setNovaGradData] = useState(hojeISO())
  const set = (patch: Partial<Professor>) => setForm((f) => (f ? { ...f, ...patch } : f))
  const salvar = () => {
    if (!form || !form.nome.trim()) return alert('Informe o nome do professor.')
    update((d) => {
      const i = d.professores.findIndex((p) => p.id === form.id)
      if (i >= 0) d.professores[i] = form; else d.professores.push(form)
      return d
    })
    setForm(null); alert('Professor salvo.')
  }
  return (
    <div>
      <div className="card"><div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Professores ({db.professores.length})</h2>
        <button className="btn" onClick={() => { setDetalhe(null); setForm(emptyProfessor()) }}>+ Adicionar professor</button>
      </div>
      <table><thead><tr><th>Nome</th><th>Papel</th><th>Graduação</th><th>WhatsApp</th><th></th></tr></thead>
      <tbody>{db.professores.map((p) => (
        <tr key={p.id}>
          <td>{p.nome}</td>
          <td>{p.papel}</td>
          <td>{p.kyuAtual} · Faixa {p.faixaAtual}</td>
          <td>{p.whatsapp}</td>
          <td><div className="row">
            <button className="btn small" onClick={() => setDetalhe(p)}>Ver</button>
            <button className="btn small dark" onClick={() => { setDetalhe(null); setForm(structuredClone(p)) }}>Editar</button>
            <a className="btn small" style={{ textDecoration: 'none' }} target="_blank" rel="noreferrer" href={waLink(p.whatsapp, `Olá! Aqui é do KARATE DIEGO SANTOS.`)}>WhatsApp</a>
            <button className="btn small ghost" onClick={() => { if (confirm(`Excluir ${p.nome}?`)) update((d) => { d.professores = d.professores.filter((x) => x.id !== p.id); return d }) }}>Excluir</button>
          </div></td>
        </tr>
      ))}</tbody></table>
      {!db.professores.length && <p>Nenhum professor cadastrado. Toque em “Adicionar professor”.</p>}
      </div>

      {detalhe && (
        <div className="card"><h2>Ficha do professor</h2>
          <p><strong>{detalhe.nome}</strong> — {detalhe.papel}</p>
          <p>{detalhe.kyuAtual} · Faixa {detalhe.faixaAtual} · desde {detalhe.dataGraduacaoAtual}</p>
          <p><strong>Contato:</strong> {detalhe.telefone} / {detalhe.whatsapp} / {detalhe.email}</p>
          <h3>Histórico de graduações</h3>
          <ul>{detalhe.graduacoes.map((g) => <li key={g.id}>{g.kyu} · Faixa {g.faixa} — {g.data}</li>)}</ul>
          {!detalhe.graduacoes.length && <p>Sem histórico registrado.</p>}
          <button className="btn ghost" onClick={() => setDetalhe(null)}>Fechar</button>
        </div>
      )}

      {form && (
        <div className="card"><h2>{db.professores.some((p) => p.id === form.id) ? 'Editar professor' : 'Adicionar professor'}</h2>
          <label>Nome completo</label><input value={form.nome} onChange={(e) => set({ nome: e.target.value })} />
          <label>Papel</label>
          <select value={form.papel} onChange={(e) => set({ papel: e.target.value as Professor['papel'] })}>
            <option value="Professor">Professor</option>
            <option value="Estagiário">Estagiário</option>
          </select>
          <h3>Contato</h3>
          <label>Telefone de contato</label><input value={form.telefone} onChange={(e) => set({ telefone: mascaraTelefone(e.target.value) })} />
          <label>WhatsApp</label><input value={form.whatsapp} onChange={(e) => set({ whatsapp: mascaraTelefone(e.target.value) })} />
          <label>E-mail</label><input value={form.email} onChange={(e) => set({ email: e.target.value })} />

          <h3>Graduação atual</h3>
          <label>Kyu</label><select value={form.kyuAtual} onChange={(e) => set({ kyuAtual: e.target.value, faixaAtual: faixaDeKyu(e.target.value) })}>{ORDEM_FAIXAS.map((k) => <option key={k.kyu} value={k.kyu}>{k.kyu} — Faixa {k.faixa}</option>)}</select>
          <p>Faixa atual: <strong>{form.faixaAtual}</strong></p>
          <label>Data da graduação atual</label><input type="date" value={form.dataGraduacaoAtual} onChange={(e) => set({ dataGraduacaoAtual: e.target.value })} />
          <div className="row"><div style={{ flex: 1 }}><label>Adicionar graduação ao histórico (data)</label><input type="date" value={novaGradData} onChange={(e) => setNovaGradData(e.target.value)} /></div>
          <button className="btn dark" style={{ marginTop: 28 }} onClick={() => {
            const g: Graduacao = { id: uid(), kyu: form.kyuAtual, faixa: form.faixaAtual, data: novaGradData }
            set({ graduacoes: [...form.graduacoes, g] })
          }}>+ Registrar graduação</button></div>
          <ul>{form.graduacoes.map((g) => <li key={g.id}>{g.kyu} · Faixa {g.faixa} — {g.data}</li>)}</ul>

          <div className="row" style={{ marginTop: 16 }}>
            <button className="btn" onClick={salvar}>Salvar professor</button>
            <button className="btn ghost" onClick={() => setForm(null)}>Cancelar</button>
            <label><input type="checkbox" checked={form.ativo} onChange={(e) => set({ ativo: e.target.checked })} /> Ativo</label>
          </div>
        </div>
      )}
    </div>
  )
}

function AlunosTab({ db, update, filtrados, abrirAlunoId, onAbrirAluno }: { db: DB; update: (fn: (d: DB) => DB) => void; filtrados: Aluno[]; abrirAlunoId?: string | null; onAbrirAluno?: () => void }) {
  const [form, setForm] = useState<Aluno | null>(null)
  const [detalhe, setDetalhe] = useState<Aluno | null>(null)
  // Aberto pela busca rápida do início: mostra a ficha do aluno escolhido.
  useEffect(() => {
    if (!abrirAlunoId) return
    const a = db.alunos.find((x) => x.id === abrirAlunoId)
    if (a) setDetalhe(a)
    onAbrirAluno?.()
  }, [abrirAlunoId])
  const [showCamera, setShowCamera] = useState(false)
  const [cameraDoc, setCameraDoc] = useState<'foto' | 'cpf' | 'rg' | null>(null)
  const [novaGradData, setNovaGradData] = useState(hojeISO())
  // Alunos inativos NÃO somem da lista: ficam visíveis com o selo "Inativo".
  // O filtro padrão é "Todos"; "Ativos"/"Inativos" só restringem a exibição.
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'ativos' | 'inativos'>('todos')
  const { imprimindo, imprimir } = useImpressao()
  const totalAtivos = db.alunos.filter((a) => a.ativo).length
  const totalInativos = db.alunos.length - totalAtivos
  const lista = filtrados.filter((a) => filtroStatus === 'todos' || (filtroStatus === 'ativos' ? a.ativo : !a.ativo))
  const alternarAtivo = (a: Aluno) => update((d) => { const x = d.alunos.find((y) => y.id === a.id); if (x) x.ativo = !x.ativo; return d })
  const set = (patch: Partial<Aluno>) => setForm((f) => (f ? { ...f, ...patch } : f))
  const salvar = () => {
    if (!form || !form.nome.trim()) return alert('Informe o nome do aluno.')
    update((d) => {
      const i = d.alunos.findIndex((a) => a.id === form.id)
      if (i >= 0) d.alunos[i] = form; else d.alunos.push(form)
      return d
    })
    setForm(null); alert('Aluno salvo.')
  }
  const contato = (a: Aluno) => (a.responsavel1.whatsapp || a.responsavel1.telefone || a.whatsapp)
  const emailContato = (a: Aluno) => (a.responsavel1.email || a.email)
  return (
    <div>
      <AniversariantesCard db={db} />
      <div className="card"><div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Alunos ({lista.length})</h2>
        <div className="row">
          <button className="btn dark" onClick={imprimir}>Imprimir relatório de alunos</button>
          <button className="btn" onClick={() => { setDetalhe(null); setForm(emptyAluno()) }}>+ Adicionar aluno</button>
        </div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <label style={{ margin: 0 }}>Mostrar</label>
        <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value as typeof filtroStatus)} style={{ maxWidth: 260 }}>
          <option value="todos">Todos ({db.alunos.length})</option>
          <option value="ativos">Ativos ({totalAtivos})</option>
          <option value="inativos">Inativos ({totalInativos})</option>
        </select>
        <span style={{ fontSize: 13 }}>{totalInativos > 0 && `${totalInativos} ${totalInativos === 1 ? 'aluno inativo' : 'alunos inativos'} na lista.`} Alunos inativos não entram em presença, mensalidades, convocações ou aniversariantes, mas continuam aqui para reativar quando quiser.</span>
      </div>
      <table><thead><tr><th>Aluno</th><th>Faixa</th><th>Turma</th><th>WhatsApp</th><th></th></tr></thead>
      <tbody>{lista.map((a) => (
        <tr key={a.id} className={!a.ativo ? 'linha-inativa' : undefined}>
          <td>{a.fotoDataUrl && <img className="avatar" style={{ width: 36, height: 36, verticalAlign: 'middle', marginRight: 8 }} src={a.fotoDataUrl} alt="" />} {a.nome} {!a.ativo && <span className="badge inativo">Inativo</span>}</td>
          <td>{a.kyuAtual} · {a.faixaAtual}</td>
          <td>{db.turmas.find((t) => t.id === a.turmaId)?.nome || '—'}</td>
          <td>{a.whatsapp}</td>
          <td><div className="row">
            <button className="btn small" onClick={() => setDetalhe(a)}>Ver</button>
            <button className="btn small dark" onClick={() => { setDetalhe(null); setForm(structuredClone(a)) }}>Editar</button>
            <button className="btn small ghost" onClick={() => alternarAtivo(a)}>{a.ativo ? 'Inativar' : 'Reativar'}</button>
            <a className="btn small" style={{ textDecoration: 'none' }} target="_blank" rel="noreferrer" href={waLink(contato(a), `Olá! Aqui é do KARATE DIEGO SANTOS, sobre ${a.nome}.`)}>WhatsApp</a>
            <a className="btn small ghost" style={{ textDecoration: 'none' }} href={mailtoLink(emailContato(a), `KARATE DIEGO SANTOS - ${a.nome}`, `Olá! Aqui é do KARATE DIEGO SANTOS, sobre ${a.nome}.`)}>E-mail</a>
          </div></td>
        </tr>
      ))}</tbody></table>
      {!lista.length && <p>{filtroStatus === 'inativos' ? 'Nenhum aluno inativo.' : 'Nenhum aluno encontrado. Use a busca no topo ou cadastre o primeiro aluno.'}</p>}
      </div>

      {imprimindo && (
        <AreaImpressao>
          <h1>KARATE DIEGO SANTOS — Escola de Karatê</h1>
          <h2>Relatório de alunos — {dataBR(hojeISO())}</h2>
          <p>Total: {lista.length} · Ativos: {lista.filter((a) => a.ativo).length} · Inativos: {lista.filter((a) => !a.ativo).length}</p>
          <table><thead><tr><th>Nome</th><th>Faixa</th><th>Turma</th><th>Telefone/WhatsApp</th><th>Nascimento</th><th>Status</th></tr></thead>
          <tbody>{lista.map((a) => (
            <tr key={a.id}>
              <td>{a.nome}</td>
              <td>{a.kyuAtual} · {a.faixaAtual}</td>
              <td>{db.turmas.find((t) => t.id === a.turmaId)?.nome || '—'}</td>
              <td>{a.whatsapp || a.telefone || '—'}</td>
              <td>{dataBR(a.dataNascimento)}</td>
              <td>{a.ativo ? 'Ativo' : 'Inativo'}</td>
            </tr>
          ))}</tbody></table>
        </AreaImpressao>
      )}

      {detalhe && (
        <div className="card"><h2>Ficha do aluno</h2>
          <div className="row">{detalhe.fotoDataUrl && <img className="avatar" src={detalhe.fotoDataUrl} alt={`Foto de ${detalhe.nome}`} />}
          <div><strong>{detalhe.nome}</strong> {!detalhe.ativo && <span className="badge inativo">Inativo</span>}<br />{detalhe.kyuAtual} · Faixa {detalhe.faixaAtual} · desde {detalhe.dataGraduacaoAtual}<br />
          Turma: {db.turmas.find((t) => t.id === detalhe.turmaId)?.nome || '—'}</div></div>
          {!detalhe.ativo && <p><span className="badge inativo">Aluno inativo</span> Este aluno está inativo: não entra em presença, mensalidades, convocações ou aniversariantes, mas o cadastro e o histórico ficam guardados e ele pode ser reativado quando quiser.</p>}
          <div className="row" style={{ marginBottom: 12 }}>
            <button className="btn small" onClick={() => { alternarAtivo(detalhe); setDetalhe({ ...detalhe, ativo: !detalhe.ativo }) }}>{detalhe.ativo ? 'Inativar aluno' : 'Reativar aluno'}</button>
          </div>
          <h3>Falar com aluno e responsáveis</h3>
          <div className="row">
            <a className="btn small" target="_blank" rel="noreferrer" href={waLink(detalhe.whatsapp, `Olá ${detalhe.nome}! Aqui é do KARATE DIEGO SANTOS.`)}>WhatsApp do aluno</a>
            <a className="btn small" target="_blank" rel="noreferrer" href={waLink(detalhe.responsavel1.whatsapp, `Olá! Aqui é do KARATE DIEGO SANTOS, sobre ${detalhe.nome}.`)}>WhatsApp do responsável</a>
            <a className="btn small ghost" href={mailtoLink(detalhe.email, `KARATE DIEGO SANTOS - ${detalhe.nome}`, 'Olá!')}>E-mail do aluno</a>
            <a className="btn small ghost" href={mailtoLink(detalhe.responsavel1.email, `KARATE DIEGO SANTOS - ${detalhe.nome}`, 'Olá!')}>E-mail do responsável</a>
          </div>
          <p><strong>Endereço:</strong> {detalhe.endereco} — {detalhe.cidade} {detalhe.cep}</p>
          <p><strong>CPF:</strong> {detalhe.cpfNumero || '—'} {detalhe.cpfImagemDataUrl && <a href={detalhe.cpfImagemDataUrl} target="_blank" rel="noreferrer">ver imagem</a>}</p>
          <p><strong>RG:</strong> {detalhe.rgNumero || '—'} {detalhe.rgImagemDataUrl && <a href={detalhe.rgImagemDataUrl} target="_blank" rel="noreferrer">ver imagem</a>}</p>
          <p><strong>Responsável 1:</strong> {detalhe.responsavel1.nome} ({detalhe.responsavel1.parentesco}) — {detalhe.responsavel1.telefone} / {detalhe.responsavel1.whatsapp} / {detalhe.responsavel1.email}</p>
          {detalhe.responsavel2.nome && <p><strong>Responsável 2:</strong> {detalhe.responsavel2.nome} ({detalhe.responsavel2.parentesco}) — {detalhe.responsavel2.telefone} / {detalhe.responsavel2.whatsapp}</p>}
          <h3>Histórico de graduações</h3>
          <ul>{detalhe.graduacoes.map((g) => <li key={g.id}>{g.kyu} · Faixa {g.faixa} — {g.data}</li>)}</ul>
          {!detalhe.graduacoes.length && <p>Sem histórico registrado.</p>}
          <button className="btn ghost" onClick={() => setDetalhe(null)}>Fechar</button>
        </div>
      )}

      {form && (
        <div className="card"><h2>{db.alunos.some((a) => a.id === form.id) ? 'Editar aluno' : 'Adicionar aluno'}</h2>
          <h3>Foto e documentos</h3>
          <div className="row">{form.fotoDataUrl && <img className="avatar" src={form.fotoDataUrl} alt="Foto do aluno" />}</div>
          <div className="row">
            <button className="btn small" onClick={() => { setCameraDoc('foto'); setShowCamera(true) }}>Tirar foto com a câmera</button>
            <label className="btn small dark" style={{ textAlign: 'center' }}>Câmera do celular<input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files?.[0]; if (f) set({ fotoDataUrl: await fileToDataUrl(f), fotoNome: f.name }) }} /></label>
            <label className="btn small ghost" style={{ textAlign: 'center' }}>Escolher da galeria<input type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files?.[0]; if (f) set({ fotoDataUrl: await fileToDataUrl(f), fotoNome: f.name }) }} /></label>
          </div>
          <div className="row">
            <div style={{ flex: 1 }}><label>Número do CPF</label><input value={form.cpfNumero} onChange={(e) => set({ cpfNumero: mascaraCPF(e.target.value) })} placeholder="000.000.000-00" /></div>
            <div style={{ flex: 1 }}><label>Número da identidade (RG)</label><input value={form.rgNumero} onChange={(e) => set({ rgNumero: mascaraRG(e.target.value) })} placeholder="00.000.000-0" /></div>
          </div>
          <div className="row">
            <label className="btn small ghost" style={{ textAlign: 'center' }}>Foto do CPF<input type="file" accept="image/*,.pdf" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files?.[0]; if (f) set({ cpfImagemDataUrl: await fileToDataUrl(f), cpfImagemNome: f.name }) }} /></label>
            <label className="btn small ghost" style={{ textAlign: 'center' }}>Foto do RG<input type="file" accept="image/*,.pdf" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files?.[0]; if (f) set({ rgImagemDataUrl: await fileToDataUrl(f), rgImagemNome: f.name }) }} /></label>
            <button className="btn small dark" onClick={() => { setCameraDoc('cpf'); setShowCamera(true) }}>Tirar foto do CPF</button>
          </div>
          {form.cpfImagemNome && <p>CPF: {form.cpfImagemNome}</p>}{form.rgImagemNome && <p>RG: {form.rgImagemNome}</p>}

          <h3>Dados pessoais</h3>
          <label>Nome completo</label><input value={form.nome} onChange={(e) => set({ nome: e.target.value })} />
          <label>Data de nascimento</label><input type="date" value={form.dataNascimento} onChange={(e) => set({ dataNascimento: e.target.value })} />
          <label>Turma</label><select value={form.turmaId} onChange={(e) => set({ turmaId: e.target.value })}><option value="">Sem turma</option>{db.turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select>
          <label>Valor da mensalidade (R$)</label><input type="number" value={form.mensalidadeValor} onChange={(e) => set({ mensalidadeValor: Number(e.target.value) })} />

          <h3>Graduação atual</h3>
          <label>Kyu</label><select value={form.kyuAtual} onChange={(e) => set({ kyuAtual: e.target.value, faixaAtual: faixaDeKyu(e.target.value) })}>{ORDEM_FAIXAS.map((k) => <option key={k.kyu} value={k.kyu}>{k.kyu} — Faixa {k.faixa}</option>)}</select>
          <p>Faixa atual: <strong>{form.faixaAtual}</strong></p>
          <label>Data da graduação atual</label><input type="date" value={form.dataGraduacaoAtual} onChange={(e) => set({ dataGraduacaoAtual: e.target.value })} />
          <div className="row"><div style={{ flex: 1 }}><label>Adicionar graduação ao histórico (data)</label><input type="date" value={novaGradData} onChange={(e) => setNovaGradData(e.target.value)} /></div>
          <button className="btn dark" style={{ marginTop: 28 }} onClick={() => {
            const g: Graduacao = { id: uid(), kyu: form.kyuAtual, faixa: form.faixaAtual, data: novaGradData }
            set({ graduacoes: [...form.graduacoes, g] })
          }}>+ Registrar graduação</button></div>
          <ul>{form.graduacoes.map((g) => <li key={g.id}>{g.kyu} · {g.faixa} — {g.data}</li>)}</ul>

          <h3>Contato</h3>
          <label>Telefone de contato</label><input value={form.telefone} onChange={(e) => set({ telefone: mascaraTelefone(e.target.value) })} />
          <label>WhatsApp</label><input value={form.whatsapp} onChange={(e) => set({ whatsapp: mascaraTelefone(e.target.value) })} />
          <label>E-mail</label><input value={form.email} onChange={(e) => set({ email: e.target.value })} />

          <h3>Endereço</h3>
          <label>Endereço</label><input value={form.endereco} onChange={(e) => set({ endereco: e.target.value })} />
          <div className="row"><div style={{ flex: 1 }}><label>Cidade</label><input value={form.cidade} onChange={(e) => set({ cidade: e.target.value })} /></div>
          <div style={{ flex: 1 }}><label>CEP</label><input value={form.cep} onChange={(e) => set({ cep: e.target.value })} /></div></div>

          <h3>Responsáveis</h3>
          {([1, 2] as const).map((n) => {
            const r = n === 1 ? form.responsavel1 : form.responsavel2
            const setR = (p: Partial<Responsavel>) => set(n === 1 ? { responsavel1: { ...r, ...p } } : { responsavel2: { ...r, ...p } })
            return (<div key={n}>
              <label>Responsável {n} — Nome</label><input value={r.nome} onChange={(e) => setR({ nome: e.target.value })} />
              <label>Parentesco</label><input value={r.parentesco} onChange={(e) => setR({ parentesco: e.target.value })} placeholder="Mãe, pai, responsável…" />
              <div className="row"><div style={{ flex: 1 }}><label>Telefone</label><input value={r.telefone} onChange={(e) => setR({ telefone: mascaraTelefone(e.target.value) })} /></div>
              <div style={{ flex: 1 }}><label>WhatsApp</label><input value={r.whatsapp} onChange={(e) => setR({ whatsapp: mascaraTelefone(e.target.value) })} /></div></div>
              <label>E-mail</label><input value={r.email} onChange={(e) => setR({ email: e.target.value })} />
            </div>)
          })}

          <div className="row" style={{ marginTop: 16 }}>
            <button className="btn" onClick={salvar}>Salvar aluno</button>
            <button className="btn ghost" onClick={() => setForm(null)}>Cancelar</button>
            <label><input type="checkbox" checked={form.ativo} onChange={(e) => set({ ativo: e.target.checked })} /> Aluno ativo</label>
          </div>
          <p style={{ fontSize: 13 }}>Para aluno novo, salve o cadastro primeiro e depois volte para tirar a foto, se preferir.</p>
        </div>
      )}
      {showCamera && <CameraModal onClose={() => { setShowCamera(false); setCameraDoc(null) }} onCapture={(d) => {
        if (cameraDoc === 'cpf') setForm((f) => (f ? { ...f, cpfImagemDataUrl: d, cpfImagemNome: 'foto-cpf.jpg' } : f))
        else if (cameraDoc === 'rg') setForm((f) => (f ? { ...f, rgImagemDataUrl: d, rgImagemNome: 'foto-rg.jpg' } : f))
        else setForm((f) => (f ? { ...f, fotoDataUrl: d, fotoNome: 'foto-aluno.jpg' } : f))
      }} />}
    </div>
  )
}

function PresencaTab({ db, update }: { db: DB; update: (fn: (d: DB) => DB) => void }) {
  const [turmaId, setTurmaId] = useState(db.turmas[0]?.id ?? '')
  const [data, setData] = useState(hojeISO())
  const [marcados, setMarcados] = useState<Record<string, boolean>>({})
  const { imprimindo, imprimir } = useImpressao()
  const alunos = db.alunos.filter((a) => a.turmaId === turmaId && a.ativo)
  const alunosOrdenados = [...alunos].sort((a, b) => a.nome.localeCompare(b.nome))
  const turma = db.turmas.find((t) => t.id === turmaId)
  useEffect(() => {
    const m: Record<string, boolean> = {}
    db.presencas.filter((p) => p.turmaId === turmaId && p.data === data).forEach((p) => { m[p.alunoId] = p.presente })
    setMarcados(m)
  }, [turmaId, data, db])
  return (
    <div className="card"><h2>Presença</h2>
      <label>Turma</label><select value={turmaId} onChange={(e) => setTurmaId(e.target.value)}>{db.turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select>
      <label>Data</label><input type="date" value={data} onChange={(e) => setData(e.target.value)} />
      {!db.turmas.length && <p>Crie uma turma primeiro.</p>}
      {alunos.map((a) => (
        <label key={a.id} style={{ color: '#111', fontWeight: 400, display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={!!marcados[a.id]} onChange={(e) => setMarcados({ ...marcados, [a.id]: e.target.checked })} /> {a.nome} — {a.kyuAtual} · {a.faixaAtual}
        </label>
      ))}
      <button className="btn" style={{ marginTop: 12 }} onClick={() => {
        update((d) => {
          d.presencas = d.presencas.filter((p) => !(p.turmaId === turmaId && p.data === data))
          alunos.forEach((a) => d.presencas.push({ id: uid(), turmaId, data, alunoId: a.id, presente: !!marcados[a.id] }))
          return d
        })
        alert('Chamada salva.')
      }}>Salvar chamada</button>
      <button className="btn dark" style={{ marginTop: 12 }} onClick={imprimir}>Imprimir ficha de presença</button>
      {imprimindo && (
        <AreaImpressao>
          <h1>KARATE DIEGO SANTOS — Escola de Karatê</h1>
          <h2>Ficha de presença</h2>
          <p>Turma: {turma?.nome || '—'} · Data: {dataBR(data)} · Sensei: {turma?.sensei || '—'}</p>
          <table><thead><tr><th>Nº</th><th>Nome</th><th>Faixa</th><th>Presente</th><th>Ausente</th><th>Assinatura</th></tr></thead>
          <tbody>{alunosOrdenados.map((a, i) => (
            <tr key={a.id}>
              <td>{i + 1}</td>
              <td>{a.nome}</td>
              <td>{a.kyuAtual} · {a.faixaAtual}</td>
              <td>☐</td>
              <td>☐</td>
              <td className="print-assinatura"></td>
            </tr>
          ))}</tbody></table>
          {!alunosOrdenados.length && <p>Nenhum aluno ativo nesta turma.</p>}
        </AreaImpressao>
      )}
    </div>
  )
}

function PagamentosTab({ db, update }: { db: DB; update: (fn: (d: DB) => DB) => void }) {
  const [competencia, setCompetencia] = useState(new Date().toISOString().slice(0, 7))
  const [exAluno, setExAluno] = useState(db.alunos.find((a) => a.ativo)?.id ?? '')
  const [exKyu, setExKyu] = useState('6º Kyu')
  const [exValor, setExValor] = useState(200)
  const [exParcelas, setExParcelas] = useState(3)
  const [exPrimeiro, setExPrimeiro] = useState(hojeISO())
  const [exData, setExData] = useState(hojeISO())
  const [contaForm, setContaForm] = useState<ContaDiversa | null>(null)
  const setC = (patch: Partial<ContaDiversa>) => setContaForm((f) => (f ? { ...f, ...patch } : f))
  // Edição de mensalidade (todos os hooks no topo, incondicionais).
  const [mensEditando, setMensEditando] = useState<string | null>(null)
  const [mensValor, setMensValor] = useState(0)
  const [mensVencimento, setMensVencimento] = useState(hojeISO())
  const [mensCompetencia, setMensCompetencia] = useState(new Date().toISOString().slice(0, 7))
  const [mensStatus, setMensStatus] = useState<Mensalidade['status']>('pendente')
  const [mensPagoEm, setMensPagoEm] = useState('')
  // Edição de exame de faixa.
  const [exameEditando, setExameEditando] = useState<string | null>(null)
  const [edExAluno, setEdExAluno] = useState('')
  const [edExKyu, setEdExKyu] = useState('6º Kyu')
  const [edExData, setEdExData] = useState(hojeISO())
  const [edExValor, setEdExValor] = useState(0)
  const [edExParcelas, setEdExParcelas] = useState(1)
  const [edExPrimeiro, setEdExPrimeiro] = useState(hojeISO())
  // Edição de parcela de exame.
  const [parcelaEditando, setParcelaEditando] = useState<{ exameId: string; parcelaId: string } | null>(null)
  const [parValor, setParValor] = useState(0)
  const [parVencimento, setParVencimento] = useState(hojeISO())
  const [parStatus, setParStatus] = useState<Mensalidade['status']>('pendente')
  const [parPagoEm, setParPagoEm] = useState('')
  const mens = db.mensalidades.filter((m) => m.competencia === competencia)
  const alunoDe = (id: string) => db.alunos.find((a) => a.id === id)
  const contato = (a?: { whatsapp: string; responsavel1: Responsavel }) => a?.responsavel1.whatsapp || a?.whatsapp || ''
  // Prévia do parcelamento
  const base = Math.floor((exValor / exParcelas) * 100) / 100
  const resto = Math.round((exValor - base * (exParcelas - 1)) * 100) / 100
  const previa = Array.from({ length: exParcelas }, (_, i) => {
    const d = new Date(`${exPrimeiro}T12:00:00`); d.setMonth(d.getMonth() + i)
    return { n: i + 1, valor: i === exParcelas - 1 ? resto : base, venc: d.toISOString().slice(0, 10) }
  })
  // Resumo do mês — mesma definição de "Recebido no mês" do início:
  // só valores PAGOS no mês, pela data do pagamento.
  const mesAtual = hojeISO().slice(0, 7)
  const recebidoMes =
    db.mensalidades.filter((m) => m.status === 'pago' && (m.pagoEm ? m.pagoEm.slice(0, 7) === mesAtual : m.competencia === mesAtual)).reduce((s, m) => s + m.valor, 0) +
    db.exames.flatMap((e) => e.parcelasDetalhe.map((p) => ({ p, e }))).filter(({ p, e }) => p.status === 'pago' && (p.pagoEm ? p.pagoEm.slice(0, 7) === mesAtual : e.primeiroVencimento.slice(0, 7) === mesAtual)).reduce((s, { p }) => s + p.valor, 0)
  const receitasDiversasMes = db.contasDiversas.filter((c) => c.tipo === 'receita' && c.status === 'pago' && c.pagoEm?.slice(0, 7) === mesAtual).reduce((s, c) => s + c.valor, 0)
  const despesasMes = db.contasDiversas.filter((c) => c.tipo === 'despesa' && c.status === 'pago' && c.pagoEm?.slice(0, 7) === mesAtual).reduce((s, c) => s + c.valor, 0)
  const saldoMes = recebidoMes + receitasDiversasMes - despesasMes
  const aReceberDiversas = db.contasDiversas.filter((c) => c.tipo === 'receita' && c.status !== 'pago').reduce((s, c) => s + c.valor, 0)
  const aPagarDiversas = db.contasDiversas.filter((c) => c.tipo === 'despesa' && c.status !== 'pago').reduce((s, c) => s + c.valor, 0)
  const contasOrdenadas = [...db.contasDiversas].sort((a, b) => a.vencimento.localeCompare(b.vencimento))
  const mensEmEdicao = mensEditando ? db.mensalidades.find((m) => m.id === mensEditando) : undefined
  return (
    <div>
      <div className="card"><h2>Resumo do mês</h2>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
          <div className="stat"><span>Recebido no mês</span><b>{formatarBRL(recebidoMes)}</b></div>
          <div className="stat"><span>Receitas diversas no mês</span><b>{formatarBRL(receitasDiversasMes)}</b></div>
          <div className="stat"><span>Despesas no mês</span><b>{formatarBRL(despesasMes)}</b></div>
          <div className="stat"><span>Saldo do mês</span><b>{formatarBRL(saldoMes)}</b></div>
        </div>
        <p>A receber (diversas): <strong>{formatarBRL(aReceberDiversas)}</strong> · A pagar (diversas): <strong>{formatarBRL(aPagarDiversas)}</strong></p>
      </div>

      <div className="card"><h2>Mensalidades</h2>
        <label>Competência</label><input type="month" value={competencia} onChange={(e) => setCompetencia(e.target.value)} />
        <button className="btn" onClick={() => {
          update((d) => {
            d.alunos.filter((a) => a.ativo).forEach((a) => {
              if (!d.mensalidades.some((m) => m.alunoId === a.id && m.competencia === competencia)) {
                d.mensalidades.push({ id: uid(), alunoId: a.id, competencia, valor: a.mensalidadeValor, vencimento: `${competencia}-10`, status: 'pendente' })
              }
            })
            return d
          })
        }}>Gerar mensalidades do mês</button>
        {mensEmEdicao && (
          <div className="card">
            <h3>Editar mensalidade — {alunoDe(mensEmEdicao.alunoId)?.nome}</h3>
            <div className="row">
              <div style={{ flex: 1 }}><label>Valor (R$)</label><input type="number" value={mensValor} onChange={(e) => setMensValor(Number(e.target.value))} /></div>
              <div style={{ flex: 1 }}><label>Competência</label><input type="month" value={mensCompetencia} onChange={(e) => setMensCompetencia(e.target.value)} /></div>
            </div>
            <div className="row">
              <div style={{ flex: 1 }}><label>Vencimento</label><input type="date" value={mensVencimento} onChange={(e) => setMensVencimento(e.target.value)} /></div>
              <div style={{ flex: 1 }}><label>Status</label><select value={mensStatus} onChange={(e) => setMensStatus(e.target.value as Mensalidade['status'])}><option value="pendente">Pendente</option><option value="pago">Pago</option><option value="atrasado">Atrasado</option></select></div>
              {mensStatus === 'pago' && <div style={{ flex: 1 }}><label>Pago em</label><input type="date" value={mensPagoEm} onChange={(e) => setMensPagoEm(e.target.value)} /></div>}
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => {
                if (!mensValor || mensValor <= 0) return alert('Informe o valor da mensalidade.')
                update((d) => { const x = d.mensalidades.find((y) => y.id === mensEmEdicao.id); if (x) { x.valor = mensValor; x.vencimento = mensVencimento; x.competencia = mensCompetencia; x.status = mensStatus; x.pagoEm = mensStatus === 'pago' ? (mensPagoEm || hojeISO()) : undefined } return d })
                setMensEditando(null)
              }}>Salvar alterações</button>
              <button className="btn ghost" onClick={() => setMensEditando(null)}>Cancelar</button>
            </div>
          </div>
        )}
        <table style={{ marginTop: 12 }}><thead><tr><th>Aluno</th><th>Valor</th><th>Vencimento</th><th>Status</th><th></th></tr></thead>
        <tbody>{mens.map((m) => { const a = alunoDe(m.alunoId); if (!a) return null
          const msg = `Olá! Aqui é do KARATE DIEGO SANTOS. A mensalidade de ${competencia} de ${a.nome} (${formatarBRL(m.valor)}, vencimento ${m.vencimento}) está ${m.status}.`
          return (<tr key={m.id}><td>{a.nome}</td><td>{formatarBRL(m.valor)}</td><td>{m.vencimento}</td>
          <td><span className={`badge ${m.status}`}>{m.status}</span></td>
          <td><div className="row">
            {m.status !== 'pago' && <button className="btn small green" onClick={() => update((d) => { const x = d.mensalidades.find((y) => y.id === m.id); if (x) { x.status = 'pago'; x.pagoEm = hojeISO() } return d })}>Marcar pago</button>}
            <button className="btn small dark" onClick={() => { setMensEditando(m.id); setMensValor(m.valor); setMensVencimento(m.vencimento); setMensCompetencia(m.competencia); setMensStatus(m.status); setMensPagoEm(m.pagoEm ?? hojeISO()) }}>Editar</button>
            <button className="btn small ghost" onClick={() => { if (confirm(`Excluir mensalidade de ${a.nome} (${m.competencia}, ${formatarBRL(m.valor)})?`)) { registrarExclusoes('mensalidades', [m.id]); if (mensEditando === m.id) setMensEditando(null); update((d) => { d.mensalidades = d.mensalidades.filter((x) => x.id !== m.id); return d }) } }}>Excluir</button>
            <a className="btn small" target="_blank" rel="noreferrer" href={waLink(contato(a), msg)}>Cobrar no WhatsApp</a>
            <a className="btn small ghost" href={mailtoLink(a.responsavel1.email || a.email, `KARATE DIEGO SANTOS - Mensalidade ${competencia} - ${a.nome}`, msg)}>Cobrar por e-mail</a>
          </div></td></tr>) })}</tbody></table>
        {!mens.length && <p>Nenhuma mensalidade nesta competência. Toque em “Gerar mensalidades do mês”.</p>}
      </div>

      <div className="card"><h2>Exame de faixa</h2>
        <p>Resumo: {db.exames.length} exames lançados · a receber {formatarBRL(db.exames.flatMap((e) => e.parcelasDetalhe).filter((p) => p.status !== 'pago').reduce((s, p) => s + p.valor, 0))} · recebido {formatarBRL(db.exames.flatMap((e) => e.parcelasDetalhe).filter((p) => p.status === 'pago').reduce((s, p) => s + p.valor, 0))}</p>
        <label>Aluno</label><select value={exAluno} onChange={(e) => setExAluno(e.target.value)}>{db.alunos.filter((a) => a.ativo).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select>
        <label>Kyu do exame</label><select value={exKyu} onChange={(e) => setExKyu(e.target.value)}>{ORDEM_FAIXAS.map((k) => <option key={k.kyu} value={k.kyu}>{k.kyu} — Faixa {k.faixa}</option>)}</select>
        <label>Data do exame</label><input type="date" value={exData} onChange={(e) => setExData(e.target.value)} />
        <label>Valor total do exame (R$)</label><input type="number" value={exValor} onChange={(e) => setExValor(Number(e.target.value))} />
        <label>Condição de pagamento</label><select value={exParcelas} onChange={(e) => setExParcelas(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x de ${formatarBRL(Math.floor((exValor / n) * 100) / 100)}`}</option>)}</select>
        <label>Vencimento da primeira parcela</label><input type="date" value={exPrimeiro} onChange={(e) => setExPrimeiro(e.target.value)} />
        <h3>Prévia do parcelamento</h3>
        <ul>{previa.map((p) => <li key={p.n}>Parcela {p.n}: {formatarBRL(p.valor)} — vencimento {p.venc}</li>)}</ul>
        <button className="btn" onClick={() => {
          if (!exAluno) return alert('Escolha um aluno.')
          const exameId = uid()
          const exame: ExameFaixa = {
            id: exameId, alunoId: exAluno, kyu: exKyu, faixa: faixaDeKyu(exKyu), dataExame: exData,
            valorTotal: exValor, parcelas: exParcelas, primeiroVencimento: exPrimeiro,
            parcelasDetalhe: previa.map((p) => ({ id: uid(), exameId, numero: p.n, valor: p.valor, vencimento: p.venc, status: 'pendente' })),
            criadoEm: hojeISO(),
          }
          update((d) => { d.exames.push(exame); return d })
        }}>+ Lançar exame</button>
        {db.exames.map((e) => { const a = alunoDe(e.alunoId); const pagas = e.parcelasDetalhe.filter((p) => p.status === 'pago').length
          const parcelaEmEdicao = parcelaEditando?.exameId === e.id ? e.parcelasDetalhe.find((p) => p.id === parcelaEditando.parcelaId) : undefined
          return (<div key={e.id} className="card">
            <strong>{a?.nome}</strong> — Exame {e.kyu} · Faixa {e.faixa} — {e.dataExame} — total {formatarBRL(e.valorTotal)}
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn small dark" onClick={() => { setExameEditando(e.id); setEdExAluno(e.alunoId); setEdExKyu(e.kyu); setEdExData(e.dataExame); setEdExValor(e.valorTotal); setEdExParcelas(Math.min(12, Math.max(1, e.parcelas))); setEdExPrimeiro(e.primeiroVencimento) }}>Editar exame</button>
              <button className="btn small ghost" onClick={() => { if (confirm(`Excluir o exame de ${a?.nome} (${e.kyu}, total ${formatarBRL(e.valorTotal)})? As ${e.parcelasDetalhe.length} parcelas também serão excluídas.`)) { registrarExclusoes('parcelas_exame', e.parcelasDetalhe.map((p) => p.id)); registrarExclusoes('exames_faixa', [e.id]); if (exameEditando === e.id) setExameEditando(null); if (parcelaEditando?.exameId === e.id) setParcelaEditando(null); update((d) => { d.exames = d.exames.filter((x) => x.id !== e.id); return d }) } }}>Excluir exame</button>
            </div>
            {exameEditando === e.id && (
              <div className="card">
                <h3>Editar exame — {a?.nome}</h3>
                <label>Aluno</label><select value={edExAluno} onChange={(ev) => setEdExAluno(ev.target.value)}>{db.alunos.filter((x) => x.ativo || x.id === e.alunoId).map((x) => <option key={x.id} value={x.id}>{x.nome}{x.ativo ? '' : ' (inativo)'}</option>)}</select>
                <label>Kyu do exame</label><select value={edExKyu} onChange={(ev) => setEdExKyu(ev.target.value)}>{ORDEM_FAIXAS.map((k) => <option key={k.kyu} value={k.kyu}>{k.kyu} — Faixa {k.faixa}</option>)}</select>
                <label>Data do exame</label><input type="date" value={edExData} onChange={(ev) => setEdExData(ev.target.value)} />
                <label>Valor total do exame (R$)</label><input type="number" value={edExValor} onChange={(ev) => setEdExValor(Number(ev.target.value))} />
                <label>Condição de pagamento</label><select value={edExParcelas} onChange={(ev) => setEdExParcelas(Number(ev.target.value))}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => <option key={n} value={n}>{n === 1 ? 'À vista' : `${n}x`}</option>)}</select>
                <label>Vencimento da primeira parcela</label><input type="date" value={edExPrimeiro} onChange={(ev) => setEdExPrimeiro(ev.target.value)} />
                <p>Se o valor, o número de parcelas ou o primeiro vencimento mudar, as parcelas não pagas são recalculadas; as já pagas ficam como estão.</p>
                <div className="row" style={{ marginTop: 12 }}>
                  <button className="btn" onClick={() => {
                    if (!edExAluno) return alert('Escolha um aluno.')
                    if (!edExValor || edExValor <= 0) return alert('Informe o valor total do exame.')
                    const mudouParcelamento = edExValor !== e.valorTotal || edExParcelas !== Math.min(12, Math.max(1, e.parcelas)) || edExPrimeiro !== e.primeiroVencimento
                    let novasParcelas = e.parcelasDetalhe
                    if (mudouParcelamento) {
                      const baseEd = Math.floor((edExValor / edExParcelas) * 100) / 100
                      const restoEd = Math.round((edExValor - baseEd * (edExParcelas - 1)) * 100) / 100
                      const substituidas: string[] = []
                      novasParcelas = Array.from({ length: edExParcelas }, (_, i) => {
                        const numero = i + 1
                        const existente = e.parcelasDetalhe.find((p) => p.numero === numero)
                        if (existente?.status === 'pago') return existente
                        if (existente) substituidas.push(existente.id)
                        const dt = new Date(`${edExPrimeiro}T12:00:00`); dt.setMonth(dt.getMonth() + i)
                        return { id: uid(), exameId: e.id, numero, valor: i === edExParcelas - 1 ? restoEd : baseEd, vencimento: dt.toISOString().slice(0, 10), status: 'pendente' as const }
                      })
                      // Parcelas além do novo número: pagas são mantidas
                      // (histórico), não pagas são excluídas.
                      for (const p of e.parcelasDetalhe) {
                        if (p.numero > edExParcelas) {
                          if (p.status === 'pago') novasParcelas.push(p)
                          else substituidas.push(p.id)
                        }
                      }
                      novasParcelas.sort((x, y) => x.numero - y.numero)
                      registrarExclusoes('parcelas_exame', substituidas)
                    }
                    const parcelasFinais = structuredClone(novasParcelas)
                    update((d) => { const x = d.exames.find((y) => y.id === e.id); if (x) { x.alunoId = edExAluno; x.kyu = edExKyu; x.faixa = faixaDeKyu(edExKyu); x.dataExame = edExData; x.valorTotal = edExValor; x.primeiroVencimento = edExPrimeiro; x.parcelasDetalhe = parcelasFinais; x.parcelas = parcelasFinais.length } return d })
                    setExameEditando(null)
                  }}>Salvar alterações</button>
                  <button className="btn ghost" onClick={() => setExameEditando(null)}>Cancelar</button>
                </div>
              </div>
            )}
            <div className="progress"><i style={{ width: `${e.parcelasDetalhe.length ? (pagas / e.parcelasDetalhe.length) * 100 : 0}%` }} /></div>
            <span>{pagas}/{e.parcelasDetalhe.length} parcelas pagas</span>
            {parcelaEmEdicao && (
              <div className="card">
                <h3>Editar parcela {parcelaEmEdicao.numero} — {a?.nome}</h3>
                <div className="row">
                  <div style={{ flex: 1 }}><label>Valor (R$)</label><input type="number" value={parValor} onChange={(ev) => setParValor(Number(ev.target.value))} /></div>
                  <div style={{ flex: 1 }}><label>Vencimento</label><input type="date" value={parVencimento} onChange={(ev) => setParVencimento(ev.target.value)} /></div>
                </div>
                <div className="row">
                  <div style={{ flex: 1 }}><label>Status</label><select value={parStatus} onChange={(ev) => setParStatus(ev.target.value as Mensalidade['status'])}><option value="pendente">Pendente</option><option value="pago">Pago</option><option value="atrasado">Atrasado</option></select></div>
                  {parStatus === 'pago' && <div style={{ flex: 1 }}><label>Pago em</label><input type="date" value={parPagoEm} onChange={(ev) => setParPagoEm(ev.target.value)} /></div>}
                </div>
                <div className="row" style={{ marginTop: 12 }}>
                  <button className="btn" onClick={() => {
                    if (!parValor || parValor <= 0) return alert('Informe o valor da parcela.')
                    update((d) => { const ex = d.exames.find((x) => x.id === e.id); const par = ex?.parcelasDetalhe.find((y) => y.id === parcelaEmEdicao.id); if (par) { par.valor = parValor; par.vencimento = parVencimento; par.status = parStatus; par.pagoEm = parStatus === 'pago' ? (parPagoEm || hojeISO()) : undefined } return d })
                    setParcelaEditando(null)
                  }}>Salvar alterações</button>
                  <button className="btn ghost" onClick={() => setParcelaEditando(null)}>Cancelar</button>
                </div>
              </div>
            )}
            <ul>{e.parcelasDetalhe.map((p) => (
              <li key={p.id}>Parcela {p.numero}: {formatarBRL(p.valor)} — {p.vencimento} — <span className={`badge ${p.status}`}>{p.status}</span>{' '}
                {p.status !== 'pago' && <button className="btn small green" onClick={() => update((d) => { const ex = d.exames.find((x) => x.id === e.id); const par = ex?.parcelasDetalhe.find((y) => y.id === p.id); if (par) { par.status = 'pago'; par.pagoEm = hojeISO() } return d })}>Marcar pago</button>}{' '}
                <button className="btn small dark" onClick={() => { setParcelaEditando({ exameId: e.id, parcelaId: p.id }); setParValor(p.valor); setParVencimento(p.vencimento); setParStatus(p.status); setParPagoEm(p.pagoEm ?? hojeISO()) }}>Editar</button>{' '}
                <button className="btn small ghost" onClick={() => { if (confirm(`Excluir a parcela ${p.numero} do exame de ${a?.nome} (${formatarBRL(p.valor)})?`)) { registrarExclusoes('parcelas_exame', [p.id]); if (parcelaEditando?.parcelaId === p.id) setParcelaEditando(null); update((d) => { const ex = d.exames.find((x) => x.id === e.id); if (ex) { ex.parcelasDetalhe = ex.parcelasDetalhe.filter((y) => y.id !== p.id); ex.parcelas = ex.parcelasDetalhe.length } return d }) } }}>Excluir</button>{' '}
                <a className="btn small" target="_blank" rel="noreferrer" href={waLink(contato(a), `Olá! KARATE DIEGO SANTOS: parcela ${p.numero} do exame de faixa de ${a?.nome} (${formatarBRL(p.valor)}, vencimento ${p.vencimento}).`)}>Cobrar no WhatsApp</a>
              </li>))}</ul>
          </div>) })}
      </div>

      <div className="card"><h2>Contas diversas</h2>
        <p>Receitas e despesas fora da mensalidade e do exame de faixa — aluguel do dojo, material, inscrições, venda de kimono e outras contas.</p>
        {!contaForm && <button className="btn" onClick={() => setContaForm(emptyContaDiversa())}>+ Adicionar conta</button>}
        {contaForm && (
          <div className="card">
            <h3>{db.contasDiversas.some((c) => c.id === contaForm.id) ? 'Editar conta' : 'Nova conta'}</h3>
            <label>Descrição</label><input value={contaForm.descricao} onChange={(e) => setC({ descricao: e.target.value })} placeholder="Ex.: Aluguel do dojo, venda de kimono" />
            <div className="row">
              <div style={{ flex: 1 }}><label>Tipo</label><select value={contaForm.tipo} onChange={(e) => setC({ tipo: e.target.value as ContaDiversa['tipo'] })}><option value="receita">Receita</option><option value="despesa">Despesa</option></select></div>
              <div style={{ flex: 1 }}><label>Valor (R$)</label><input type="number" value={contaForm.valor} onChange={(e) => setC({ valor: Number(e.target.value) })} /></div>
            </div>
            <div className="row">
              <div style={{ flex: 1 }}><label>Vencimento</label><input type="date" value={contaForm.vencimento} onChange={(e) => setC({ vencimento: e.target.value })} /></div>
              <div style={{ flex: 1 }}><label>Status</label><select value={contaForm.status} onChange={(e) => setC({ status: e.target.value as ContaDiversa['status'] })}><option value="pendente">Pendente</option><option value="pago">Pago</option></select></div>
              {contaForm.status === 'pago' && <div style={{ flex: 1 }}><label>Pago em</label><input type="date" value={contaForm.pagoEm ?? hojeISO()} onChange={(e) => setC({ pagoEm: e.target.value })} /></div>}
            </div>
            <label>Observação (opcional)</label><input value={contaForm.observacao ?? ''} onChange={(e) => setC({ observacao: e.target.value })} />
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => {
                if (!contaForm.descricao.trim()) return alert('Informe a descrição da conta.')
                if (!contaForm.valor || contaForm.valor <= 0) return alert('Informe o valor da conta.')
                const conta: ContaDiversa = { ...contaForm, pagoEm: contaForm.status === 'pago' ? (contaForm.pagoEm || hojeISO()) : undefined }
                update((d) => { const i = d.contasDiversas.findIndex((c) => c.id === conta.id); if (i >= 0) d.contasDiversas[i] = conta; else d.contasDiversas.push(conta); return d })
                setContaForm(null)
              }}>Salvar conta</button>
              <button className="btn ghost" onClick={() => setContaForm(null)}>Cancelar</button>
            </div>
          </div>
        )}
        <table style={{ marginTop: 12 }}><thead><tr><th>Descrição</th><th>Tipo</th><th>Valor</th><th>Vencimento</th><th>Status</th><th>Observação</th><th></th></tr></thead>
        <tbody>{contasOrdenadas.map((c) => (
          <tr key={c.id}>
            <td>{c.descricao}</td>
            <td><span className={`badge ${c.tipo === 'receita' ? 'pago' : ''}`}>{c.tipo === 'receita' ? 'Receita' : 'Despesa'}</span></td>
            <td>{formatarBRL(c.valor)}</td>
            <td>{dataBR(c.vencimento)}</td>
            <td><span className={`badge ${c.status}`}>{c.status === 'pago' ? 'Pago' : 'Pendente'}</span>{c.pagoEm ? ` · pago em ${dataBR(c.pagoEm)}` : ''}</td>
            <td>{c.observacao || '—'}</td>
            <td><div className="row">
              {c.status !== 'pago' && <button className="btn small green" onClick={() => update((d) => { const x = d.contasDiversas.find((y) => y.id === c.id); if (x) { x.status = 'pago'; x.pagoEm = hojeISO() } return d })}>Marcar pago</button>}
              <button className="btn small dark" onClick={() => setContaForm({ ...structuredClone(c), pagoEm: c.pagoEm ?? hojeISO() })}>Editar</button>
              <button className="btn small ghost" onClick={() => { if (confirm(`Excluir a conta "${c.descricao}"?`)) { registrarExclusoes('contas_diversas', [c.id]); update((d) => { d.contasDiversas = d.contasDiversas.filter((x) => x.id !== c.id); return d }) } }}>Excluir</button>
            </div></td>
          </tr>
        ))}</tbody></table>
        {!contasOrdenadas.length && <p>Nenhuma conta diversa lançada. Toque em “Adicionar conta”.</p>}
      </div>
    </div>
  )
}

function ConvocacoesTab({ db, update }: { db: DB; update: (fn: (d: DB) => DB) => void }) {
  const [alunoId, setAlunoId] = useState(db.alunos.find((a) => a.ativo)?.id ?? '')
  const [kyu, setKyu] = useState('6º Kyu')
  const [data, setData] = useState(hojeISO())
  const [horario, setHorario] = useState('09:00')
  const [local, setLocal] = useState('Dojo KARATE DIEGO SANTOS')
  const [obs, setObs] = useState('')
  const [imagemDataUrl, setImagemDataUrl] = useState('')
  const [imagemNome, setImagemNome] = useState('')
  const alunoDe = (id: string) => db.alunos.find((a) => a.id === id)
  return (
    <div className="card"><h2>Convocações para exame de faixa</h2>
      <p><strong>{db.convocacoes.length}</strong> convocados · <strong>{db.convocacoes.filter((c) => c.statusConfirmacao === 'confirmado').length}</strong> confirmados · <strong>{db.convocacoes.filter((c) => c.statusConfirmacao === 'aguardando').length}</strong> aguardando</p>
      <label>Aluno</label><select value={alunoId} onChange={(e) => setAlunoId(e.target.value)}>{db.alunos.filter((a) => a.ativo).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select>
      <label>Faixa / Kyu do exame</label><select value={kyu} onChange={(e) => setKyu(e.target.value)}>{ORDEM_FAIXAS.map((k) => <option key={k.kyu} value={k.kyu}>{k.kyu} — Faixa {k.faixa}</option>)}</select>
      <div className="row"><div style={{ flex: 1 }}><label>Data</label><input type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
      <div style={{ flex: 1 }}><label>Horário</label><input type="time" value={horario} onChange={(e) => setHorario(e.target.value)} /></div></div>
      <label>Local</label><input value={local} onChange={(e) => setLocal(e.target.value)} />
      <label>Observações</label><input value={obs} onChange={(e) => setObs(e.target.value)} />
      <label>Imagem do convite (opcional)</label>
      {imagemDataUrl && <div className="row"><img src={imagemDataUrl} alt="Imagem do convite" style={{ maxWidth: '100%', maxHeight: 240, objectFit: 'contain', borderRadius: 8 }} /></div>}
      <div className="row">
        <label className="btn small dark" style={{ textAlign: 'center' }}>Escolher imagem da galeria<input type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setImagemDataUrl(await fileToDataUrl(f)); setImagemNome(f.name) } }} /></label>
        <label className="btn small ghost" style={{ textAlign: 'center' }}>Câmera do celular<input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setImagemDataUrl(await fileToDataUrl(f)); setImagemNome(f.name) } }} /></label>
        {imagemDataUrl && <button type="button" className="btn small ghost" onClick={() => { setImagemDataUrl(''); setImagemNome('') }}>Remover imagem</button>}
      </div>
      <p><strong>Prévia do convite:</strong> Olá! O KARATE DIEGO SANTOS convoca {alunoDe(alunoId)?.nome || 'o aluno'} para o exame de faixa {faixaDeKyu(kyu)} ({kyu}) no dia {data} às {horario}, no {local}. Por favor, confirme a presença.</p>
      {imagemDataUrl && <p>A imagem acima vai junto com o convite — ela aparece aqui na prévia e fica guardada na convocação.</p>}
      <button className="btn" onClick={() => {
        if (!alunoId) return alert('Escolha um aluno.')
        update((d) => { d.convocacoes.push({ id: uid(), alunoId, kyu, faixa: faixaDeKyu(kyu), data, horario, local, observacoes: obs, imagemDataUrl: imagemDataUrl || undefined, imagemNome: imagemNome || undefined, conviteEnviado: false, statusConfirmacao: 'aguardando', infoConfirmacao: '' }); return d })
        setImagemDataUrl(''); setImagemNome(''); setObs('')
      }}>+ Convocar aluno</button>

      {db.convocacoes.map((c) => { const a = alunoDe(c.alunoId); if (!a) return null
        const msg = `Olá! Aqui é do KARATE DIEGO SANTOS. Convocamos ${a.nome} para o exame de faixa ${c.faixa} (${c.kyu}) no dia ${c.data} às ${c.horario}, no ${c.local}. Por favor, confirme a presença.`
        const tel = a.responsavel1.whatsapp || a.whatsapp
        return (
          <div key={c.id} className="card">
            <strong>{a.nome}</strong> — {c.kyu} · Faixa {c.faixa} — {c.data} {c.horario} — {c.local}
            {c.imagemDataUrl && <div className="row"><img src={c.imagemDataUrl} alt={`Imagem do convite de ${a.nome}`} style={{ maxWidth: '100%', maxHeight: 240, objectFit: 'contain', borderRadius: 8 }} /></div>}
            <p>Status: <span className={`badge ${c.statusConfirmacao}`}>{c.statusConfirmacao === 'aguardando' ? 'Aguardando' : c.statusConfirmacao === 'confirmado' ? 'Confirmado' : 'Não vai'}</span> {c.conviteEnviado && `· Convite enviado em ${c.dataEnvioConvite}`}</p>
            <div className="row">
              <a className="btn small" target="_blank" rel="noreferrer" href={waLink(tel, msg)} onClick={() => update((d) => { const x = d.convocacoes.find((y) => y.id === c.id); if (x) { x.conviteEnviado = true; x.dataEnvioConvite = hojeISO() } return d })}>Enviar convite no WhatsApp</a>
              <a className="btn small ghost" href={mailtoLink(a.responsavel1.email || a.email, `KARATE DIEGO SANTOS - Convocação exame de faixa - ${a.nome}`, msg)}>Enviar por e-mail</a>
            </div>
            {c.imagemDataUrl && <p style={{ fontSize: 13 }}>A imagem não vai junto pelo link do WhatsApp: depois que o WhatsApp abrir, anexe a imagem do convite na conversa.</p>}
            <label>Imagem do convite</label>
            <div className="row">
              <label className="btn small dark" style={{ textAlign: 'center' }}>{c.imagemDataUrl ? 'Trocar imagem' : 'Adicionar imagem'}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const url = await fileToDataUrl(f); update((d) => { const x = d.convocacoes.find((y) => y.id === c.id); if (x) { x.imagemDataUrl = url; x.imagemNome = f.name } return d }) }} /></label>
              {c.imagemDataUrl && <button type="button" className="btn small ghost" onClick={() => update((d) => { const x = d.convocacoes.find((y) => y.id === c.id); if (x) { x.imagemDataUrl = undefined; x.imagemNome = undefined } return d })}>Remover imagem</button>}
            </div>
            <h3>Confirmação de presença no exame</h3>
            <label>Status</label>
            <select value={c.statusConfirmacao} onChange={(e) => update((d) => { const x = d.convocacoes.find((y) => y.id === c.id); if (x) x.statusConfirmacao = e.target.value as Convocacao['statusConfirmacao']; return d })}>
              <option value="aguardando">Aguardando</option><option value="confirmado">Confirmado</option><option value="nao_vai">Não vai</option>
            </select>
            <label>Informação da confirmação (quem confirmou e como)</label>
            <input value={c.infoConfirmacao} onChange={(e) => update((d) => { const x = d.convocacoes.find((y) => y.id === c.id); if (x) x.infoConfirmacao = e.target.value; return d })} placeholder="Ex.: Mãe confirmou pelo WhatsApp" />
            <button className="btn small dark" onClick={() => update((d) => { const x = d.convocacoes.find((y) => y.id === c.id); if (x) x.dataConfirmacao = hojeISO(); return d })}>Salvar confirmação</button>
            {c.dataConfirmacao && <p>Confirmação registrada em {c.dataConfirmacao}.</p>}
            <button className="btn small ghost" onClick={() => update((d) => { d.convocacoes = d.convocacoes.filter((y) => y.id !== c.id); return d })}>Excluir convocação</button>
          </div>
        ) })}
      {!db.convocacoes.length && <p>Nenhuma convocação ainda.</p>}
    </div>
  )
}

/** Colocação formatada: 1 = "1º lugar", 2 = "2º lugar", ... */
const formatarColocacao = (n: number) => `${n}º lugar`

/** Campeonatos (Estadual e Brasileiro): cada um é de um ano e tem até
 * 6 etapas. Em cada etapa, registra-se a colocação de cada atleta numa
 * categoria digitada livremente (ex.: "Kata Júnior", "Kumite -60kg"). */
function CampeonatosTab({ db, update }: { db: DB; update: (fn: (d: DB) => DB) => void }) {
  const anoAtual = new Date().getFullYear()
  const [tipo, setTipo] = useState<TipoCampeonato>('Estadual')
  const [ano, setAno] = useState(anoAtual)
  const [etapaForm, setEtapaForm] = useState<EtapaCampeonato | null>(null)
  const [resForm, setResForm] = useState<{ etapaId: string; id: string; alunoId: string; categoria: string; colocacao: number } | null>(null)
  const { imprimindo, imprimir } = useImpressao()

  const campeonato = db.campeonatos.find((c) => c.tipo === tipo && c.ano === ano)
  const etapas = (campeonato ? db.etapasCampeonato.filter((e) => e.campeonatoId === campeonato.id) : [])
    .sort((a, b) => a.numero - b.numero)
  const resultadosDoCampeonato = db.resultadosCampeonato.filter((r) =>
    etapas.some((e) => e.id === r.etapaId),
  )
  const alunosAtivos = db.alunos.filter((a) => a.ativo)
  const alunoDe = (id: string) => db.alunos.find((a) => a.id === id)
  const etapaDe = (id: string) => etapas.find((e) => e.id === id)

  // Resumo por atleta no campeonato selecionado: colocações em todas as
  // etapas, quantos ouros (1º), pratas (2º) e bronzes (3º) e a melhor colocação.
  const resumoPorAtleta = useMemo(() => {
    const mapa = new Map<string, { colocacoes: { etapa: EtapaCampeonato; categoria: string; colocacao: number }[] }>()
    for (const r of resultadosDoCampeonato) {
      const etapa = etapaDe(r.etapaId)
      if (!etapa) continue
      if (!mapa.has(r.alunoId)) mapa.set(r.alunoId, { colocacoes: [] })
      mapa.get(r.alunoId)!.colocacoes.push({ etapa, categoria: r.categoria, colocacao: r.colocacao })
    }
    return [...mapa.entries()]
      .map(([alunoId, v]) => ({
        alunoId,
        colocacoes: v.colocacoes.sort((a, b) => a.etapa.numero - b.etapa.numero),
        ouro: v.colocacoes.filter((c) => c.colocacao === 1).length,
        prata: v.colocacoes.filter((c) => c.colocacao === 2).length,
        bronze: v.colocacoes.filter((c) => c.colocacao === 3).length,
        podios: v.colocacoes.filter((c) => c.colocacao <= 3).length,
        melhor: Math.min(...v.colocacoes.map((c) => c.colocacao)),
      }))
      .sort((a, b) => b.ouro - a.ouro || b.prata - a.prata || b.bronze - a.bronze || a.melhor - b.melhor)
  }, [resultadosDoCampeonato, etapas])

  const totaisMedalhas = useMemo(() => ({
    ouro: resumoPorAtleta.reduce((s, r) => s + r.ouro, 0),
    prata: resumoPorAtleta.reduce((s, r) => s + r.prata, 0),
    bronze: resumoPorAtleta.reduce((s, r) => s + r.bronze, 0),
    total: resumoPorAtleta.reduce((s, r) => s + r.podios, 0),
  }), [resumoPorAtleta])

  /** Ranking de um campeonato (para impressão): atletas ordenados por
   * ouro, depois prata, depois bronze — só contam as medalhas (1º, 2º, 3º). */
  const rankingDoCampeonato = (campeonatoId: string) => {
    const etapasIds = new Set(db.etapasCampeonato.filter((e) => e.campeonatoId === campeonatoId).map((e) => e.id))
    const mapa = new Map<string, { ouro: number; prata: number; bronze: number; total: number }>()
    for (const r of db.resultadosCampeonato.filter((x) => etapasIds.has(x.etapaId))) {
      const v = mapa.get(r.alunoId) ?? { ouro: 0, prata: 0, bronze: 0, total: 0 }
      if (r.colocacao === 1) v.ouro++
      else if (r.colocacao === 2) v.prata++
      else if (r.colocacao === 3) v.bronze++
      if (r.colocacao <= 3) v.total++
      mapa.set(r.alunoId, v)
    }
    return [...mapa.entries()]
      .map(([alunoId, v]) => ({ alunoId, nome: alunoDe(alunoId)?.nome || '—', ...v }))
      .sort((a, b) => b.ouro - a.ouro || b.prata - a.prata || b.bronze - a.bronze || a.nome.localeCompare(b.nome))
  }

  const criarCampeonato = () => {
    const c: Campeonato = { id: uid(), tipo, ano, criadoEm: hojeISO() }
    update((d) => { d.campeonatos.push(c); return d })
  }

  const salvarEtapa = () => {
    if (!campeonato || !etapaForm) return
    if (!etapaForm.nome.trim()) return alert('Informe o nome da etapa.')
    if (etapas.some((e) => e.numero === etapaForm.numero && e.id !== etapaForm.id)) {
      return alert(`Já existe a etapa ${etapaForm.numero} neste campeonato.`)
    }
    update((d) => {
      const i = d.etapasCampeonato.findIndex((e) => e.id === etapaForm.id)
      if (i >= 0) d.etapasCampeonato[i] = etapaForm
      else d.etapasCampeonato.push(etapaForm)
      return d
    })
    setEtapaForm(null)
  }

  const salvarResultado = () => {
    if (!resForm) return
    if (!resForm.alunoId) return alert('Escolha um atleta.')
    if (!resForm.categoria.trim()) return alert('Informe a categoria que o atleta competiu (ex.: Kata Júnior, Kumite -60kg).')
    if (!resForm.colocacao || resForm.colocacao < 1) return alert('Informe a colocação (1º, 2º, 3º…).')
    const r: ResultadoCampeonato = {
      id: resForm.id, etapaId: resForm.etapaId, alunoId: resForm.alunoId,
      categoria: resForm.categoria.trim(), colocacao: Math.floor(resForm.colocacao), criadoEm: hojeISO(),
    }
    update((d) => {
      const i = d.resultadosCampeonato.findIndex((x) => x.id === r.id)
      if (i >= 0) d.resultadosCampeonato[i] = r
      else d.resultadosCampeonato.push(r)
      return d
    })
    setResForm(null)
  }

  const novaEtapa = (): EtapaCampeonato => {
    const usados = new Set(etapas.map((e) => e.numero))
    const numero = [1, 2, 3, 4, 5, 6].find((n) => !usados.has(n)) ?? 1
    return { id: uid(), campeonatoId: campeonato!.id, numero, nome: `Etapa ${numero}`, data: hojeISO(), local: '', criadoEm: hojeISO() }
  }

  return (
    <div>
      <div className="card"><h2>Campeonatos</h2>
        <p>Organize as colocações dos atletas no Campeonato Estadual e no Campeonato Brasileiro. Cada campeonato tem até 6 etapas por ano.</p>
        <div className="row">
          <div style={{ flex: 1 }}><label>Campeonato</label>
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoCampeonato)}>
              <option value="Estadual">Campeonato Estadual</option>
              <option value="Brasileiro">Campeonato Brasileiro</option>
            </select>
          </div>
          <div style={{ flex: 1 }}><label>Ano</label>
            <input type="number" value={ano} onChange={(e) => setAno(Number(e.target.value))} />
          </div>
        </div>

        {!campeonato && (
          <div>
            <p>Nenhum registro do Campeonato {tipo} de {ano} ainda.</p>
            <button className="btn" onClick={criarCampeonato}>+ Criar Campeonato {tipo} {ano}</button>
          </div>
        )}

        {campeonato && (
          <div>
            <p><strong>Campeonato {tipo} {ano}</strong> · {etapas.length} de 6 etapas · {resultadosDoCampeonato.length} resultados · {resultadosDoCampeonato.filter((r) => r.colocacao === 1).length} ouros</p>
            <button className="btn small ghost" onClick={() => {
              if (!confirm(`Excluir o Campeonato ${tipo} ${ano} com todas as etapas e colocações?`)) return
              update((d) => {
                const idsEtapas = new Set(d.etapasCampeonato.filter((e) => e.campeonatoId === campeonato.id).map((e) => e.id))
                d.resultadosCampeonato = d.resultadosCampeonato.filter((r) => !idsEtapas.has(r.etapaId))
                d.etapasCampeonato = d.etapasCampeonato.filter((e) => e.campeonatoId !== campeonato.id)
                d.campeonatos = d.campeonatos.filter((c) => c.id !== campeonato.id)
                return d
              })
            }}>Excluir campeonato</button>
          </div>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn dark" onClick={imprimir}>Imprimir ranking</button>
          <span style={{ fontSize: 13 }}>Imprime o ranking (Estadual e Brasileiro) de {ano}, ordenado por ouro, prata e bronze.</span>
        </div>
      </div>

      {campeonato && (
        <div className="card"><h2>Etapas — Campeonato {tipo} {ano}</h2>
          <button className="btn" onClick={() => {
            if (etapas.length >= 6) return alert('Este campeonato já tem as 6 etapas do ano.')
            setResForm(null); setEtapaForm(novaEtapa())
          }}>+ Adicionar etapa</button>

          {etapaForm && (
            <div className="card">
              <h3>{db.etapasCampeonato.some((e) => e.id === etapaForm.id) ? 'Editar etapa' : 'Nova etapa'}</h3>
              <div className="row">
                <div style={{ flex: 1 }}><label>Número da etapa (1 a 6)</label>
                  <select value={etapaForm.numero} onChange={(e) => setEtapaForm({ ...etapaForm, numero: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Etapa {n}</option>)}
                  </select>
                </div>
                <div style={{ flex: 2 }}><label>Nome da etapa</label>
                  <input value={etapaForm.nome} onChange={(e) => setEtapaForm({ ...etapaForm, nome: e.target.value })} placeholder="Ex.: Etapa 1 — Rio de Janeiro" />
                </div>
              </div>
              <div className="row">
                <div style={{ flex: 1 }}><label>Data</label><input type="date" value={etapaForm.data} onChange={(e) => setEtapaForm({ ...etapaForm, data: e.target.value })} /></div>
                <div style={{ flex: 1 }}><label>Local</label><input value={etapaForm.local} onChange={(e) => setEtapaForm({ ...etapaForm, local: e.target.value })} placeholder="Ex.: Ginásio do Maracanãzinho" /></div>
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn" onClick={salvarEtapa}>Salvar etapa</button>
                <button className="btn ghost" onClick={() => setEtapaForm(null)}>Cancelar</button>
              </div>
            </div>
          )}

          {!etapas.length && <p>Nenhuma etapa ainda. Toque em “Adicionar etapa”.</p>}

          {etapas.map((etapa) => {
            const resultados = db.resultadosCampeonato
              .filter((r) => r.etapaId === etapa.id)
              .sort((a, b) => a.colocacao - b.colocacao)
            return (
              <div key={etapa.id} className="card">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <h3>Etapa {etapa.numero} — {etapa.nome}</h3>
                  <div className="row">
                    <button className="btn small dark" onClick={() => { setResForm(null); setEtapaForm(structuredClone(etapa)) }}>Editar etapa</button>
                    <button className="btn small ghost" onClick={() => {
                      if (!confirm(`Excluir a etapa ${etapa.numero} e todas as colocações dela?`)) return
                      update((d) => {
                        d.resultadosCampeonato = d.resultadosCampeonato.filter((r) => r.etapaId !== etapa.id)
                        d.etapasCampeonato = d.etapasCampeonato.filter((e) => e.id !== etapa.id)
                        return d
                      })
                    }}>Excluir etapa</button>
                  </div>
                </div>
                <p>{etapa.data || 'Sem data'} {etapa.local ? `· ${etapa.local}` : ''} · {resultados.length} colocações registradas</p>

                <table><thead><tr><th>Colocação</th><th>Atleta</th><th>Categoria</th><th></th></tr></thead>
                <tbody>{resultados.map((r) => {
                  const a = alunoDe(r.alunoId)
                  return (<tr key={r.id}>
                    <td><strong>{formatarColocacao(r.colocacao)}</strong></td>
                    <td>{a?.nome || '—'}</td>
                    <td>{r.categoria}</td>
                    <td><div className="row">
                      <button className="btn small dark" onClick={() => setResForm({ etapaId: etapa.id, id: r.id, alunoId: r.alunoId, categoria: r.categoria, colocacao: r.colocacao })}>Editar</button>
                      <button className="btn small ghost" onClick={() => {
                        if (confirm('Excluir este resultado?')) update((d) => { d.resultadosCampeonato = d.resultadosCampeonato.filter((x) => x.id !== r.id); return d })
                      }}>Excluir</button>
                    </div></td>
                  </tr>)
                })}</tbody></table>
                {!resultados.length && <p>Nenhuma colocação registrada nesta etapa.</p>}

                {resForm?.etapaId === etapa.id ? (
                  <div className="card">
                    <h3>{db.resultadosCampeonato.some((x) => x.id === resForm.id) ? 'Editar colocação' : 'Nova colocação'}</h3>
                    <label>Atleta</label>
                    <select value={resForm.alunoId} onChange={(e) => setResForm({ ...resForm, alunoId: e.target.value })}>
                      <option value="">Escolher atleta…</option>
                      {alunosAtivos.map((a) => <option key={a.id} value={a.id}>{a.nome} — {a.kyuAtual} · {a.faixaAtual}</option>)}
                    </select>
                    <label>Categoria que competiu (digite livremente)</label>
                    <input value={resForm.categoria} onChange={(e) => setResForm({ ...resForm, categoria: e.target.value })} placeholder="Ex.: Kata Júnior, Kumite -60kg" />
                    <label>Colocação</label>
                    <input type="number" min={1} value={resForm.colocacao} onChange={(e) => setResForm({ ...resForm, colocacao: Number(e.target.value) })} />
                    <p>Vai aparecer como: <strong>{formatarColocacao(resForm.colocacao || 1)}</strong></p>
                    <div className="row" style={{ marginTop: 12 }}>
                      <button className="btn" onClick={salvarResultado}>Salvar colocação</button>
                      <button className="btn ghost" onClick={() => setResForm(null)}>Cancelar</button>
                    </div>
                  </div>
                ) : (
                  <button className="btn small" onClick={() => {
                    if (!alunosAtivos.length) return alert('Cadastre um aluno ativo primeiro.')
                    setEtapaForm(null)
                    setResForm({ etapaId: etapa.id, id: uid(), alunoId: alunosAtivos[0].id, categoria: '', colocacao: 1 })
                  }}>+ Registrar colocação</button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {campeonato && (
        <div className="card"><h2>Resumo por atleta — Campeonato {tipo} {ano}</h2>
          {!resumoPorAtleta.length && <p>Nenhuma colocação registrada neste campeonato ainda.</p>}
          {!!resumoPorAtleta.length && (
          <table><thead><tr><th>Atleta</th><th>Ouro (1º lugar)</th><th>Prata (2º lugar)</th><th>Bronze (3º lugar)</th><th>Total de medalhas</th><th>Melhor colocação</th><th>Colocações</th></tr></thead>
          <tbody>{resumoPorAtleta.map((r) => {
            const a = alunoDe(r.alunoId)
            return (<tr key={r.alunoId}>
              <td>{a?.nome || '—'}</td>
              <td>{r.ouro}</td>
              <td>{r.prata}</td>
              <td>{r.bronze}</td>
              <td><strong>{r.podios}</strong></td>
              <td><strong>{formatarColocacao(r.melhor)}</strong></td>
              <td>{r.colocacoes.map((c) => `Etapa ${c.etapa.numero} — ${c.categoria}: ${formatarColocacao(c.colocacao)}`).join(' · ')}</td>
            </tr>)
          })}</tbody>
          <tfoot><tr>
            <td><strong>Total</strong></td>
            <td><strong>{totaisMedalhas.ouro}</strong></td>
            <td><strong>{totaisMedalhas.prata}</strong></td>
            <td><strong>{totaisMedalhas.bronze}</strong></td>
            <td><strong>{totaisMedalhas.total}</strong></td>
            <td>—</td>
            <td>{resultadosDoCampeonato.length} resultados</td>
          </tr></tfoot></table>
          )}
        </div>
      )}

      {db.campeonatos.length > 0 && (
        <div className="card"><h2>Todos os campeonatos</h2>
          <ul>{[...db.campeonatos].sort((a, b) => b.ano - a.ano || a.tipo.localeCompare(b.tipo)).map((c) => (
            <li key={c.id}>
              <button className="btn small ghost" onClick={() => { setTipo(c.tipo); setAno(c.ano) }}>
                Campeonato {c.tipo} {c.ano}
              </button>
              {' '}· {db.etapasCampeonato.filter((e) => e.campeonatoId === c.id).length} etapas · {db.resultadosCampeonato.filter((r) => db.etapasCampeonato.some((e) => e.id === r.etapaId && e.campeonatoId === c.id)).length} resultados
            </li>
          ))}</ul>
        </div>
      )}

      {imprimindo && (
        <AreaImpressao>
          <h1>KARATE DIEGO SANTOS — Escola de Karatê</h1>
          <h2>Ranking dos campeonatos — {ano}</h2>
          <p>Impresso em {dataBR(hojeISO())}</p>
          {(['Estadual', 'Brasileiro'] as TipoCampeonato[]).map((tipoC) => {
            const camp = db.campeonatos.find((c) => c.tipo === tipoC && c.ano === ano)
            const ranking = camp ? rankingDoCampeonato(camp.id) : []
            return (
              <div key={tipoC}>
                <h3>Campeonato {tipoC} {ano}</h3>
                {!ranking.length && <p>Sem colocações registradas.</p>}
                {!!ranking.length && (
                  <table><thead><tr><th>Posição</th><th>Atleta</th><th>Ouro</th><th>Prata</th><th>Bronze</th><th>Total</th></tr></thead>
                  <tbody>{ranking.map((r, i) => (
                    <tr key={r.alunoId}>
                      <td>{i + 1}º</td>
                      <td>{r.nome}</td>
                      <td>{r.ouro}</td>
                      <td>{r.prata}</td>
                      <td>{r.bronze}</td>
                      <td><strong>{r.total}</strong></td>
                    </tr>
                  ))}</tbody></table>
                )}
              </div>
            )
          })}
        </AreaImpressao>
      )}
    </div>
  )
}

/** Aba Usuários: o administrador cria novos usuários de login.
 * A criação usa um segundo client Supabase isolado (sessão só em
 * memória): a sessão do administrador logado não é trocada nem
 * encerrada. O login criado fica no Supabase Auth; aqui fica só o
 * registro (nome, e-mail, papel, quem criou e quando). */
function UsuariosTab({ db, update, usuarioAtual }: { db: DB; update: (fn: (d: DB) => DB) => void; usuarioAtual: string }) {
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [papel, setPapel] = useState<PapelUsuario>('Usuário comum')
  const [msg, setMsg] = useState('')
  const [criando, setCriando] = useState(false)
  const [acaoMsg, setAcaoMsg] = useState('')

  const criarUsuario = async () => {
    const emailNorm = email.trim().toLowerCase()
    if (!nome.trim()) { setMsg('Informe o nome do usuário.'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) { setMsg('Informe um e-mail válido.'); return }
    if (senha.length < 6) { setMsg('A senha precisa ter ao menos 6 caracteres.'); return }
    if (db.usuariosRegistrados.some((u) => u.email.toLowerCase() === emailNorm)) { setMsg('Já existe um usuário registrado com este e-mail.'); return }
    const clienteIsolado = criarClienteAuthIsolado()
    if (!clienteIsolado) { setMsg('O Supabase não está configurado neste aparelho, então não é possível criar usuários de login.'); return }
    setCriando(true); setMsg('')
    try {
      const { data, error } = await clienteIsolado.auth.signUp({
        email: emailNorm,
        password: senha,
        options: { data: { nome: nome.trim(), papel } },
      })
      if (error) {
        const m = error.message
        setMsg(
          m.includes('User already registered') ? 'Já existe um usuário com este e-mail.'
          : m.includes('Password should be at least 6 characters') ? 'A senha precisa ter ao menos 6 caracteres.'
          : m.includes('Unable to validate email address') || m.includes('Invalid email') ? 'E-mail inválido.'
          : m.includes('Signup is disabled') ? 'O cadastro de novos usuários está desativado no Supabase.'
          : `Não foi possível criar o usuário: ${m}`,
        )
        return
      }
      // E-mail já cadastrado: o Supabase não devolve erro, mas devolve
      // o usuário sem identidades (para não revelar que ele existe).
      if (data.user && (data.user.identities?.length ?? 0) === 0) {
        setMsg('Já existe um usuário com este e-mail.')
        return
      }
      if (!data.user) { setMsg('Não foi possível criar o usuário. Tente novamente.'); return }
      const registro: UsuarioRegistrado = {
        id: isUuid(data.user.id) ? data.user.id : uid(),
        email: emailNorm,
        nome: nome.trim(),
        papel,
        criadoEm: hojeISO(),
        criadoPor: usuarioAtual,
      }
      update((d) => { d.usuariosRegistrados.push(registro); return d })
      setMsg(data.session
        ? 'Usuário criado e já pode entrar.'
        : `Usuário criado. Um e-mail de confirmação foi enviado para ${emailNorm}; o novo usuário precisa confirmar antes do primeiro acesso.`)
      setNome(''); setEmail(''); setSenha(''); setPapel('Usuário comum')
    } catch (e) {
      setMsg(`Não foi possível criar o usuário: ${e instanceof Error ? e.message : 'erro desconhecido'}`)
    } finally {
      setCriando(false)
    }
  }

  const enviarRedefinicao = async (u: UsuarioRegistrado) => {
    if (!supabase) return
    setAcaoMsg('')
    const { error } = await supabase.auth.resetPasswordForEmail(u.email)
    setAcaoMsg(error ? `Não foi possível enviar o e-mail para ${u.email}: ${error.message}` : `E-mail de redefinição de senha enviado para ${u.email}.`)
  }

  const removerDoRegistro = (u: UsuarioRegistrado) => {
    if (!confirm(`Remover ${u.nome} (${u.email}) do registro? Atenção: isso apaga SÓ o registro da lista. O login continua existindo no Supabase e só pode ser removido em Authentication → Users no painel do Supabase.`)) return
    update((d) => { d.usuariosRegistrados = d.usuariosRegistrados.filter((x) => x.id !== u.id); return d })
    setAcaoMsg(`${u.nome} foi removido do registro. O login dele continua existindo no Supabase.`)
  }

  return (
    <div>
      <div className="card"><h2>Criar usuário</h2>
        <p>Cria um login novo para entrar no sistema. O usuário aparece na lista abaixo e já pode entrar com o e-mail e a senha definidos aqui.</p>
        {!isSupabaseConfigured && <div className="banner">A criação de usuários precisa do Supabase configurado. Neste aparelho o app está em modo local, então não é possível criar logins aqui.</div>}
        <label>Nome</label><input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do usuário" disabled={!isSupabaseConfigured} />
        <label>E-mail</label><input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" disabled={!isSupabaseConfigured} />
        <label>Senha (mínimo 6 caracteres)</label><input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} disabled={!isSupabaseConfigured} />
        <label>Papel</label>
        <select value={papel} onChange={(e) => setPapel(e.target.value as PapelUsuario)} disabled={!isSupabaseConfigured}>
          <option value="Usuário comum">Usuário comum — vê tudo, menos o Financeiro</option>
          <option value="Administrador">Administrador — vê tudo, incluindo o Financeiro</option>
        </select>
        {msg && <p>{msg}</p>}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={criarUsuario} disabled={!isSupabaseConfigured || criando}>{criando ? 'Criando…' : 'Criar usuário'}</button>
        </div>
      </div>

      <div className="card"><h2>Usuários registrados ({db.usuariosRegistrados.length})</h2>
        <p style={{ fontSize: 13 }}>Administradores iniciais (criados no painel do Supabase): {ADMIN_EMAILS.join(', ')}.</p>
        {acaoMsg && <p>{acaoMsg}</p>}
        {db.usuariosRegistrados.length ? (
          <table><thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Criado em</th><th>Criado por</th><th></th></tr></thead>
          <tbody>{[...db.usuariosRegistrados].sort((a, b) => a.nome.localeCompare(b.nome)).map((u) => (
            <tr key={u.id}>
              <td>{u.nome}</td>
              <td>{u.email}</td>
              <td>{u.papel}</td>
              <td>{dataBR(u.criadoEm)}</td>
              <td>{u.criadoPor || '—'}</td>
              <td><div className="row">
                <button className="btn small dark" onClick={() => enviarRedefinicao(u)}>Enviar e-mail de redefinição de senha</button>
                <button className="btn small ghost" onClick={() => removerDoRegistro(u)}>Remover do registro</button>
              </div></td>
            </tr>
          ))}</tbody></table>
        ) : (
          <p>Nenhum usuário criado no app ainda.</p>
        )}
        <p style={{ fontSize: 13 }}>“Remover do registro” apaga só o registro desta lista. O login continua existindo no Supabase e só pode ser removido em Authentication → Users no painel do Supabase.</p>
      </div>
    </div>
  )
}
