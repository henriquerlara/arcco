<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter, RouterLink } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import {
  ArrowLeft,
  Trash2,
  User,
  Calendar,
  Flag,
  MessageSquare,
  Send,
  GitBranch,
  Check,
  Paperclip,
  Pencil,
  Handshake,
  X,
} from 'lucide-vue-next';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import ModalConfirmacao from '@/components/compartilhados/ModalConfirmacao.vue';
import Skeleton from '@/components/compartilhados/Skeleton.vue';
import BadgeStatus from '@/components/compartilhados/BadgeStatus.vue';
import Badge from '@/components/ui/Badge.vue';
import Card from '@/components/ui/Card.vue';
import CardHeader from '@/components/ui/CardHeader.vue';
import CardTitle from '@/components/ui/CardTitle.vue';
import CardContent from '@/components/ui/CardContent.vue';
import Button from '@/components/ui/Button.vue';
import Dialog from '@/components/ui/Dialog.vue';
import Label from '@/components/ui/Label.vue';
import AjudaTermo from '@/components/ui/AjudaTermo.vue';
import Textarea from '@/components/ui/Textarea.vue';
import Input from '@/components/ui/Input.vue';
import {
  servicoOportunidades,
  servicoFunil,
  servicoCamposPersonalizados,
  servicoConversas,
  servicoArquivos,
  servicoContatos,
} from '@/services';
import PainelOrcamento from './PainelOrcamento.vue';
import PainelPedidos from './PainelPedidos.vue';
import SeletorContato from '@/components/formularios/SeletorContato.vue';
import Select from '@/components/ui/Select.vue';
import {
  formatarMoeda,
  formatarData,
  formatarDataHora,
  parsearMoeda,
} from '@/composables/formatadores';
import { lerAjustes } from '@/composables/ajustes';
import { useNotificacao } from '@/composables/useNotificacao';
import { useAutenticacaoStore } from '@/stores/autenticacao';
import {
  ChaveEtapaSistema,
  COLUNAS_PRE_VENDA,
  OrigemNegocio,
  PerfilUsuario,
  PermissaoComercial,
} from '@arcco/contratos';
import type {
  EtapaFunil,
  HistoricoEtapaOportunidade,
  Oportunidade,
  OrigemHistoricoEtapa,
} from '@/types';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { criarErrosFormulario } from '@/composables/useErrosFormulario';
const ROTULO_ORIGEM: Record<OrigemHistoricoEtapa, string> = {
  CRIACAO: 'Criação',
  MANUAL: 'Manual',
  CHATBOT: 'Chatbot',
  ORCAMENTO_WHATSAPP: 'Orçamento WhatsApp',
};
function rotuloOrigem(origem: string): string {
  return ROTULO_ORIGEM[origem as OrigemHistoricoEtapa] ?? origem;
}
type EstadoPasso = 'feita' | 'atual' | 'futura';
interface PassoProcesso {
  etapa: EtapaFunil;
  estado: EstadoPasso;
  chegada?: HistoricoEtapaOportunidade;
}
const rota = useRoute();
const router = useRouter();
const queryClient = useQueryClient();
const auth = useAutenticacaoStore();
const { notificarErro, sucesso } = useNotificacao();
const podeExcluir = computed(() =>
  auth.temPerfil(PerfilUsuario.PROPRIETARIO, PerfilUsuario.GESTOR, PerfilUsuario.VENDEDOR),
);
const id = computed(() => rota.params.id as string);
const confirmarExclusao = ref(false);
const excluindo = ref(false);
const modalOrcamentoAberto = ref(false);
const textoOrcamento = ref('');
const valorOrcamento = ref('');
const arquivoOrcamento = ref<File | null>(null);
const inputArquivoOrcamento = ref<HTMLInputElement | null>(null);
const enviandoOrcamento = ref(false);
const movendoEtapaId = ref<string | null>(null);
const modalPerdaAberto = ref(false);
const motivoPerda = ref('');
const etapaPerdaPendenteId = ref<string | null>(null);
const valorNegocio = ref('');
const salvandoValor = ref(false);
const modalParceirosAberto = ref(false);
const salvandoParceiros = ref(false);
const formParceiros = ref({
  origemNegocio: OrigemNegocio.CLIENTE_DIRETO as string,
  parceiroId: null as string | null,
  parceiroNome: '' as string,
  rtNegocio: '',
  parceiro2Id: null as string | null,
  parceiro2Nome: '' as string,
  rtNegocio2: '',
});
const erros = criarErrosFormulario();
const podeVerComissoes = computed(() =>
  auth.temPermissaoComercial(PermissaoComercial.VER_COMISSOES),
);
const opcoesOrigemNegocio = [
  { valor: OrigemNegocio.CLIENTE_DIRETO, rotulo: 'Cliente direto' },
  { valor: OrigemNegocio.VIA_PARCEIRO, rotulo: 'Via parceiro' },
];
const origemRotulo = computed(() => {
  const atual = op.value;
  if (!atual?.origemNegocio) return null;
  if (atual.origemNegocio === 'CLIENTE_DIRETO') return 'Cliente direto';
  if (atual.origemNegocio === 'VIA_PARCEIRO') return 'Via parceiro';
  return null;
});
const linhasParceiros = computed(() => {
  const atual = op.value;
  if (!atual || atual.origemNegocio !== 'VIA_PARCEIRO') return [];
  const linhas: Array<{
    id: string;
    nome: string;
    rt: number | null;
  }> = [];
  if (atual.parceiro) {
    linhas.push({
      id: atual.parceiro.id,
      nome: atual.parceiro.nome,
      rt: atual.rtNegocio != null ? Number(atual.rtNegocio) : null,
    });
  }
  if (atual.parceiro2) {
    linhas.push({
      id: atual.parceiro2.id,
      nome: atual.parceiro2.nome,
      rt: atual.rtNegocio2 != null ? Number(atual.rtNegocio2) : null,
    });
  }
  return linhas;
});
const { data, isLoading, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['oportunidade', id.value]),
  queryFn: () => servicoOportunidades.obter(id.value),
});
const op = computed(() => data.value);
/** Orçamento vigente ou, se não houver, o mais recente — fonte dos itens/valor na tela. */
const orcamentoResumo = computed(() => {
  const lista = op.value?.orcamentos ?? [];
  if (!lista.length) return null;
  return lista.find((o) => o.vigente) ?? lista[0] ?? null;
});
/** COMERCIAL: pré-venda é derivada; etapa gravada pode ficar defasada após conversão. */
const rotuloSituacao = computed(() => {
  const atual = op.value;
  if (!atual?.etapa) return '';
  if (atual.etapa.tipo === 'PERDIDA' || atual.etapa.chaveSistema === 'PERDIDO') {
    return 'Perdido';
  }
  const orcs = atual.orcamentos ?? [];
  const temAberto = orcs.some(
    (o) => o.status === 'RASCUNHO' || o.status === 'ENVIADO' || o.status === 'ACEITO',
  );
  if (temAberto) return 'Orçamento em aberto';
  if (orcs.some((o) => o.status === 'CONVERTIDO')) return 'Em pós-venda (pedido gerado)';
  return 'Novo contato';
});
const arquivosQuery = useQuery({
  queryKey: computed(() => ['arquivos', 'oportunidade', id.value]),
  queryFn: () => servicoArquivos.listar(undefined, id.value),
  enabled: computed(() => Boolean(id.value)),
});
const abrindoArquivoId = ref<string | null>(null);
async function abrirArquivoPedido(arquivoId: string) {
  if (abrindoArquivoId.value) return;
  abrindoArquivoId.value = arquivoId;
  try {
    await servicoArquivos.abrir(arquivoId);
  } catch (erro) {
    notificarErro(erro);
  } finally {
    abrindoArquivoId.value = null;
  }
}
function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
const emEtapaOrcamento = computed(() => op.value?.etapa?.chaveSistema === 'QUALIFICACAO');
const emNegociacao = computed(() => op.value?.etapa?.chaveSistema === 'NEGOCIACAO');
const funilQuery = useQuery({
  queryKey: ['etapas-funil'],
  queryFn: () => servicoFunil.listar(),
  enabled: computed(() => auth.temModulo('config_avancada')),
  staleTime: 60000,
});
const etapaPerdida = computed(() =>
  (funilQuery.data.value ?? []).find((e) => e.ativo && e.tipo === 'PERDIDA'),
);
const camposQuery = useQuery({
  queryKey: ['campos-oportunidade'],
  queryFn: () => servicoCamposPersonalizados.listar('OPORTUNIDADE'),
  enabled: computed(() => auth.temModulo('config_avancada')),
  staleTime: 60000,
});
const ROTULOS_INFO_BOT: Record<string, string> = {
  tipo_solicitacao: 'Tipo de solicitação',
  codigo_orcamento: 'Código do orçamento',
  ajuste_solicitado: 'O que deve mudar',
  ajuste_status: 'Status do ajuste',
  cpf: 'CPF',
  cadastro: 'Cadastro',
  endereco_obra: 'Endereço do projeto',
  possui_projeto: 'Possui projeto/lista?',
  arquivo_lista: 'Arquivo/lista',
};
const rotuloCampo = computed(() => {
  const mapa = new Map((camposQuery.data.value ?? []).map((c) => [c.chave, c.rotulo]));
  return (chave: string) => mapa.get(chave) ?? ROTULOS_INFO_BOT[chave] ?? chave;
});
const ORDEM_INFO_BOT = [
  'tipo_solicitacao',
  'codigo_orcamento',
  'ajuste_solicitado',
  'ajuste_status',
  'cpf',
  'cadastro',
  'endereco_obra',
  'possui_projeto',
  'arquivo_lista',
];
const infosPedido = computed(() => {
  const dados = op.value?.dadosPersonalizados ?? {};
  const entradas = Object.entries(dados).filter(
    ([chave, v]) =>
      chave !== 'arquivo_id' &&
      chave !== 'arquivo_lista' &&
      chave !== 'orcamento_arquivo_id' &&
      chave !== 'ajustes' &&
      chave !== 'ajuste_status' &&
      chave !== 'ajuste_solicitado' &&
      v !== undefined &&
      v !== null &&
      v !== '',
  );
  return entradas.sort(([a], [b]) => {
    const ia = ORDEM_INFO_BOT.indexOf(a);
    const ib = ORDEM_INFO_BOT.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
});
const ehPedidoAjuste = computed(() =>
  String(op.value?.dadosPersonalizados?.tipo_solicitacao ?? '')
    .toLowerCase()
    .includes('ajuste'),
);
const ajustesPedido = computed(() =>
  lerAjustes(op.value?.dadosPersonalizados, op.value?.descricao),
);
const arquivosPedido = computed(() => {
  const dados = op.value?.dadosPersonalizados ?? {};
  const idLista = dados.arquivo_id != null ? String(dados.arquivo_id) : '';
  const idOrcamento = dados.orcamento_arquivo_id != null ? String(dados.orcamento_arquivo_id) : '';
  const nomeLista = String(dados.arquivo_lista ?? '').trim();
  type Item = {
    id: string;
    nome: string;
    tamanho: number;
    tipo: 'lista' | 'orcamento';
  };
  const mapa = new Map<string, Item>();
  const classificar = (arquivo: {
    id: string;
    nome: string;
    tamanho: number;
    entidade?: string | null;
    enviadoPorId?: string | null;
  }): 'lista' | 'orcamento' => {
    if (arquivo.entidade === 'ORCAMENTO' || arquivo.id === idOrcamento) return 'orcamento';
    if (arquivo.entidade === 'LISTA_MATERIAIS' || arquivo.id === idLista) return 'lista';
    if (arquivo.enviadoPorId) return 'orcamento';
    return 'lista';
  };
  for (const arquivo of arquivosQuery.data.value ?? []) {
    mapa.set(arquivo.id, {
      id: arquivo.id,
      nome: arquivo.nome,
      tamanho: arquivo.tamanho,
      tipo: classificar(arquivo),
    });
  }
  if (idLista && !mapa.has(idLista)) {
    mapa.set(idLista, { id: idLista, nome: nomeLista || 'Arquivo', tamanho: 0, tipo: 'lista' });
  }
  if (idOrcamento && !mapa.has(idOrcamento)) {
    mapa.set(idOrcamento, { id: idOrcamento, nome: 'Orçamento', tamanho: 0, tipo: 'orcamento' });
  }
  const vistos = new Set<string>();
  const unicos: Item[] = [];
  for (const item of mapa.values()) {
    const chave = `${item.tipo}|${item.nome}|${item.tamanho}`;
    if (vistos.has(item.id) || vistos.has(chave)) continue;
    vistos.add(item.id);
    vistos.add(chave);
    unicos.push(item);
  }
  return unicos;
});
const textoListaMateriais = computed(() => {
  const dados = op.value?.dadosPersonalizados ?? {};
  const texto = String(dados.arquivo_lista ?? dados.lista_materiais ?? '').trim();
  if (!texto) return '';
  const idLista = dados.arquivo_id != null ? String(dados.arquivo_id).trim() : '';
  if (idLista) return '';
  const nomesArquivo = arquivosPedido.value
    .filter((item) => item.tipo === 'lista')
    .map((item) => item.nome);
  if (nomesArquivo.includes(texto)) return '';
  return texto;
});
const gruposArquivosPedido = computed(() =>
  [
    {
      tipo: 'lista',
      titulo: 'Lista de materiais',
      itens: arquivosPedido.value.filter((item) => item.tipo === 'lista'),
      texto: textoListaMateriais.value,
    },
  ].filter((grupo) => grupo.itens.length > 0 || Boolean(grupo.texto)),
);
const temPedidoCliente = computed(
  () =>
    Boolean(op.value?.descricao?.trim()) ||
    infosPedido.value.length > 0 ||
    ajustesPedido.value.length > 0 ||
    arquivosPedido.value.some((item) => item.tipo === 'lista') ||
    Boolean(textoListaMateriais.value),
);
const todosAjustesCorrigidos = computed(
  () =>
    ehPedidoAjuste.value &&
    ajustesPedido.value.length > 0 &&
    ajustesPedido.value.every((item) => item.status === 'corrigido'),
);
const marcandoAjusteId = ref<string | null>(null);
function formatarValorCampo(_chave: string, valor: unknown): string {
  return String(valor ?? '');
}
async function marcarAjusteCorrigido(ajusteId: string) {
  if (!op.value || marcandoAjusteId.value) return;
  marcandoAjusteId.value = ajusteId;
  try {
    await servicoOportunidades.marcarAjusteCorrigido(op.value.id, ajusteId);
    sucesso('Ajuste marcado como corrigido.');
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['pipeline'] });
    await queryClient.invalidateQueries({ queryKey: ['atividades'] });
  } catch (e) {
    notificarErro(e);
  } finally {
    marcandoAjusteId.value = null;
  }
}
/** Chegada mais recente em cada etapa (para data no stepper). */
const chegadaPorEtapa = computed(() => {
  const mapa = new Map<string, HistoricoEtapaOportunidade>();
  for (const item of op.value?.historicoEtapas ?? []) {
    mapa.set(item.etapaId, item);
  }
  return mapa;
});
const temOrcamentoAberto = computed(() =>
  (op.value?.orcamentos ?? []).some(
    (o) => o.status === 'RASCUNHO' || o.status === 'ENVIADO' || o.status === 'ACEITO',
  ),
);
const temPedidoGerado = computed(() =>
  (op.value?.orcamentos ?? []).some((o) => o.status === 'CONVERTIDO'),
);
const negocioPerdido = computed(() => {
  const e = op.value?.etapa;
  return e?.tipo === 'PERDIDA' || e?.chaveSistema === ChaveEtapaSistema.PERDIDO;
});
/** COMERCIAL: negócio já só aparece na pós-venda (pedido), sem ORC aberto. */
const emPosVendaComercial = computed(
  () => temPedidoGerado.value && !temOrcamentoAberto.value && !negocioPerdido.value,
);
/**
 * Linha do tempo do funil.
 * Colunas de pré-venda do kanban padrão.
 */
const passosProcesso = computed<PassoProcesso[]>(() => {
  const etapas = (funilQuery.data.value ?? []).filter((e) => e.ativo);
  const atual = op.value?.etapa;
  if (!atual) return [];
  {
    const porChave = new Map(
      etapas
        .filter(
          (e) =>
            e.chaveSistema && (COLUNAS_PRE_VENDA as readonly string[]).includes(e.chaveSistema),
        )
        .map((e) => [e.chaveSistema as string, e]),
    );
    const passos: PassoProcesso[] = [];
    for (const chave of COLUNAS_PRE_VENDA) {
      const etapa = porChave.get(chave);
      if (!etapa) continue;
      let estado: EstadoPasso = 'futura';
      if (chave === ChaveEtapaSistema.NOVO_CONTATO) {
        estado =
          negocioPerdido.value || temOrcamentoAberto.value || temPedidoGerado.value
            ? 'feita'
            : 'atual';
      } else if (chave === ChaveEtapaSistema.ORCAMENTO_EM_ABERTO) {
        if (temOrcamentoAberto.value) estado = 'atual';
        else if (temPedidoGerado.value || negocioPerdido.value) estado = 'feita';
        else estado = 'futura';
      } else if (chave === ChaveEtapaSistema.PERDIDO) {
        if (temPedidoGerado.value && !negocioPerdido.value) continue;
        estado = negocioPerdido.value ? 'atual' : 'futura';
      }
      passos.push({
        etapa,
        estado,
        chegada: chegadaPorEtapa.value.get(etapa.id),
      });
    }
    return passos;
  }
});
async function irParaEtapa(etapaId: string, motivoInformado?: string) {
  if (!op.value || etapaId === op.value.etapaId || movendoEtapaId.value) return;
  const destino = (funilQuery.data.value ?? []).find((e) => e.id === etapaId);
  let motivo: string | undefined;
  if (destino?.tipo === 'PERDIDA') {
    const texto = motivoInformado?.trim() ?? '';
    if (!texto) {
      etapaPerdaPendenteId.value = etapaId;
      motivoPerda.value = '';
      delete erros.motivoPerda;
      modalPerdaAberto.value = true;
      return;
    }
    motivo = texto;
  }
  movendoEtapaId.value = etapaId;
  try {
    await servicoOportunidades.mover(id.value, etapaId, motivo);
    sucesso(`Etapa atualizada para ${destino?.nome ?? 'selecionada'}.`);
    modalPerdaAberto.value = false;
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['pipeline'] });
  } catch (e) {
    notificarErro(e);
  } finally {
    movendoEtapaId.value = null;
  }
}
async function confirmarPerda() {
  const etapaId = etapaPerdaPendenteId.value ?? etapaPerdida.value?.id;
  if (!etapaId) return;
  delete erros.motivoPerda;
  if (!motivoPerda.value.trim()) {
    erros.motivoPerda = 'Informe o motivo da perda';
    return;
  }
  await irParaEtapa(etapaId, motivoPerda.value);
}
function montarTextoOrcamento(oportunidade: Oportunidade, valor?: number | null): string {
  const nome = oportunidade.contato?.nome?.split(' ')[0] || 'olá';
  const linhas: string[] = [
    `Olá, ${nome}! Segue o orçamento referente ao pedido *${oportunidade.codigo}*`,
    '',
  ];
  const valorFinal = valor ?? oportunidade.valorEstimado;
  if (valorFinal != null) {
    linhas.push(`Valor: *${formatarMoeda(valorFinal)}*`);
  }
  if (oportunidade.codigoOrcamento) {
    linhas.push(`Código: ${oportunidade.codigoOrcamento}`);
  }
  const pedido: string[] = [];
  if (oportunidade.descricao?.trim()) {
    pedido.push(oportunidade.descricao.trim());
  }
  for (const [chave, valorCampo] of Object.entries(oportunidade.dadosPersonalizados ?? {})) {
    if (chave === 'arquivo_id') continue;
    if (valorCampo === undefined || valorCampo === null || valorCampo === '') continue;
    pedido.push(`${rotuloCampo.value(chave)}: ${valorCampo}`);
  }
  if (pedido.length) {
    linhas.push('', 'Resumo do pedido:', ...pedido);
  }
  linhas.push('', 'Qualquer dúvida, estou à disposição.');
  return linhas.join('\n');
}
watch([op, () => rota.query.enviarOrcamento], ([oportunidade, flag]) => {
  if (!oportunidade || flag !== '1' || modalOrcamentoAberto.value) return;
  if (oportunidade.etapa?.chaveSistema !== 'QUALIFICACAO') {
    const query = { ...rota.query };
    delete query.enviarOrcamento;
    void router.replace({ query });
    return;
  }
  abrirEnviarOrcamento();
  const query = { ...rota.query };
  delete query.enviarOrcamento;
  void router.replace({ query });
});
function formatarValorDigitado(n: number): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}
watch(
  () => op.value?.valorEstimado,
  (valor) => {
    if (salvandoValor.value) return;
    valorNegocio.value = valor != null ? formatarValorDigitado(valor) : '';
  },
  { immediate: true },
);
async function salvarValorNegocio() {
  delete erros.valorNegocio;
  const valor = parsearMoeda(valorNegocio.value);
  if (!valor) {
    erros.valorNegocio = 'Informe um valor válido';
    return;
  }
  if (valor === op.value?.valorEstimado) {
    erros.valorNegocio = 'Altere o valor para salvar';
    return;
  }
  salvandoValor.value = true;
  try {
    await servicoOportunidades.atualizar(id.value, { valorEstimado: valor });
    sucesso('Valor do negócio atualizado.');
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['pipeline'] });
  } catch (e) {
    notificarErro(e);
  } finally {
    salvandoValor.value = false;
  }
}
function iniciarEdicaoParceiros() {
  const atual = op.value;
  if (!atual) return;
  formParceiros.value = {
    origemNegocio: atual.origemNegocio ?? OrigemNegocio.CLIENTE_DIRETO,
    parceiroId: atual.parceiroId ?? null,
    parceiroNome: atual.parceiro?.nome ?? '',
    rtNegocio: atual.rtNegocio != null ? String(atual.rtNegocio) : '',
    parceiro2Id: atual.parceiro2Id ?? null,
    parceiro2Nome: atual.parceiro2?.nome ?? '',
    rtNegocio2: atual.rtNegocio2 != null ? String(atual.rtNegocio2) : '',
  };
  delete erros.parceiroId;
  delete erros.parceiro2Id;
  modalParceirosAberto.value = true;
}
async function onParceiroEdit(contato: { id: string; nome: string }) {
  formParceiros.value.parceiroNome = contato.nome;
  if (!podeVerComissoes.value) return;
  try {
    const p = await servicoContatos.obter(contato.id);
    if (p.rtPadrao != null) formParceiros.value.rtNegocio = String(p.rtPadrao);
  } catch {}
}
async function onParceiro2Edit(contato: { id: string; nome: string }) {
  formParceiros.value.parceiro2Nome = contato.nome;
  if (!podeVerComissoes.value) return;
  try {
    const p = await servicoContatos.obter(contato.id);
    if (p.rtPadrao != null) formParceiros.value.rtNegocio2 = String(p.rtPadrao);
  } catch {}
}
function removerParceiro2() {
  formParceiros.value.parceiro2Id = null;
  formParceiros.value.parceiro2Nome = '';
  formParceiros.value.rtNegocio2 = '';
}
async function salvarParceiros() {
  delete erros.parceiroId;
  delete erros.parceiro2Id;
  const f = formParceiros.value;
  if (f.origemNegocio === OrigemNegocio.VIA_PARCEIRO && !f.parceiroId) {
    erros.parceiroId = 'Selecione o parceiro';
  }
  if (f.parceiro2Id && f.parceiro2Id === f.parceiroId) {
    erros.parceiro2Id = 'Os dois parceiros devem ser diferentes';
  }
  if (erros.parceiroId || erros.parceiro2Id) return;
  salvandoParceiros.value = true;
  try {
    const payload: Record<string, unknown> = {
      origemNegocio: f.origemNegocio,
    };
    if (f.origemNegocio === OrigemNegocio.VIA_PARCEIRO) {
      payload.parceiroId = f.parceiroId;
      payload.parceiro2Id = f.parceiro2Id || null;
      // RT só com VER_COMISSOES — senão o interceptor bloqueia o PATCH.
      if (podeVerComissoes.value) {
        payload.rtNegocio =
          f.rtNegocio !== '' ? Number(String(f.rtNegocio).replace(',', '.')) : null;
        payload.rtNegocio2 = f.parceiro2Id
          ? f.rtNegocio2 !== ''
            ? Number(String(f.rtNegocio2).replace(',', '.'))
            : null
          : null;
      }
    } else {
      payload.parceiroId = null;
      payload.parceiro2Id = null;
    }
    await servicoOportunidades.atualizar(id.value, payload as Partial<Oportunidade>);
    sucesso('Parceiros atualizados.');
    modalParceirosAberto.value = false;
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['pipeline'] });
  } catch (e) {
    notificarErro(e);
  } finally {
    salvandoParceiros.value = false;
  }
}
function irParaOrcamento() {
  document
    .getElementById('painel-orcamento')
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function abrirEnviarOrcamento() {
  if (!op.value) return;
  valorOrcamento.value =
    op.value.valorEstimado != null ? formatarValorDigitado(op.value.valorEstimado) : '';
  arquivoOrcamento.value = null;
  textoOrcamento.value = montarTextoOrcamento(op.value);
  delete erros.valorOrcamento;
  delete erros.textoOrcamento;
  modalOrcamentoAberto.value = true;
}
watch(valorOrcamento, (bruto) => {
  if (!modalOrcamentoAberto.value) return;
  const n = parsearMoeda(bruto);
  if (n == null) return;
  const linha = `Valor: *${formatarMoeda(n)}*`;
  const atual = textoOrcamento.value;
  if (/Valor: \*[^*]+\*/.test(atual)) {
    textoOrcamento.value = atual.replace(/Valor: \*[^*]+\*/, linha);
    return;
  }
  const partes = atual.split('\n');
  const idx = partes.findIndex((p) => p.trim() === '');
  if (idx >= 0) {
    partes.splice(idx + 1, 0, linha);
    textoOrcamento.value = partes.join('\n');
  } else {
    textoOrcamento.value = `${atual}\n\n${linha}`;
  }
});
function aoEscolherArquivo(evento: Event) {
  const input = evento.target as HTMLInputElement;
  arquivoOrcamento.value = input.files?.[0] ?? null;
}
function limparArquivoOrcamento() {
  arquivoOrcamento.value = null;
  if (inputArquivoOrcamento.value) inputArquivoOrcamento.value.value = '';
}
async function enviarOrcamento() {
  const texto = textoOrcamento.value.trim();
  const valor = parsearMoeda(valorOrcamento.value);
  delete erros.valorOrcamento;
  delete erros.textoOrcamento;
  if (!valor) erros.valorOrcamento = 'Informe o valor do orçamento';
  if (!texto) erros.textoOrcamento = 'Informe o texto do orçamento';
  if (erros.valorOrcamento || erros.textoOrcamento || !valor) return;
  enviandoOrcamento.value = true;
  try {
    let arquivoId: string | undefined;
    if (arquivoOrcamento.value) {
      const salvo = await servicoArquivos.enviar(arquivoOrcamento.value, 'ORCAMENTO', id.value);
      arquivoId = salvo.id;
    }
    await servicoConversas.enviarOrcamento(id.value, { texto, valorEstimado: valor, arquivoId });
    sucesso('Orçamento enviado. O negócio avançou para Negociação.');
    modalOrcamentoAberto.value = false;
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['pipeline'] });
    await queryClient.invalidateQueries({ queryKey: ['arquivos', 'oportunidade', id.value] });
  } catch (e) {
    notificarErro(e);
  } finally {
    enviandoOrcamento.value = false;
  }
}
async function excluir() {
  excluindo.value = true;
  try {
    await servicoOportunidades.excluir(id.value);
    sucesso('Negócio excluído.');
    await queryClient.invalidateQueries({ queryKey: ['pipeline'] });
    await router.back();
  } catch (e) {
    notificarErro(e);
  } finally {
    excluindo.value = false;
  }
}
</script>

<template>
  <div class="space-y-5">
    <button
      class="inline-flex items-center gap-1.5 text-sm text-texto-secundario hover:text-texto"
      @click="router.back()"
    >
      <ArrowLeft class="size-4" /> Voltar
    </button>

    <EstadoErro v-if="isError" :erro="error" @tentar-novamente="refetch()" />
    <div v-else-if="isLoading" class="space-y-4">
      <Skeleton class="h-24 w-full" />
      <Skeleton class="h-64 w-full" />
    </div>
    <template v-else-if="op">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p class="text-sm font-medium text-texto-secundario">{{ op.codigo }}</p>
          <h1 class="text-2xl font-semibold tracking-tight text-texto">
            {{ op.titulo && op.titulo !== op.codigo ? op.titulo : op.codigo }}
          </h1>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <BadgeStatus familia="prioridade" :valor="op.prioridade" />
            <span
              v-if="op.etapa"
              class="rounded-sm bg-marfim px-2 py-0.5 text-xs font-medium text-texto"
            >
              {{ rotuloSituacao }}
            </span>
            <span v-if="op.categoria" class="text-sm text-texto-secundario">{{
              op.categoria.nome
            }}</span>
          </div>
          <p v-if="op.obraLogradouro || op.obraCidade" class="mt-2 text-sm text-texto-secundario">
            Obra:
            {{
              [op.obraLogradouro, op.obraNumero, op.obraBairro, op.obraCidade, op.obraUf]
                .filter(Boolean)
                .join(', ')
            }}
          </p>
          <ul v-if="op.anexos?.length" class="mt-2 space-y-1 text-sm text-texto-secundario">
            <li v-for="anexo in op.anexos" :key="anexo.id">
              {{ anexo.nome }}
              <span v-if="anexo.autor"> — {{ anexo.autor.nome }}</span>
            </li>
          </ul>
        </div>
        <div class="flex items-center gap-2">
          <Button
            v-if="emEtapaOrcamento"
            variante="primario"
            title="Montar e enviar orçamento"
            aria-label="Montar e enviar orçamento"
            @click="irParaOrcamento"
          >
            <Send class="size-4" />
            Orçamento
          </Button>
          <Button
            v-if="podeExcluir"
            variante="contorno"
            tamanho="icone"
            @click="confirmarExclusao = true"
          >
            <Trash2 class="size-4 text-erro" />
          </Button>
        </div>
      </div>

      <div class="grid gap-4 lg:grid-cols-3">
        <div class="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle class="flex items-center gap-2">
                <MessageSquare class="size-4 text-dourado-hover" />
                Necessidade do cliente
              </CardTitle>
            </CardHeader>
            <CardContent class="space-y-4">
              <template v-if="temPedidoCliente">
                <div v-if="ehPedidoAjuste && ajustesPedido.length" class="space-y-2">
                  <p class="text-xs font-semibold uppercase tracking-wide text-texto-secundario">
                    O que deve mudar
                  </p>
                  <ul class="space-y-2">
                    <li
                      v-for="(item, indice) in ajustesPedido"
                      :key="item.id || indice"
                      class="rounded-lg border border-borda bg-marfim/40 p-3"
                    >
                      <div class="flex items-start justify-between gap-3">
                        <div class="min-w-0">
                          <p class="text-[11px] font-medium text-texto-secundario">
                            Ajuste {{ indice + 1 }}
                          </p>
                          <p class="mt-1 whitespace-pre-wrap text-sm text-texto">
                            {{ item.texto }}
                          </p>
                        </div>
                        <Badge :variante="item.status === 'corrigido' ? 'sucesso' : 'alerta'">
                          {{ item.status === 'corrigido' ? 'Corrigido' : 'Pendente' }}
                        </Badge>
                      </div>
                      <Button
                        v-if="item.status !== 'corrigido'"
                        class="mt-3"
                        variante="primario"
                        tamanho="sm"
                        :carregando="marcandoAjusteId === item.id"
                        @click="marcarAjusteCorrigido(item.id)"
                      >
                        <Check class="size-4" /> Marcar como corrigido
                      </Button>
                    </li>
                  </ul>
                  <p v-if="todosAjustesCorrigidos" class="text-xs text-sucesso">
                    Todos os ajustes foram marcados como corrigidos.
                  </p>
                </div>
                <div v-else-if="op.descricao?.trim()">
                  <p
                    class="mb-1 text-xs font-semibold uppercase tracking-wide text-texto-secundario"
                  >
                    Informações
                  </p>
                  <p class="whitespace-pre-wrap text-sm text-texto">{{ op.descricao }}</p>
                </div>
                <dl
                  v-if="auth.temModulo('config_avancada') && infosPedido.length"
                  class="grid gap-3 sm:grid-cols-2"
                >
                  <div v-for="[chave, valor] in infosPedido" :key="chave">
                    <dt class="text-xs text-texto-secundario">{{ rotuloCampo(chave) }}</dt>
                    <dd class="text-sm font-medium text-texto">
                      {{ formatarValorCampo(chave, valor) }}
                    </dd>
                  </div>
                </dl>
                <div v-for="grupo in gruposArquivosPedido" :key="grupo.tipo" class="space-y-2">
                  <p
                    class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-texto-secundario"
                  >
                    <Paperclip class="size-3.5" />
                    {{ grupo.titulo }}
                  </p>
                  <p
                    v-if="grupo.texto"
                    class="whitespace-pre-wrap rounded-md border border-borda bg-marfim/60 px-3 py-2 text-sm text-texto"
                  >
                    {{ grupo.texto }}
                  </p>
                  <ul v-if="grupo.itens.length" class="space-y-1.5">
                    <li v-for="arquivo in grupo.itens" :key="arquivo.id">
                      <button
                        type="button"
                        class="superficie-interativa flex w-full items-center justify-between gap-3 rounded-md border border-borda bg-marfim/60 px-3 py-2 text-left text-dourado-hover"
                        :disabled="abrindoArquivoId === arquivo.id"
                        @click="abrirArquivoPedido(arquivo.id)"
                      >
                        <span
                          class="min-w-0 truncate text-sm font-medium underline decoration-dourado/50 underline-offset-2"
                        >
                          {{ arquivo.nome }}
                        </span>
                        <span class="shrink-0 text-xs text-texto-secundario">
                          {{ arquivo.tamanho ? formatarTamanho(arquivo.tamanho) : 'Abrir' }}
                        </span>
                      </button>
                    </li>
                  </ul>
                </div>
              </template>
              <p v-else class="text-sm text-texto-secundario">
                Nenhuma necessidade informada para este negócio.
              </p>
            </CardContent>
          </Card>

          <div id="painel-orcamento">
            <PainelOrcamento
              :oportunidade-id="op.id"
              :codigo-pedido="op.codigo"
              :pode-enviar="emEtapaOrcamento || emNegociacao"
              :parceiros-rt="linhasParceiros"
              @atualizado="refetch()"
            />
          </div>

          <PainelPedidos :oportunidade-id="op.id" @atualizado="refetch()" />

          <Card>
            <CardHeader>
              <CardTitle class="flex items-center gap-2">
                <GitBranch class="size-4 text-dourado-hover" />
                Jornada do negócio
              </CardTitle>
            </CardHeader>
            <CardContent class="space-y-6">
              <div
                v-if="emPosVendaComercial"
                class="rounded-lg border border-borda bg-marfim/60 p-4"
              >
                <p class="text-sm font-semibold text-texto">Pré-venda concluída neste negócio</p>
                <p class="mt-1 text-sm text-texto-secundario">
                  O andamento operacional (separação, entrega, NF, finalizado) fica nos
                  <span class="font-medium text-texto">pedidos</span> na pós-venda do quadro
                  Negócios — não nestas etapas.
                </p>
              </div>
              <p v-else class="text-sm text-texto-secundario">
                <AjudaTermo termo="pre_venda">Pré-venda</AjudaTermo>: Novo contato → Orçamento em
                aberto. Desfecho: pedido gerado ou negócio perdido. Você trabalha; a ARCCO atualiza
                pelo orçamento e pela conversão.
              </p>
              <ol v-if="passosProcesso.length" class="relative">
                <li
                  v-for="(passo, indice) in passosProcesso"
                  :key="passo.etapa.id"
                  class="relative flex gap-3 pb-6 last:pb-0"
                >
                  <div class="flex flex-col items-center">
                    <span
                      class="flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold"
                      :class="{
                        'border-dourado bg-dourado text-preto': passo.estado === 'feita',
                        'border-dourado bg-branco text-dourado-hover ring-4 ring-dourado/20':
                          passo.estado === 'atual',
                        'border-borda bg-branco text-texto-secundario': passo.estado === 'futura',
                      }"
                    >
                      <Check v-if="passo.estado === 'feita'" class="size-3.5" /><template v-else>{{
                        indice + 1
                      }}</template>
                    </span>
                    <span
                      v-if="indice < passosProcesso.length - 1"
                      class="mt-1 w-0.5 flex-1"
                      :class="passo.estado === 'feita' ? 'bg-dourado' : 'bg-borda'"
                    />
                  </div>
                  <div
                    class="min-w-0 flex-1 pt-0.5"
                    :aria-current="passo.estado === 'atual' ? 'step' : undefined"
                  >
                    <p
                      class="text-sm font-medium"
                      :class="passo.estado === 'futura' ? 'text-texto-secundario' : 'text-texto'"
                    >
                      {{ passo.etapa.nome }}
                      <span
                        v-if="passo.estado === 'atual'"
                        class="ml-2 text-xs font-normal text-dourado-hover"
                      >
                        agora
                      </span>
                    </p>
                    <p
                      v-if="passo.chegada && passo.estado !== 'futura'"
                      class="mt-0.5 text-xs text-texto-secundario"
                    >
                      {{ formatarDataHora(passo.chegada.criadoEm) }}
                      · {{ ROTULO_ORIGEM[passo.chegada.origem] ?? passo.chegada.origem }}
                    </p>
                    <p
                      v-else-if="passo.estado === 'futura'"
                      class="mt-0.5 text-xs text-dourado-hover"
                    >
                      {{
                        passo.etapa.chaveSistema === ChaveEtapaSistema.PERDIDO
                          ? 'Desfecho alternativo'
                          : 'Próxima etapa possível'
                      }}
                    </p>
                  </div>
                </li>
              </ol>

              <div v-if="op.eventos?.length" class="border-t border-borda pt-5">
                <p class="mb-3 text-xs font-semibold uppercase tracking-wide text-texto-secundario">
                  Atividade recente
                </p>
                <ul class="space-y-4">
                  <li
                    v-for="item in op.eventos"
                    :key="item.id"
                    class="relative border-l-2 border-dourado/35 pl-4 text-sm text-texto"
                  >
                    <span class="absolute -left-[5px] top-1 size-2 rounded-full bg-dourado" />
                    <p class="font-medium">{{ item.titulo }}</p>
                    <p v-if="item.descricao" class="mt-0.5 text-xs text-texto-secundario">
                      {{ item.descricao }}
                    </p>
                    <p class="mt-1 text-[11px] text-texto-secundario">
                      {{ formatarDataHora(item.criadoEm) }} · {{ rotuloOrigem(item.origem) }}
                    </p>
                  </li>
                </ul>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card class="h-fit">
          <CardHeader><CardTitle>Detalhes</CardTitle></CardHeader>
          <CardContent class="space-y-3 text-sm">
            <div class="space-y-1">
              <p class="text-xs font-medium uppercase tracking-wide text-texto-secundario">
                Negócio
              </p>
              <p class="font-medium text-texto">{{ op.codigo }}</p>
            </div>

            <template v-if="orcamentoResumo">
              <div class="space-y-1">
                <p class="text-xs font-medium uppercase tracking-wide text-texto-secundario">
                  Orçamento
                </p>
                <p class="font-medium text-texto">
                  {{ orcamentoResumo.numero }}
                  <span class="font-normal text-texto-secundario">
                    · v{{ orcamentoResumo.versao }}
                    <template v-if="orcamentoResumo.vigente"> · vigente</template>
                  </span>
                </p>
              </div>
            </template>
            <div v-else class="space-y-1.5">
              <Label for="valor-negocio">Valor do negócio</Label>
              <div class="flex gap-2">
                <Input
                  id="valor-negocio"
                  v-model="valorNegocio"
                  :invalido="!!erros.valorNegocio"
                  mascara="moeda"
                  placeholder="0,00"
                  autocomplete="off"
                  @keydown.enter.prevent="salvarValorNegocio"
                />
                <Button
                  variante="primario"
                  class="h-10 shrink-0"
                  :disabled="salvandoValor"
                  :carregando="salvandoValor"
                  @click="salvarValorNegocio"
                >
                  Salvar
                </Button>
              </div>
              <MensagemErro :mensagem="erros.valorNegocio" />
              <p class="text-xs text-texto-secundario">
                Sem orçamento ainda — informe o valor manualmente ou crie um orçamento.
              </p>
            </div>

            <RouterLink
              v-if="op.contato && auth.temModulo('clientes')"
              :to="`/app/contatos/${op.contato.id}`"
              class="flex items-center gap-2 hover:text-dourado-hover"
            >
              <User class="size-4 text-texto-secundario" /> {{ op.contato.nome }}
            </RouterLink>
            <p v-if="op.responsavel" class="flex items-center gap-2">
              <Flag class="size-4 text-texto-secundario" /> {{ op.responsavel.nome }}
            </p>
            <p v-if="op.previsaoFechamento" class="flex items-center gap-2">
              <Calendar class="size-4 text-texto-secundario" />
              Previsão: {{ formatarData(op.previsaoFechamento) }}
            </p>

            <div v-if="auth.temModulo('parceiros')" class="space-y-2 border-t border-borda/70 pt-3">
              <div class="flex items-center justify-between gap-2">
                <p class="text-xs font-medium uppercase tracking-wide text-texto-secundario">
                  Origem
                </p>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 text-xs text-texto-secundario hover:text-texto"
                  @click="iniciarEdicaoParceiros"
                >
                  <Pencil class="size-3" />
                  Editar
                </button>
              </div>
              <p class="text-sm text-texto">{{ origemRotulo ?? '—' }}</p>
              <ul v-if="linhasParceiros.length" class="space-y-1.5">
                <li
                  v-for="linha in linhasParceiros"
                  :key="linha.id"
                  class="flex items-center gap-2 text-sm text-texto"
                >
                  <Handshake class="size-4 shrink-0 text-texto-secundario" />
                  <span class="min-w-0 truncate">{{ linha.nome }}</span>
                  <span
                    v-if="podeVerComissoes && linha.rt != null"
                    class="shrink-0 text-texto-secundario"
                  >
                    {{ linha.rt }}%
                  </span>
                </li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    </template>

    <Dialog v-model="modalParceirosAberto" titulo="Origem do negócio" tamanho="md">
      <div class="space-y-4">
        <div class="space-y-1.5">
          <Label obrigatorio>Origem</Label>
          <Select v-model="formParceiros.origemNegocio" :opcoes="opcoesOrigemNegocio" />
        </div>

        <template v-if="formParceiros.origemNegocio === 'VIA_PARCEIRO'">
          <div class="space-y-3">
            <div class="space-y-1.5">
              <Label obrigatorio>Parceiro</Label>
              <div class="flex gap-2">
                <div class="min-w-0 flex-1">
                  <SeletorContato
                    v-model="formParceiros.parceiroId"
                    :invalido="!!erros.parceiroId"
                    :rotulo-inicial="formParceiros.parceiroNome"
                    somente-parceiros
                    @selecionado="onParceiroEdit"
                  />
                </div>
                <div v-if="podeVerComissoes" class="w-20 shrink-0 space-y-1">
                  <Input
                    v-model="formParceiros.rtNegocio"
                    placeholder="RT %"
                    class="text-center"
                    title="RT %"
                  />
                </div>
              </div>
              <MensagemErro :mensagem="erros.parceiroId" />
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <Label>Segundo parceiro</Label>
                <button
                  v-if="formParceiros.parceiro2Id"
                  type="button"
                  class="text-xs text-texto-secundario hover:text-texto"
                  @click="removerParceiro2"
                >
                  Remover
                </button>
              </div>
              <div class="flex gap-2">
                <div class="min-w-0 flex-1">
                  <SeletorContato
                    :key="`p2-${formParceiros.parceiro2Id ?? 'vazio'}`"
                    v-model="formParceiros.parceiro2Id"
                    :invalido="!!erros.parceiro2Id"
                    :rotulo-inicial="formParceiros.parceiro2Nome"
                    somente-parceiros
                    placeholder="Opcional…"
                    @selecionado="onParceiro2Edit"
                  />
                </div>
                <div v-if="podeVerComissoes && formParceiros.parceiro2Id" class="w-20 shrink-0">
                  <Input
                    v-model="formParceiros.rtNegocio2"
                    placeholder="RT %"
                    class="text-center"
                    title="RT %"
                  />
                </div>
              </div>
              <MensagemErro :mensagem="erros.parceiro2Id" />
            </div>
          </div>
        </template>
      </div>
      <template #rodape>
        <Button variante="secundario" @click="modalParceirosAberto = false">Cancelar</Button>
        <Button :carregando="salvandoParceiros" @click="salvarParceiros">Salvar</Button>
      </template>
    </Dialog>

    <Dialog
      v-model="modalOrcamentoAberto"
      titulo="Enviar orçamento"
      descricao="Informe o valor, anexe o PDF se quiser e envie pelo WhatsApp. O negócio avança para Negociação e o valor aparece no card."
      tamanho="lg"
    >
      <div class="space-y-4">
        <div class="space-y-1.5">
          <Label obrigatorio>Valor do orçamento</Label>
          <Input
            v-model="valorOrcamento"
            mascara="moeda"
            placeholder="0,00"
            autocomplete="off"
            :invalido="!!erros.valorOrcamento"
          />
          <MensagemErro :mensagem="erros.valorOrcamento" />
          <p class="text-xs text-texto-secundario">
            Esse valor é o que aparece no card do negócio.
          </p>
        </div>
        <div class="space-y-1.5">
          <Label>Arquivo (PDF ou imagem)</Label>
          <input
            ref="inputArquivoOrcamento"
            type="file"
            accept="application/pdf,image/*"
            class="hidden"
            @change="aoEscolherArquivo"
          />
          <div class="flex items-center gap-2">
            <Button
              variante="contorno"
              tamanho="sm"
              type="button"
              @click="inputArquivoOrcamento?.click()"
            >
              <Paperclip class="size-4" />
              {{ arquivoOrcamento ? 'Trocar arquivo' : 'Anexar arquivo' }}
            </Button>
            <span
              v-if="arquivoOrcamento"
              class="flex min-w-0 items-center gap-1.5 text-sm text-texto"
            >
              <span class="truncate">{{ arquivoOrcamento.name }}</span>
              <button
                type="button"
                class="text-texto-secundario hover:text-erro"
                @click="limparArquivoOrcamento"
              >
                <X class="size-3.5" />
              </button> </span
            ><span v-else class="text-xs text-texto-secundario">Opcional</span>
          </div>
        </div>
        <div class="space-y-1.5">
          <Label obrigatorio>Mensagem</Label>
          <Textarea
            v-model="textoOrcamento"
            class="min-h-56 font-mono text-sm"
            :invalido="!!erros.textoOrcamento"
          />
          <MensagemErro :mensagem="erros.textoOrcamento" />
        </div>
      </div>
      <template #rodape>
        <Button variante="secundario" @click="modalOrcamentoAberto = false">Cancelar</Button>
        <Button :carregando="enviandoOrcamento" @click="enviarOrcamento">
          <Send class="size-4" /> Enviar no WhatsApp
        </Button>
      </template>
    </Dialog>

    <Dialog
      v-model="modalPerdaAberto"
      :titulo="etapaPerdida?.nome ?? 'Perdido'"
      :descricao="`Informe o motivo para mover o negócio para ${etapaPerdida?.nome ?? 'perdido'}.`"
    >
      <div class="space-y-1.5">
        <Label for="motivo-perda" obrigatorio>Motivo</Label>
        <Textarea
          id="motivo-perda"
          v-model="motivoPerda"
          :invalido="!!erros.motivoPerda"
          placeholder="Ex.: preço, prazo, fechou com outro..."
        />
        <MensagemErro :mensagem="erros.motivoPerda" />
      </div>
      <template #rodape>
        <Button variante="secundario" @click="modalPerdaAberto = false">Cancelar</Button>
        <Button variante="perigo" :carregando="!!movendoEtapaId" @click="confirmarPerda">
          {{ etapaPerdida?.nome ?? 'Registrar' }}
        </Button>
      </template>
    </Dialog>

    <ModalConfirmacao
      v-model="confirmarExclusao"
      titulo="Excluir negócio?"
      descricao="Esta ação não poderá ser desfeita."
      texto-confirmar="Excluir"
      perigo
      :carregando="excluindo"
      @confirmar="excluir"
    />
  </div>
</template>
