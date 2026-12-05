<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Ban, ChevronDown, FileSpreadsheet, ShoppingCart } from 'lucide-vue-next';
import { PermissaoComercial } from '@arcco/contratos';
import Card from '@/components/ui/Card.vue';
import CardHeader from '@/components/ui/CardHeader.vue';
import CardTitle from '@/components/ui/CardTitle.vue';
import CardContent from '@/components/ui/CardContent.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import Dialog from '@/components/ui/Dialog.vue';
import Label from '@/components/ui/Label.vue';
import Input from '@/components/ui/Input.vue';
import Textarea from '@/components/ui/Textarea.vue';
import AcoesNfeEventos from '@/modules/fiscal/AcoesNfeEventos.vue';
import {
  ErroRequisicao,
  servicoArquivos,
  servicoAtividades,
  servicoNotasFiscais,
  servicoPedidos,
  type FaseKanbanPedidoManual,
  type HistoricoFasePedido,
  type Pedido,
  type PreparacaoNfePedido,
} from '@/services';
type AvisoKanban = {
  codigo: string;
  mensagem: string;
  entregaAtividadeId?: string;
};
import { useNotificacao } from '@/composables/useNotificacao';
import { formatarDataHora, formatarMoeda } from '@/composables/formatadores';
import { useAutenticacaoStore } from '@/stores/autenticacao';
import type { NotaFiscal } from '@/types';
import Select from '@/components/ui/Select.vue';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
import AjudaTermo from '@/components/ui/AjudaTermo.vue';
import ModalConfirmacao from '@/components/compartilhados/ModalConfirmacao.vue';
import { rotuloStatusPedido } from '@/composables/rotulos';
import { apresentarPendenciaFiscal } from '@/composables/rotulos-fiscais';
const props = defineProps<{
  oportunidadeId: string;
}>();
const emit = defineEmits<{
  (e: 'atualizado'): void;
}>();
const auth = useAutenticacaoStore();
const podeCancelar = computed(() => auth.temPermissaoComercial(PermissaoComercial.CANCELAR_PEDIDO));
const podeEmitirNf = computed(() => auth.temPermissaoComercial(PermissaoComercial.EMITIR_NF));
const podeCancelarNf = computed(() => auth.temPermissaoComercial(PermissaoComercial.CANCELAR_NF));
const queryClient = useQueryClient();
const { notificarErro, sucesso } = useNotificacao();
const rota = useRoute();
const router = useRouter();
const { data: pedidos, refetch } = useQuery({
  queryKey: computed(() => ['pedidos', props.oportunidadeId]),
  queryFn: () => servicoPedidos.listarPorOportunidade(props.oportunidadeId),
});
watch(
  [() => rota.query.emitirNf, pedidos],
  async ([qid, lista]) => {
    if (!qid || typeof qid !== 'string' || !lista?.length) return;
    const ped = lista.find((p) => p.id === qid);
    if (!ped || ped.status === 'CANCELADO') return;
    await abrirEmitirNf(ped);
    const q = { ...rota.query };
    delete q.emitirNf;
    void router.replace({ query: q });
  },
  { flush: 'post' },
);
const lista = computed(() => pedidos.value ?? []);
const modalAberto = ref(false);
const alvo = ref<Pedido | null>(null);
const motivo = ref('');
const confirmado = ref(false);
const cancelando = ref(false);
/** emissão NF-e */
const modalNf = ref(false);
const prep = ref<PreparacaoNfePedido | null>(null);
const carregandoPrep = ref(false);
const emitindo = ref(false);
const linhas = reactive<
  Record<
    string,
    {
      marcado: boolean;
      quantidade: number;
      descricao: string;
      ncm: string;
      origemFiscal: string;
    }
  >
>({});
const cancelNfId = ref<string | null>(null);
const justifCancel = ref('');
const confirmCancelNf = ref(false);
const cancelandoNf = ref(false);
const errosCancelar = criarErrosFormulario();
const errosCancelNf = criarErrosFormulario();
const errosNf = criarErrosFormulario();
const pagoEmCurso = ref<string | null>(null);
const historicoPorPedido = ref<Record<string, HistoricoFasePedido[]>>({});
const historicoAberto = reactive<Record<string, boolean>>({});
const carregandoHistorico = ref<string | null>(null);
const comissaoAlvo = ref<Pedido | null>(null);
const confirmandoComissao = ref(false);
const modalComissao = computed({
  get: () => comissaoAlvo.value != null,
  set: (aberto: boolean) => {
    if (!aberto) comissaoAlvo.value = null;
  },
});
const podeConfirmarComissao = computed(() =>
  auth.temPermissaoComercial(PermissaoComercial.VER_COMISSOES),
);
const simulacaoNf = computed(() =>
  Boolean(prep.value?.pendencias.some((p) => p.codigo === 'CERTIFICADO_TOKEN')),
);
const pendenciasFiscais = computed(() =>
  (prep.value?.pendencias ?? []).map(apresentarPendenciaFiscal),
);
async function confirmarComissaoPaga() {
  if (!comissaoAlvo.value || !podeConfirmarComissao.value || confirmandoComissao.value) return;
  confirmandoComissao.value = true;
  try {
    await servicoPedidos.marcarComissaoPaga(comissaoAlvo.value.id);
    comissaoAlvo.value = null;
    sucesso('Comissão marcada como paga por confirmação manual.');
    await refetch();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['pipeline-comercial'] }),
      queryClient.invalidateQueries({ queryKey: ['comissoes'] }),
      queryClient.invalidateQueries({ queryKey: ['contatos'] }),
      queryClient.invalidateQueries({ queryKey: ['contato'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
    emit('atualizado');
  } catch (e) {
    notificarErro(e);
  } finally {
    confirmandoComissao.value = false;
  }
}
const FASES_MANUAIS: Array<{
  valor: FaseKanbanPedidoManual;
  rotulo: string;
}> = [
  { valor: 'PEDIDO_CONFIRMADO', rotulo: 'Pedido confirmado' },
  { valor: 'EM_SEPARACAO', rotulo: 'Em separação / aguardando compra' },
  { valor: 'PRONTO_ENTREGA', rotulo: 'Pronto para entrega' },
  { valor: 'ENTREGUE', rotulo: 'Entregue' },
  { valor: 'PEDIDO_FINALIZADO', rotulo: 'Finalizado' },
];
const modalFaseAberto = ref(false);
const faseAlvo = ref<Pedido | null>(null);
const faseEscolhida = ref<FaseKanbanPedidoManual>('PEDIDO_CONFIRMADO');
const movendoFase = ref(false);
const avisosAberto = ref(false);
const avisosLista = ref<AvisoKanban[]>([]);
const avisosProcessando = ref(false);
const avisosPendentes = ref<{
  pedidoId: string;
  destino: FaseKanbanPedidoManual;
  permitirRetrocesso: boolean;
} | null>(null);
const entregaAbertaId = computed(() => {
  const a = avisosLista.value.find((x) => x.codigo === 'ENTREGA_EM_ABERTO' && x.entregaAtividadeId);
  return a?.entregaAtividadeId ?? null;
});
function faseAtual(p: Pedido): FaseKanbanPedidoManual {
  if (p.status === 'FINALIZADO') return 'PEDIDO_FINALIZADO';
  const f = p.faseKanban;
  if (
    f === 'PEDIDO_CONFIRMADO' ||
    f === 'EM_SEPARACAO' ||
    f === 'PRONTO_ENTREGA' ||
    f === 'ENTREGUE'
  ) {
    return f;
  }
  return 'PEDIDO_CONFIRMADO';
}
function rotuloFase(fase: string | null | undefined): string {
  return FASES_MANUAIS.find((f) => f.valor === fase)?.rotulo ?? fase ?? 'Pedido confirmado';
}
function indiceFase(fase: string): number {
  return FASES_MANUAIS.findIndex((f) => f.valor === fase);
}
function ehRetrocessoFase(origem: string, destino: string): boolean {
  const a = indiceFase(origem);
  const b = indiceFase(destino);
  if (a < 0 || b < 0) return false;
  return b < a;
}
function abrirMoverFase(p: Pedido) {
  if (p.status === 'CANCELADO') return;
  faseAlvo.value = p;
  faseEscolhida.value = faseAtual(p);
  modalFaseAberto.value = true;
}
async function executarMoverFase(
  pedidoId: string,
  destino: FaseKanbanPedidoManual,
  opcoes: {
    permitirRetrocesso: boolean;
    confirmarAvisos?: boolean;
  },
) {
  await servicoPedidos.moverKanban(pedidoId, destino, {
    permitirRetrocesso: opcoes.permitirRetrocesso,
    ...(opcoes.confirmarAvisos ? { confirmarAvisos: true } : {}),
  });
  sucesso(
    opcoes.permitirRetrocesso
      ? `Pedido voltou para ${rotuloFase(destino)}.`
      : `Pedido avançou para ${rotuloFase(destino)}.`,
  );
  modalFaseAberto.value = false;
  avisosAberto.value = false;
  avisosPendentes.value = null;
  avisosLista.value = [];
  delete historicoPorPedido.value[pedidoId];
  if (historicoAberto[pedidoId]) {
    carregandoHistorico.value = pedidoId;
    try {
      historicoPorPedido.value[pedidoId] = await servicoPedidos.historicoFases(pedidoId);
    } catch {
      historicoAberto[pedidoId] = false;
    } finally {
      carregandoHistorico.value = null;
    }
  }
  await refetch();
  await queryClient.invalidateQueries({ queryKey: ['pipeline-comercial'] });
  emit('atualizado');
}
async function confirmarMoverFase() {
  if (!faseAlvo.value || movendoFase.value) return;
  const atual = faseAtual(faseAlvo.value);
  if (faseEscolhida.value === atual) {
    modalFaseAberto.value = false;
    return;
  }
  const permitirRetrocesso = ehRetrocessoFase(atual, faseEscolhida.value);
  movendoFase.value = true;
  try {
    await executarMoverFase(faseAlvo.value.id, faseEscolhida.value, { permitirRetrocesso });
  } catch (e) {
    if (e instanceof ErroRequisicao && e.codigo === 'AVISOS_KANBAN') {
      const detalhes = e.detalhes as
        | {
            avisos?: AvisoKanban[];
          }
        | undefined;
      avisosLista.value = detalhes?.avisos ?? [];
      avisosPendentes.value = {
        pedidoId: faseAlvo.value.id,
        destino: faseEscolhida.value,
        permitirRetrocesso,
      };
      avisosAberto.value = true;
      return;
    }
    notificarErro(e);
  } finally {
    movendoFase.value = false;
  }
}
async function confirmarAvisosMoverFase() {
  const p = avisosPendentes.value;
  if (!p || avisosProcessando.value) return;
  avisosProcessando.value = true;
  try {
    await executarMoverFase(p.pedidoId, p.destino, {
      permitirRetrocesso: p.permitirRetrocesso,
      confirmarAvisos: true,
    });
  } catch (e) {
    notificarErro(e);
  } finally {
    avisosProcessando.value = false;
  }
}
async function concluirEntregaEMoverFase() {
  const p = avisosPendentes.value;
  const entregaId = entregaAbertaId.value;
  if (!p || !entregaId || avisosProcessando.value) return;
  avisosProcessando.value = true;
  try {
    await servicoAtividades.concluirEntrega(entregaId, true);
    await executarMoverFase(p.pedidoId, p.destino, {
      permitirRetrocesso: p.permitirRetrocesso,
      confirmarAvisos: true,
    });
  } catch (e) {
    notificarErro(e);
  } finally {
    avisosProcessando.value = false;
  }
}
function itemPagamento(p: Pedido) {
  return (p.checklist ?? []).find((i) => i.tipo === 'PAGAMENTO_RECEBIDO' && i.aplicavel) ?? null;
}
async function alternarPago(p: Pedido) {
  const item = itemPagamento(p);
  if (!item || p.status === 'CANCELADO' || pagoEmCurso.value) return;
  pagoEmCurso.value = p.id;
  try {
    await servicoPedidos.marcarChecklist(p.id, item.id, !item.concluido);
    sucesso(item.concluido ? 'Pagamento reaberto.' : 'Cliente marcado como pago.');
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['pipeline-comercial'] });
    emit('atualizado');
  } catch (e) {
    notificarErro(e);
  } finally {
    pagoEmCurso.value = null;
  }
}
async function alternarHistorico(p: Pedido) {
  if (historicoAberto[p.id]) {
    historicoAberto[p.id] = false;
    return;
  }
  historicoAberto[p.id] = true;
  if (historicoPorPedido.value[p.id] || carregandoHistorico.value === p.id) return;
  carregandoHistorico.value = p.id;
  try {
    historicoPorPedido.value[p.id] = await servicoPedidos.historicoFases(p.id);
  } catch (e) {
    historicoAberto[p.id] = false;
    notificarErro(e);
  } finally {
    carregandoHistorico.value = null;
  }
}
function abrirCancelar(p: Pedido) {
  if (p.status === 'CANCELADO') return;
  alvo.value = p;
  motivo.value = '';
  confirmado.value = false;
  limparErros(errosCancelar);
  modalAberto.value = true;
}
async function confirmarCancelamento() {
  if (!alvo.value) return;
  limparErros(errosCancelar);
  if (motivo.value.trim().length < 3)
    errosCancelar.motivo = 'Informe o motivo (mínimo 3 caracteres)';
  if (!confirmado.value) errosCancelar.confirmado = 'Confirme o cancelamento para continuar';
  if (temErros(errosCancelar)) return;
  cancelando.value = true;
  try {
    const ped = await servicoPedidos.cancelar(alvo.value.id, {
      motivo: motivo.value.trim(),
      confirmar: true,
    });
    if (ped.alertaPagamentosRecebidos) {
      sucesso(`Pedido ${ped.numero} cancelado. ${ped.alertaPagamentosRecebidos.mensagem}`);
    } else {
      sucesso(`Pedido ${ped.numero} cancelado`);
    }
    modalAberto.value = false;
    await refetch();
    void queryClient.invalidateQueries({ queryKey: ['orcamentos', props.oportunidadeId] });
    emit('atualizado');
  } catch (e) {
    notificarErro(e);
  } finally {
    cancelando.value = false;
  }
}
async function abrirEmitirNf(p: Pedido) {
  if (p.status === 'CANCELADO') return;
  alvo.value = p;
  prep.value = null;
  limparErros(errosNf);
  modalNf.value = true;
  carregandoPrep.value = true;
  try {
    const dados = await servicoNotasFiscais.prepararPedido(p.id);
    prep.value = dados;
    for (const key of Object.keys(linhas)) delete linhas[key];
    for (const item of dados.itens) {
      linhas[item.itemPedidoId] = {
        marcado: item.quantidadeDisponivel > 0,
        quantidade: item.quantidadeDisponivel,
        descricao: item.nomeFiscalPadrao,
        ncm: item.ncm ?? '',
        origemFiscal: item.origemFiscal ?? '',
      };
    }
  } catch (e) {
    notificarErro(e);
    modalNf.value = false;
  } finally {
    carregandoPrep.value = false;
  }
}
const itensParaEnvio = computed(() => {
  if (!prep.value) return [];
  return prep.value.itens
    .filter((i) => {
      const l = linhas[i.itemPedidoId];
      return l?.marcado && l.quantidade > 0 && i.quantidadeDisponivel > 0;
    })
    .map((i) => {
      const l = linhas[i.itemPedidoId]!;
      return {
        itemPedidoId: i.itemPedidoId,
        quantidade: Number(l.quantidade),
        descricao: l.descricao.trim() || i.nomeFiscalPadrao,
        ...(i.avulso
          ? {
              ncm: l.ncm.trim(),
              origemFiscal: l.origemFiscal.trim(),
            }
          : {}),
      };
    });
});
function validarEmissao(): boolean {
  limparErros(errosNf);
  if (!itensParaEnvio.value.length) {
    errosNf.itens = 'Marque ao menos um item com quantidade maior que zero';
  }
  for (const item of prep.value?.itens ?? []) {
    const l = linhas[item.itemPedidoId];
    if (!l?.marcado || !item.avulso) continue;
    if (!l.ncm.trim()) errosNf[`ncm-${item.itemPedidoId}`] = 'Informe o NCM';
    if (!l.origemFiscal.trim()) errosNf[`origem-${item.itemPedidoId}`] = 'Informe a origem';
  }
  return !temErros(errosNf);
}
async function confirmarEmissao() {
  if (!alvo.value) return;
  if (!prep.value?.emissaoRealHabilitada && !simulacaoNf.value) return;
  if (!validarEmissao()) return;
  emitindo.value = true;
  try {
    const nf = await servicoNotasFiscais.emitirPedido(alvo.value.id, {
      itens: itensParaEnvio.value,
    });
    const mock = Boolean(nf.respostaFocus?._mock);
    sucesso(
      mock
        ? `NF-e simulada (${rotuloNf(nf.status)})${nf.numero ? ` · nº ${nf.numero}` : ''}`
        : `NF-e ${rotuloNf(nf.status)}${nf.numero ? ` · nº ${nf.numero}` : ''}`,
    );
    const dados = await servicoNotasFiscais.prepararPedido(alvo.value.id);
    prep.value = dados;
    await refetch();
    void queryClient.invalidateQueries({ queryKey: ['notas-fiscais'] });
    emit('atualizado');
  } catch (e) {
    notificarErro(e);
  } finally {
    emitindo.value = false;
  }
}
async function recarregarPrep() {
  if (!alvo.value) return;
  try {
    prep.value = await servicoNotasFiscais.prepararPedido(alvo.value.id);
  } catch (e) {
    notificarErro(e);
  }
}
async function baixarDoc(id: string, nome: string) {
  try {
    await servicoArquivos.baixar(id, nome);
  } catch (e) {
    notificarErro(e);
  }
}
async function confirmarCancelNf(nf: NotaFiscal) {
  limparErros(errosCancelNf);
  if (justifCancel.value.trim().length < 15) {
    errosCancelNf.justificativa = 'Informe a justificativa (mínimo 15 caracteres)';
  }
  if (!confirmCancelNf.value) errosCancelNf.confirmado = 'Confirme o cancelamento fiscal';
  if (temErros(errosCancelNf)) return;
  cancelandoNf.value = true;
  try {
    const r = await servicoNotasFiscais.cancelar(nf.id, {
      justificativa: justifCancel.value.trim(),
      confirmar: true,
    });
    sucesso(r.limitacao ? 'Cancelamento de NF-e simulado — sem efeito na Sefaz' : 'NF-e cancelada');
    cancelNfId.value = null;
    justifCancel.value = '';
    confirmCancelNf.value = false;
    if (alvo.value) {
      prep.value = await servicoNotasFiscais.prepararPedido(alvo.value.id);
    }
    await refetch();
    emit('atualizado');
  } catch (e) {
    notificarErro(e);
  } finally {
    cancelandoNf.value = false;
  }
}
function linha(id: string) {
  const l = linhas[id];
  if (!l) {
    linhas[id] = {
      marcado: false,
      quantidade: 0,
      descricao: '',
      ncm: '',
      origemFiscal: '',
    };
  }
  return linhas[id]!;
}
function rotuloNf(status: string) {
  const mapa: Record<string, string> = {
    PROCESSANDO: 'Processando',
    AUTORIZADA: 'Autorizada',
    REJEITADA: 'Rejeitada',
    CANCELADA: 'Cancelada',
    RASCUNHO: 'Rascunho',
  };
  return mapa[status] ?? status;
}
</script>

<template>
  <Card v-if="lista.length">
    <CardHeader>
      <CardTitle class="flex items-center gap-2">
        <ShoppingCart class="size-4 text-dourado-hover" />
        Pedidos
      </CardTitle>
    </CardHeader>
    <CardContent class="space-y-3">
      <div v-for="p in lista" :key="p.id" class="rounded-md border border-borda p-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <p class="font-medium text-texto">{{ p.numero }}</p>
              <Badge :variante="p.status === 'CANCELADO' ? 'alerta' : 'sucesso'">
                {{ rotuloStatusPedido(p.status) }}
              </Badge>
            </div>
            <p class="mt-1 text-sm text-texto-secundario">
              {{ formatarMoeda(p.total) }}
            </p>
            <p v-if="p.status !== 'CANCELADO'" class="mt-1 text-xs text-texto-secundario">
              Kanban: <span class="font-medium text-texto">{{ rotuloFase(faseAtual(p)) }}</span>
            </p>
            <p
              v-if="p.status === 'CANCELADO' && p.motivoCancelamento"
              class="mt-1 text-xs text-texto-secundario"
            >
              Motivo: {{ p.motivoCancelamento }}
              <template v-if="p.canceladoEm">
                · {{ new Date(p.canceladoEm).toLocaleString('pt-BR') }}
              </template>
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button
              v-if="p.status !== 'CANCELADO'"
              variante="contorno"
              tamanho="sm"
              @click="abrirMoverFase(p)"
            >
              Mudar fase
            </Button>
            <Button
              v-if="podeEmitirNf && p.status !== 'CANCELADO'"
              variante="contorno"
              tamanho="sm"
              @click="abrirEmitirNf(p)"
            >
              <FileSpreadsheet class="size-4" /> Emitir <AjudaTermo termo="nfe">NF-e</AjudaTermo>
            </Button>
            <Button
              v-if="podeCancelar && p.status !== 'CANCELADO'"
              variante="contorno"
              tamanho="sm"
              @click="abrirCancelar(p)"
            >
              <Ban class="size-4" /> Cancelar pedido
            </Button>
          </div>
        </div>

        <div
          v-if="itemPagamento(p) && p.status !== 'CANCELADO'"
          class="mt-3"
        >
          <label
            class="flex items-start gap-2 rounded-md border border-borda/70 bg-marfim/40 px-2.5 py-2"
          >
            <input
              type="checkbox"
              class="mt-0.5 size-4 shrink-0 rounded border-borda"
              :checked="itemPagamento(p)!.concluido"
              :disabled="pagoEmCurso === p.id"
              aria-label="Cliente pagou"
              @change="alternarPago(p)"
            />
            <span class="min-w-0">
              <span
                class="block text-sm font-medium"
                :class="
                  itemPagamento(p)!.concluido ? 'text-texto-secundario line-through' : 'text-texto'
                "
              >
                Cliente pagou
              </span>
              <span class="mt-0.5 block text-[11px] text-texto-secundario">
                Confirmação da equipe. Não recebe valores nem concilia parcelas ou extratos.
              </span>
            </span>
          </label>
          <div v-if="podeConfirmarComissao && (p.comissoes?.length || p.comissao)" class="mt-2">
            <Button variante="contorno" tamanho="sm" @click="comissaoAlvo = p">
              Marcar comissão como paga
            </Button>
          </div>
        </div>

        <div
          v-if="p.status !== 'CANCELADO'"
          class="mt-3 overflow-hidden rounded-md border border-borda/80"
        >
          <button
            type="button"
            class="flex w-full items-center justify-between gap-2 bg-marfim/40 px-3 py-2.5 text-left transition-colors hover:bg-marfim"
            :aria-expanded="historicoAberto[p.id] === true"
            @click="alternarHistorico(p)"
          >
            <span class="text-xs font-semibold uppercase tracking-wide text-texto">
              Histórico de fases
            </span>
            <span class="inline-flex items-center gap-1.5 text-texto-secundario">
              <span v-if="carregandoHistorico === p.id" class="text-[11px]">Carregando…</span>
              <ChevronDown
                class="size-4 shrink-0 transition-transform"
                :class="historicoAberto[p.id] ? 'rotate-180' : ''"
              />
            </span>
          </button>
          <div v-if="historicoAberto[p.id]" class="border-t border-borda/70 bg-branco">
            <ul v-if="historicoPorPedido[p.id]?.length" class="divide-y divide-borda/60">
              <li v-for="h in historicoPorPedido[p.id]" :key="h.id" class="px-3 py-2.5 text-xs">
                <p class="font-medium text-texto">
                  {{ h.rotuloAnterior || '—' }}
                  <span class="font-normal text-texto-secundario">→</span>
                  {{ h.rotuloNova }}
                  <span v-if="h.retrocesso" class="ml-1 font-normal text-alerta">(retrocesso)</span>
                </p>
                <p class="mt-0.5 text-texto-secundario">
                  {{ formatarDataHora(h.criadoEm) }}
                  <template v-if="h.motivo"> · {{ h.motivo }}</template>
                </p>
              </li>
            </ul>
            <p
              v-else-if="historicoPorPedido[p.id] && !carregandoHistorico"
              class="px-3 py-3 text-xs text-texto-secundario"
            >
              Sem movimentos registrados.
            </p>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>

  <ModalConfirmacao
    v-model="modalComissao"
    titulo="Marcar comissão como paga?"
    :descricao="`Confirme que todas as comissões pendentes do pedido ${comissaoAlvo?.numero ?? ''} foram pagas fora do ARCCO. Esta ação apenas atualiza o registro; não transfere dinheiro.`"
    texto-confirmar="Confirmar pagamento externo"
    :carregando="confirmandoComissao"
    @confirmar="confirmarComissaoPaga"
  />

  <Dialog v-model="modalFaseAberto" titulo="Mudar fase do pedido" tamanho="md">
    <div v-if="faseAlvo" class="space-y-3">
      <p class="text-sm text-texto-secundario">
        {{ faseAlvo.numero }} está em
        <span class="font-medium text-texto">{{ rotuloFase(faseAtual(faseAlvo)) }}</span
        >. Também dá para arrastar no kanban (avançar ou voltar).
      </p>
      <div class="space-y-1.5">
        <Label>Nova fase</Label>
        <Select
          v-model="faseEscolhida"
          :opcoes="FASES_MANUAIS.map((f) => ({ valor: f.valor, rotulo: f.rotulo }))"
        />
      </div>
      <p
        v-if="ehRetrocessoFase(faseAtual(faseAlvo), faseEscolhida)"
        class="rounded border border-alerta/40 bg-alerta/10 px-2 py-1.5 text-sm text-alerta"
      >
        Isso volta o card no funil. Confirme só se for correção consciente.
      </p>
      <div class="flex justify-end gap-2">
        <Button variante="secundario" :disabled="movendoFase" @click="modalFaseAberto = false">
          Cancelar
        </Button>
        <Button
          :carregando="movendoFase"
          :disabled="faseEscolhida === faseAtual(faseAlvo)"
          @click="confirmarMoverFase"
        >
          Confirmar
        </Button>
      </div>
    </div>
  </Dialog>

  <Dialog v-model="avisosAberto" titulo="Confirmar avanço no kanban" tamanho="md">
    <div class="space-y-3">
      <p class="text-sm text-texto-secundario">
        Este movimento pula algo que costuma acontecer automaticamente. Confira antes de continuar.
      </p>
      <ul class="space-y-2">
        <li
          v-for="(aviso, i) in avisosLista"
          :key="`${aviso.codigo}-${i}`"
          class="rounded-md border border-alerta/40 bg-alerta/10 px-3 py-2 text-sm text-texto"
        >
          {{ aviso.mensagem }}
        </li>
      </ul>
      <div class="flex flex-wrap justify-end gap-2">
        <Button variante="secundario" :disabled="avisosProcessando" @click="avisosAberto = false">
          Cancelar
        </Button>
        <Button
          v-if="entregaAbertaId"
          variante="secundario"
          :carregando="avisosProcessando"
          @click="concluirEntregaEMoverFase"
        >
          Concluir entrega e mover
        </Button>
        <Button :carregando="avisosProcessando" @click="confirmarAvisosMoverFase">
          Mover mesmo assim
        </Button>
      </div>
    </div>
  </Dialog>

  <Dialog v-model="modalAberto" titulo="Cancelar pedido" tamanho="md">
    <div v-if="alvo" class="space-y-3">
      <p class="text-sm text-texto-secundario">
        {{ alvo.numero }} · {{ formatarMoeda(alvo.total) }}. O estoque será estornado e a comissão
        cancelada. Pagamentos recebidos não são reembolsados automaticamente.
      </p>
      <p
        v-if="(alvo.valorRecebido ?? 0) > 0"
        class="rounded border border-alerta/40 bg-alerta/10 px-2 py-1.5 text-sm text-alerta"
      >
        Há {{ formatarMoeda(alvo.valorRecebido!) }} já recebidos — conciliação/devolução manual.
      </p>
      <div class="space-y-1.5">
        <Label obrigatorio>Motivo</Label>
        <Textarea
          v-model="motivo"
          :rows="3"
          placeholder="Informe o motivo do cancelamento"
          :invalido="!!errosCancelar.motivo"
        />
        <MensagemErro :mensagem="errosCancelar.motivo" />
      </div>
      <div class="space-y-1.5">
        <label class="flex items-start gap-2 text-sm text-texto">
          <input v-model="confirmado" type="checkbox" class="mt-1" />
          Confirmo o cancelamento deste pedido e o estorno de estoque.
        </label>
        <MensagemErro :mensagem="errosCancelar.confirmado" />
      </div>
      <div class="flex justify-end gap-2">
        <Button variante="secundario" :disabled="cancelando" @click="modalAberto = false">
          Voltar
        </Button>
        <Button :carregando="cancelando" @click="confirmarCancelamento">
          Confirmar cancelamento
        </Button>
      </div>
    </div>
  </Dialog>

  <Dialog
    v-model="modalNf"
    :titulo="simulacaoNf ? 'Simular NF-e do pedido' : 'Emitir NF-e do pedido'"
    tamanho="lg"
  >
    <div v-if="carregandoPrep" class="text-sm text-texto-secundario">Preparando…</div>
    <div v-else-if="prep" class="space-y-4">
      <p class="text-sm text-texto-secundario">
        {{ prep.numero }} · preços e quantidades do pedido. Descrição editável só nesta nota.
      </p>
      <p
        v-if="!prep.emissaoRealHabilitada"
        class="rounded border border-alerta/40 bg-alerta/10 px-2 py-1.5 text-xs text-alerta"
      >
        {{
          simulacaoNf
            ? 'Demonstração: esta ação apenas simula uma NF-e. Não emite documento na Sefaz e não é homologação fiscal.'
            : 'Emissão indisponível. Complete os dados fiscais com o contador antes de enviar.'
        }}
      </p>
      <ul v-if="pendenciasFiscais.length" class="space-y-1 rounded border border-borda p-2 text-xs">
        <li v-for="(pen, i) in pendenciasFiscais" :key="i" class="text-texto-secundario">
          {{ pen.mensagem }} · corrigir em: {{ pen.onde }}
        </li>
      </ul>

      <div class="max-h-72 space-y-3 overflow-y-auto">
        <div
          v-for="item in prep.itens"
          :key="item.itemPedidoId"
          class="rounded border border-borda p-2 text-sm"
        >
          <label class="flex items-start gap-2">
            <input
              v-model="linha(item.itemPedidoId).marcado"
              type="checkbox"
              class="mt-1"
              :disabled="item.quantidadeDisponivel <= 0"
            />
            <div class="min-w-0 flex-1 space-y-1.5">
              <p class="font-medium text-texto">
                {{ item.nome }}
                <span class="text-xs font-normal text-texto-secundario">
                  · disp. {{ item.quantidadeDisponivel }}/{{ item.quantidadeVendida }}
                  {{ item.unidade }}
                </span>
              </p>
              <div class="grid gap-2 sm:grid-cols-2">
                <div>
                  <Label>Qtd. nesta NF</Label>
                  <Input
                    v-model.number="linha(item.itemPedidoId).quantidade"
                    type="number"
                    :min="0"
                    :max="item.quantidadeDisponivel"
                    step="0.0001"
                  />
                </div>
                <div>
                  <Label>Descrição na NF</Label>
                  <Input v-model="linha(item.itemPedidoId).descricao" maxlength="120" />
                </div>
              </div>
              <template v-if="item.avulso">
                <div class="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label obrigatorio class="inline-flex items-center gap-1">
                      NCM (avulso) <AjudaTermo termo="ncm" />
                    </Label>
                    <Input
                      v-model="linha(item.itemPedidoId).ncm"
                      maxlength="10"
                      :invalido="!!errosNf[`ncm-${item.itemPedidoId}`]"
                    />
                    <MensagemErro :mensagem="errosNf[`ncm-${item.itemPedidoId}`]" />
                  </div>
                  <div>
                    <Label obrigatorio>Origem</Label>
                    <Input
                      v-model="linha(item.itemPedidoId).origemFiscal"
                      maxlength="1"
                      :invalido="!!errosNf[`origem-${item.itemPedidoId}`]"
                    />
                    <MensagemErro :mensagem="errosNf[`origem-${item.itemPedidoId}`]" />
                  </div>
                </div>
              </template>
              <p v-else class="text-xs text-texto-secundario">
                <AjudaTermo termo="ncm">NCM</AjudaTermo> {{ item.ncm || '—' }} ·
                <AjudaTermo termo="cest">CEST</AjudaTermo> {{ item.cest || '—' }} · origem
                {{ item.origemFiscal || '—' }}
                <template v-if="item.codigoInterno"> · {{ item.codigoInterno }}</template>
              </p>
            </div>
          </label>
        </div>
      </div>

      <div v-if="prep.notas.length" class="space-y-2">
        <p class="text-xs font-semibold text-texto-secundario">Notas deste pedido</p>
        <div v-for="nf in prep.notas" :key="nf.id" class="rounded border border-borda p-2 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span>
              {{ rotuloNf(nf.status) }}
              <template v-if="nf.numero"> · nº {{ nf.numero }}/{{ nf.serie }}</template>
              <template v-if="nf.respostaFocus?._mock"> (simulação)</template>
            </span>
            <div class="flex flex-wrap gap-1">
              <Button
                v-if="nf.arquivoPdfId"
                variante="fantasma"
                tamanho="sm"
                @click="baixarDoc(nf.arquivoPdfId!, `danfe-${nf.numero || nf.id}.pdf`)"
              >
                DANFE
              </Button>
              <Button
                v-if="nf.arquivoXmlId"
                variante="fantasma"
                tamanho="sm"
                @click="baixarDoc(nf.arquivoXmlId!, `nfe-${nf.numero || nf.id}.xml`)"
              >
                XML
              </Button>
              <Button
                v-if="podeCancelarNf && nf.status === 'AUTORIZADA'"
                variante="fantasma"
                tamanho="sm"
                @click="
                  cancelNfId = nf.id;
                  justifCancel = '';
                  confirmCancelNf = false;
                  limparErros(errosCancelNf);
                "
              >
                Cancelar NF
              </Button>
            </div>
          </div>
          <p v-if="nf.mensagemErro" class="mt-1 text-texto-secundario">
            {{
              nf.respostaFocus?._mock
                ? 'Documento demonstrativo, sem efeito na Sefaz.'
                : nf.mensagemErro
            }}
          </p>
          <div
            v-if="cancelNfId === nf.id"
            class="mt-2 space-y-2 rounded border border-borda bg-superficie p-2"
          >
            <Label obrigatorio>Justificativa (≥15)</Label>
            <Textarea v-model="justifCancel" :rows="2" :invalido="!!errosCancelNf.justificativa" />
            <MensagemErro :mensagem="errosCancelNf.justificativa" />
            <label class="flex items-center gap-2">
              <input v-model="confirmCancelNf" type="checkbox" />
              Confirmo o cancelamento fiscal
            </label>
            <MensagemErro :mensagem="errosCancelNf.confirmado" />
            <Button tamanho="sm" :carregando="cancelandoNf" @click="confirmarCancelNf(nf)">
              Confirmar
            </Button>
          </div>
          <AcoesNfeEventos
            v-if="nf.status === 'AUTORIZADA'"
            class="mt-2"
            :nota-id="nf.id"
            :status="nf.status"
            :email-padrao="prep.emailDestinatarioPadrao"
            :eventos="nf.eventos"
            :simulado="Boolean(nf.respostaFocus?._mock)"
            @atualizado="recarregarPrep"
          />
        </div>
      </div>

      <MensagemErro :mensagem="errosNf.itens" />
      <div class="flex justify-end gap-2">
        <Button variante="secundario" :disabled="emitindo" @click="modalNf = false">Fechar</Button>
        <Button
          :carregando="emitindo"
          :disabled="
            prep.statusPedido === 'CANCELADO' || (!prep.emissaoRealHabilitada && !simulacaoNf)
          "
          @click="confirmarEmissao"
        >
          {{ simulacaoNf ? 'Simular' : 'Enviar' }} <AjudaTermo termo="nfe">NF-e</AjudaTermo>
        </Button>
      </div>
    </div>
  </Dialog>
</template>
