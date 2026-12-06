export type Faixa =
  | 'Branca'
  | 'Branca ponta amarela'
  | 'Amarela'
  | 'Vermelha'
  | 'Laranja'
  | 'Verde'
  | 'Roxa'
  | 'Marrom'
  | 'Preta'

export interface KyuFaixa {
  kyu: string
  faixa: Faixa
}

/** Ordem oficial do KARATE DIEGO SANTOS. Não há faixa azul: ela foi substituída pela verde.
 *  Apenas um Kyu de faixa marrom: o 1º Kyu. Depois dele vem direto o Dan.
 *  Numeração nova (confirmada): 8º Branca, 7º Branca ponta amarela,
 *  6º Amarela, 5º Vermelha, 4º Laranja, 3º Verde, 2º Roxa, 1º Marrom, Dan Preta. */
export const ORDEM_FAIXAS: KyuFaixa[] = [
  { kyu: '8º Kyu', faixa: 'Branca' },
  { kyu: '7º Kyu', faixa: 'Branca ponta amarela' },
  { kyu: '6º Kyu', faixa: 'Amarela' },
  { kyu: '5º Kyu', faixa: 'Vermelha' },
  { kyu: '4º Kyu', faixa: 'Laranja' },
  { kyu: '3º Kyu', faixa: 'Verde' },
  { kyu: '2º Kyu', faixa: 'Roxa' },
  { kyu: '1º Kyu', faixa: 'Marrom' },
  { kyu: 'Dan', faixa: 'Preta' },
]

export const faixaDeKyu = (kyu: string): Faixa =>
  ORDEM_FAIXAS.find((k) => k.kyu === kyu)?.faixa ?? 'Branca'

export interface Responsavel {
  nome: string
  parentesco: string
  telefone: string
  whatsapp: string
  email: string
}

export interface Graduacao {
  id: string
  kyu: string
  faixa: Faixa
  data: string
}

export interface Documento {
  tipo: 'CPF' | 'RG'
  numero: string
  imagemNome?: string
  imagemDataUrl?: string
}

export interface Aluno {
  id: string
  nome: string
  dataNascimento: string
  telefone: string
  whatsapp: string
  email: string
  endereco: string
  cidade: string
  cep: string
  fotoDataUrl?: string
  fotoNome?: string
  cpfNumero: string
  rgNumero: string
  cpfImagemNome?: string
  cpfImagemDataUrl?: string
  rgImagemNome?: string
  rgImagemDataUrl?: string
  responsavel1: Responsavel
  responsavel2: Responsavel
  turmaId: string
  kyuAtual: string
  faixaAtual: Faixa
  dataGraduacaoAtual: string
  graduacoes: Graduacao[]
  mensalidadeValor: number
  ativo: boolean
  criadoEm: string
}

export interface Turma {
  id: string
  nome: string
  dias: string
  horarioInicio: string
  horarioFim: string
  sensei: string
  capacidade: number
}

export type PapelProfessor = 'Professor' | 'Estagiário'

export interface Professor {
  id: string
  nome: string
  telefone: string
  whatsapp: string
  email: string
  kyuAtual: string
  faixaAtual: Faixa
  dataGraduacaoAtual: string
  graduacoes: Graduacao[]
  papel: PapelProfessor
  ativo: boolean
  criadoEm: string
}

export interface Presenca {
  id: string
  turmaId: string
  data: string
  alunoId: string
  presente: boolean
}

export type StatusPagamento = 'pendente' | 'pago' | 'atrasado'

export interface Mensalidade {
  id: string
  alunoId: string
  competencia: string // YYYY-MM
  valor: number
  vencimento: string
  status: StatusPagamento
  pagoEm?: string
}

export interface ParcelaExame {
  id: string
  exameId: string
  numero: number
  valor: number
  vencimento: string
  status: StatusPagamento
  pagoEm?: string
}

export interface ExameFaixa {
  id: string
  alunoId: string
  kyu: string
  faixa: Faixa
  dataExame: string
  valorTotal: number
  parcelas: number
  primeiroVencimento: string
  parcelasDetalhe: ParcelaExame[]
  criadoEm: string
}

export type StatusConvocacao = 'aguardando' | 'confirmado' | 'nao_vai'

export interface Convocacao {
  id: string
  alunoId: string
  kyu: string
  faixa: Faixa
  data: string
  horario: string
  local: string
  observacoes: string
  imagemDataUrl?: string
  imagemNome?: string
  conviteEnviado: boolean
  dataEnvioConvite?: string
  statusConfirmacao: StatusConvocacao
  infoConfirmacao: string
  dataConfirmacao?: string
}

export interface DB {
  turmas: Turma[]
  alunos: Aluno[]
  professores: Professor[]
  presencas: Presenca[]
  mensalidades: Mensalidade[]
  contasDiversas: ContaDiversa[]
  exames: ExameFaixa[]
  convocacoes: Convocacao[]
  campeonatos: Campeonato[]
  etapasCampeonato: EtapaCampeonato[]
  resultadosCampeonato: ResultadoCampeonato[]
  usuariosRegistrados: UsuarioRegistrado[]
}

/** Contas diversas do financeiro: receitas e despesas fora de
 * mensalidades e exames de faixa (ex.: aluguel do dojo, material,
 * inscrições, venda de kimono). */
export type TipoContaDiversa = 'receita' | 'despesa'
export type StatusContaDiversa = 'pendente' | 'pago'

export interface ContaDiversa {
  id: string
  descricao: string
  tipo: TipoContaDiversa
  valor: number
  vencimento: string // YYYY-MM-DD
  status: StatusContaDiversa
  pagoEm?: string
  observacao?: string
}

/** Campeonatos que a escola disputa no ano: Estadual e Brasileiro.
 * Cada campeonato tem um ano e até 6 etapas. */
export type TipoCampeonato = 'Estadual' | 'Brasileiro'

export interface Campeonato {
  id: string
  tipo: TipoCampeonato
  ano: number
  criadoEm: string
}

export interface EtapaCampeonato {
  id: string
  campeonatoId: string
  numero: number // 1 a 6
  nome: string
  data: string
  local: string
  criadoEm: string
}

/** Colocação de um atleta numa etapa. A categoria é texto livre
 * (ex.: "Kata Júnior", "Kumite -60kg") — não há lista fixa. */
export interface ResultadoCampeonato {
  id: string
  etapaId: string
  alunoId: string
  categoria: string
  colocacao: number // 1 = 1º lugar, 2 = 2º lugar, ...
  criadoEm: string
}

/** Papel do usuário de login: Administrador vê tudo; Usuário comum
 * vê tudo MENOS o Financeiro (aba Pagamentos e os cartões de resumo
 * financeiro da página inicial). */
export type PapelUsuario = 'Administrador' | 'Usuário comum'

/** Usuários de login criados dentro do app (aba Usuários).
 * O login em si vive no Supabase Auth; aqui fica só o registro
 * (nome, e-mail, papel, quem criou e quando), usado também para liberar
 * o acesso na tela de login. Remover daqui NÃO apaga o login. */
export interface UsuarioRegistrado {
  id: string
  email: string
  nome: string
  papel: PapelUsuario
  criadoEm: string
  criadoPor: string
}

export const ADMIN_EMAILS = [
  'diegoqjim@gmail.com',
  'digovysk@gmail.com',
  'digovysk@hotmail.com',
]
