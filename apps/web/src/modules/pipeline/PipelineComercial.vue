<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { ChevronDown, ChevronUp, Filter, Plus, Search } from 'lucide-vue-next';
import CabecalhoPagina from '@/components/layout/CabecalhoPagina.vue';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import Skeleton from '@/components/compartilhados/Skeleton.vue';
import SeletorUsuario from '@/components/formularios/SeletorUsuario.vue';
import SeletorContato from '@/components/formularios/SeletorContato.vue';
import Button from '@/components/ui/Button.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import Select from '@/components/ui/Select.vue';
import Dialog from '@/components/ui/Dialog.vue';
import OportunidadeFormulario from '@/modules/oportunidades/OportunidadeFormulario.vue';
import EntregaFormulario from '@/modules/atividades/EntregaFormulario.vue';
import ListaNegociosPainel from './ListaNegociosPainel.vue';
import {
  ErroRequisicao,
  servicoAtividades,
  servicoOportunidades,
  servicoPedidos,
  type CardKanbanNegocio,
  type CardKanbanPedido,
  type ColunaKanbanComercial,
} from '@/services';
import { formatarMoeda, formatarDataCurta } from '@/composables/formatadores';
import { cn } from '@/composables/cn';
import AjudaTermo from '@/components/ui/AjudaTermo.vue';
import { useAutenticacaoStore } from '@/stores/autenticacao';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
type AvisoKanban = {
  codigo: string;
  mensagem: string;
  entregaAtividadeId?: string;
};
const auth = useAutenticacaoStore();
const router = useRouter();
const rota = useRoute();
const queryClient = useQueryClient();
type VistaNegocios = 'kanban' | 'lista';
const vista = computed<VistaNegocios>(() => (rota.query.vista === 'lista' ? 'lista' : 'kanban'));
const opcoesVista = [
  { valor: 'kanban', rotulo: 'Kanban' },
  { valor: 'lista', rotulo: 'Lista' },
];
function escolherVista(v: VistaNegocios) {
  const query: Record<string, string | string[] | undefined | null> = {
    ...rota.query,
    vista: v,
  };
  if (v === 'kanban') delete query.lista;
  else if (!query.lista) query.lista = 'negocios';
  void router.replace({ query });
}
const responsavelId = ref<string | null>(null);
const parceiroId = ref<string | null>(null);
const periodoDe = ref('');
const periodoAte = ref('');
const escopo = ref(
  rota.query.escopo === 'pre' || rota.query.escopo === 'pos' ? String(rota.query.escopo) : 'todos',
);
const finalizadosDias = ref('30');
const filtrosVisiveis = ref(false);
const filtrosAtivos = computed(() => {
  let n = 0;
  if (responsavelId.value) n += 1;
  if (parceiroId.value) n += 1;
  if (escopo.value !== 'todos') n += 1;
  if (finalizadosDias.value !== '30') n += 1;
  if (periodoDe.value) n += 1;
  if (periodoAte.value) n += 1;
  return n;
});
function limparFiltros() {
  responsavelId.value = null;
  parceiroId.value = null;
  escopo.value = 'todos';
  finalizadosDias.value = '30';
  periodoDe.value = '';
  periodoAte.value = '';
}
const destaqueColuna = ref(typeof rota.query.coluna === 'string' ? rota.query.coluna : '');
watch(
  () => rota.query.coluna,
  (v) => {
    destaqueColuna.value = typeof v === 'string' ? v : '';
    if (!destaqueColuna.value) return;
    const posKeys = [
      'PEDIDO_CONFIRMADO',
      'EM_SEPARACAO',
      'PRONTO_ENTREGA',
      'ENTREGUE',
      'PEDIDO_FINALIZADO',
    ];
    escopo.value = posKeys.includes(destaqueColuna.value) ? 'pos' : 'pre';
  },
  { immediate: true },
);
const formAberto = ref(false);
const entregaAberto = ref(false);
const entregaPedidoId = ref<string | null>(null);
const busca = ref('');
const buscando = ref(false);
const perdaAberto = ref(false);
const perdaCardId = ref<string | null>(null);
const perdaEtapaId = ref<string | null>(null);
const codigoMotivo = ref('PRECO');
const motivoTexto = ref('');
const errosPerda = criarErrosFormulario();
const arrastando = ref<{
  tipo: 'NEGOCIO' | 'PEDIDO';
  id: string;
  origemChave: string;
} | null>(null);
const finalizarAberto = ref(false);
const finalizarPedidoId = ref<string | null>(null);
const finalizarOrigem = ref('ENTREGUE');
const finalizarMarcarPago = ref(false);
const finalizando = ref(false);
const FASES_POS = [
  'PEDIDO_CONFIRMADO',
  'EM_SEPARACAO',
  'PRONTO_ENTREGA',
  'ENTREGUE',
  'PEDIDO_FINALIZADO',
] as const;
const avisosAberto = ref(false);
const avisosLista = ref<AvisoKanban[]>([]);
const avisosProcessando = ref(false);
const avisosPendentes = ref<{
  id: string;
  origem: string;
  destino: (typeof FASES_POS)[number];
  marcarPago?: boolean;
} | null>(null);
const retrocessoAberto = ref(false);
const retrocessoProcessando = ref(false);
const retrocessoPendente = ref<{
  id: string;
  origem: string;
  destino: (typeof FASES_POS)[number];
  marcarPago?: boolean;
  confirmarAvisos?: boolean;
} | null>(null);
const entregaAbertaId = computed(() => {
  const a = avisosLista.value.find((x) => x.codigo === 'ENTREGA_EM_ABERTO' && x.entregaAtividadeId);
  return a?.entregaAtividadeId ?? null;
});
function indiceFasePos(fase: string): number {
  return (FASES_POS as readonly string[]).indexOf(fase);
}
function ehRetrocessoPos(origem: string, destino: string): boolean {
  const a = indiceFasePos(origem);
  const b = indiceFasePos(destino);
  if (a < 0 || b < 0) return false;
  return b < a;
}
const erroMovimento = ref<string | null>(null);
const etapasPre = ref<Record<string, string>>({});
const ORDEM_PRE = ['NOVO_CONTATO', 'ORCAMENTO_EM_ABERTO'] as const;
function ehRetrocessoPre(origem: string, destino: string): boolean {
  if (destino === 'PERDIDO') return false;
  if (origem === 'PERDIDO') return true;
  const a = (ORDEM_PRE as readonly string[]).indexOf(origem);
  const b = (ORDEM_PRE as readonly string[]).indexOf(destino);
  if (a < 0 || b < 0) return false;
  return b < a;
}
const filtros = computed(() => ({
  responsavelId: responsavelId.value ?? undefined,
  parceiroId: parceiroId.value ?? undefined,
  periodoDe: periodoDe.value || undefined,
  periodoAte: periodoAte.value || undefined,
  escopo: escopo.value as 'pre' | 'pos' | 'todos',
  finalizadosDias: Number(finalizadosDias.value),
}));
const { data, isLoading, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['pipeline-comercial', filtros.value]),
  queryFn: () => servicoOportunidades.pipeline(filtros.value),
  enabled: computed(() => vista.value === 'kanban'),
});
const board = computed(() => data.value);
const pre = ref<ColunaKanbanComercial[]>([]);
const pos = ref<ColunaKanbanComercial[]>([]);
function faixaColunas(quantidade: number) {
  const n = Math.max(quantidade, 1);
  return {
    gridTemplateColumns: `repeat(${n}, minmax(10.5rem, 1fr))`,
    minWidth: `calc(${n} * 10.5rem + ${Math.max(n - 1, 0)} * 0.75rem)`,
  };
}
watch(
  board,
  (v) => {
    if (!v) return;
    pre.value = v.preVenda.map((c) => ({ ...c, cards: [...c.cards] }));
    pos.value = v.posVenda.map((c) => ({ ...c, cards: [...c.cards] }));
    if (v.etapasPre) etapasPre.value = v.etapasPre;
  },
  { immediate: true },
);
const motivos = computed(() => board.value?.motivosPerda ?? []);
const totalAbertos = computed(() => board.value?.totalOrcamentosAbertos ?? 0);
const opcoesEscopo = [
  { valor: 'todos', rotulo: 'Pré e pós-venda' },
  { valor: 'pre', rotulo: 'Apenas pré-venda' },
  { valor: 'pos', rotulo: 'Apenas pós-venda' },
];
const opcoesFinalizados = [
  { valor: '30', rotulo: 'Finalizados · 30 dias' },
  { valor: '90', rotulo: 'Finalizados · 90 dias' },
  { valor: '0', rotulo: 'Todos os finalizados' },
];
const opcoesMotivo = computed(() =>
  motivos.value.map((m) => ({ valor: m.codigo, rotulo: m.rotulo })),
);
function asNegocio(card: CardKanbanNegocio | CardKanbanPedido): CardKanbanNegocio {
  return card as CardKanbanNegocio;
}
function asPedido(card: CardKanbanNegocio | CardKanbanPedido): CardKanbanPedido {
  return card as CardKanbanPedido;
}
function abrirNegocio(id: string, query?: Record<string, string>) {
  void router.push({ name: 'oportunidade-detalhe', params: { id }, query });
}
function abrirPedido(card: CardKanbanPedido) {
  void router.push({
    name: 'oportunidade-detalhe',
    params: { id: card.oportunidadeId },
    query: { pedidoId: card.id },
  });
}
function pedidoAguardandoAgenda(card: CardKanbanPedido): boolean {
  return Boolean(card.entregaAgendada ?? card.entregaAtividadeId ?? card.dataEntrega);
}
function podeAgendarEntrega(card: CardKanbanPedido): boolean {
  return !pedidoAguardandoAgenda(card);
}
function agendarEntrega(card: CardKanbanPedido, ev: Event) {
  ev.stopPropagation();
  entregaPedidoId.value = card.id;
  entregaAberto.value = true;
}
async function executarBusca() {
  const q = busca.value.trim();
  if (!q) return;
  buscando.value = true;
  erroMovimento.value = null;
  try {
    const r = await servicoOportunidades.buscarKanban(q);
    if (!r.oportunidadeId) {
      erroMovimento.value = 'Nenhum negócio encontrado';
      return;
    }
    const query: Record<string, string> = {};
    if (r.tipo === 'ORCAMENTO' && r.destaque?.orcamentoId) {
      query.orcamentoId = String(r.destaque.orcamentoId);
    }
    if (r.tipo === 'PEDIDO' && r.destaque?.pedidoId) {
      query.pedidoId = String(r.destaque.pedidoId);
    }
    abrirNegocio(r.oportunidadeId, query);
  } finally {
    buscando.value = false;
  }
}
function onDragStart(tipo: 'NEGOCIO' | 'PEDIDO', id: string, origemChave: string, ev: DragEvent) {
  arrastando.value = { tipo, id, origemChave };
  ev.dataTransfer?.setData('text/plain', `${tipo}:${id}`);
  if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
}
function onDragOver(ev: DragEvent) {
  ev.preventDefault();
}
async function soltarPre(chave: string) {
  const a = arrastando.value;
  arrastando.value = null;
  if (!a || a.tipo !== 'NEGOCIO') return;
  erroMovimento.value = null;
  if (ehRetrocessoPre(a.origemChave, chave)) {
    erroMovimento.value = 'Para voltar no funil, abra o negócio e use a linha do processo.';
    return;
  }
  const etapaId = etapasPre.value[chave];
  if (!etapaId) {
    erroMovimento.value = 'Etapa não encontrada';
    return;
  }
  if (chave === 'PERDIDO') {
    perdaCardId.value = a.id;
    perdaEtapaId.value = etapaId;
    limparErros(errosPerda);
    perdaAberto.value = true;
    return;
  }
  try {
    await servicoOportunidades.mover(a.id, etapaId);
    await queryClient.invalidateQueries({ queryKey: ['pipeline-comercial'] });
  } catch (e) {
    erroMovimento.value = e instanceof Error ? e.message : 'Falha ao mover';
    await refetch();
  }
}
async function moverPedidoPos(
  id: string,
  origem: string,
  destino: (typeof FASES_POS)[number],
  opcoes?: {
    marcarPago?: boolean;
    confirmarAvisos?: boolean;
    retrocessoConfirmado?: boolean;
  },
) {
  const retrocesso = ehRetrocessoPos(origem, destino);
  if (retrocesso && !opcoes?.retrocessoConfirmado) {
    retrocessoPendente.value = {
      id,
      origem,
      destino,
      marcarPago: opcoes?.marcarPago,
      confirmarAvisos: opcoes?.confirmarAvisos,
    };
    retrocessoAberto.value = true;
    return;
  }
  erroMovimento.value = null;
  try {
    await servicoPedidos.moverKanban(id, destino, {
      ...(retrocesso ? { permitirRetrocesso: true } : {}),
      ...(opcoes?.marcarPago ? { marcarPago: true } : {}),
      ...(opcoes?.confirmarAvisos ? { confirmarAvisos: true } : {}),
    });
    avisosAberto.value = false;
    avisosPendentes.value = null;
    avisosLista.value = [];
    retrocessoAberto.value = false;
    retrocessoPendente.value = null;
    await queryClient.invalidateQueries({ queryKey: ['pipeline-comercial'] });
  } catch (e) {
    if (e instanceof ErroRequisicao && e.codigo === 'AVISOS_KANBAN') {
      const detalhes = e.detalhes as
        | {
            avisos?: AvisoKanban[];
          }
        | undefined;
      avisosLista.value = detalhes?.avisos ?? [];
      avisosPendentes.value = {
        id,
        origem,
        destino,
        marcarPago: opcoes?.marcarPago,
      };
      avisosAberto.value = true;
      return;
    }
    erroMovimento.value = e instanceof Error ? e.message : 'Falha ao mover pedido';
    await refetch();
  }
}
async function confirmarRetrocessoMover() {
  const p = retrocessoPendente.value;
  if (!p || retrocessoProcessando.value) return;
  retrocessoProcessando.value = true;
  try {
    await moverPedidoPos(p.id, p.origem, p.destino, {
      marcarPago: p.marcarPago,
      confirmarAvisos: p.confirmarAvisos,
      retrocessoConfirmado: true,
    });
  } finally {
    retrocessoProcessando.value = false;
  }
}
function cancelarRetrocessoMover() {
  if (retrocessoProcessando.value) return;
  retrocessoAberto.value = false;
  retrocessoPendente.value = null;
}
async function confirmarAvisosMover() {
  const p = avisosPendentes.value;
  if (!p || avisosProcessando.value) return;
  avisosProcessando.value = true;
  try {
    await moverPedidoPos(p.id, p.origem, p.destino, {
      marcarPago: p.marcarPago,
      confirmarAvisos: true,
    });
  } finally {
    avisosProcessando.value = false;
  }
}
async function concluirEntregaEMover() {
  const p = avisosPendentes.value;
  const entregaId = entregaAbertaId.value;
  if (!p || !entregaId || avisosProcessando.value) return;
  avisosProcessando.value = true;
  try {
    await servicoAtividades.concluirEntrega(entregaId, true);
    await moverPedidoPos(p.id, p.origem, p.destino, {
      marcarPago: p.marcarPago,
      confirmarAvisos: true,
    });
  } catch (e) {
    erroMovimento.value = e instanceof Error ? e.message : 'Falha ao concluir entrega';
    await refetch();
  } finally {
    avisosProcessando.value = false;
  }
}
async function soltarPos(chave: string) {
  const a = arrastando.value;
  arrastando.value = null;
  if (!a || a.tipo !== 'PEDIDO') return;
  if (!(FASES_POS as readonly string[]).includes(chave)) return;
  const destino = chave as (typeof FASES_POS)[number];
  if (destino === 'PEDIDO_FINALIZADO') {
    const card = pos.value
      .flatMap((c) => c.cards)
      .find((c) => c.tipo === 'PEDIDO' && c.id === a.id) as CardKanbanPedido | undefined;
    const jaPago = card?.clientePagou !== false;
    if (!jaPago) {
      finalizarPedidoId.value = a.id;
      finalizarOrigem.value = a.origemChave;
      finalizarMarcarPago.value = false;
      finalizarAberto.value = true;
      return;
    }
  }
  await moverPedidoPos(a.id, a.origemChave, destino);
}
async function confirmarFinalizar() {
  if (!finalizarPedidoId.value || finalizando.value) return;
  finalizando.value = true;
  try {
    await moverPedidoPos(finalizarPedidoId.value, finalizarOrigem.value, 'PEDIDO_FINALIZADO', {
      marcarPago: finalizarMarcarPago.value,
    });
    finalizarAberto.value = false;
    finalizarPedidoId.value = null;
  } finally {
    finalizando.value = false;
  }
}
async function confirmarPerda() {
  if (!perdaCardId.value || !perdaEtapaId.value) return;
  limparErros(errosPerda);
  const def = motivos.value.find((m) => m.codigo === codigoMotivo.value);
  if (!codigoMotivo.value || !def) errosPerda.motivo = 'Selecione o motivo da perda';
  if (def?.exigeDescricao && !motivoTexto.value.trim()) {
    errosPerda.descricao = 'Descreva o motivo da perda';
  }
  if (temErros(errosPerda)) return;
  try {
    await servicoOportunidades.mover(
      perdaCardId.value,
      perdaEtapaId.value,
      def?.exigeDescricao ? motivoTexto.value.trim() : undefined,
      codigoMotivo.value,
    );
    perdaAberto.value = false;
    await queryClient.invalidateQueries({ queryKey: ['pipeline-comercial'] });
  } catch (e) {
    erroMovimento.value = e instanceof Error ? e.message : 'Falha ao marcar perdido';
  }
}
</script>

<template>
  <div class="flex h-full flex-col gap-3">
    <CabecalhoPagina
      titulo="Negócios"
      :descricao="
        vista === 'lista'
          ? 'Lista de negócios e pedidos'
          : `${formatarMoeda(totalAbertos)} em orçamentos abertos`
      "
    >
      <template #acoes>
        <div
          class="inline-flex rounded-md border border-borda bg-branco p-0.5"
          role="tablist"
          aria-label="Visualização"
        >
          <button
            v-for="op in opcoesVista"
            :key="op.valor"
            type="button"
            role="tab"
            :aria-selected="vista === op.valor"
            :class="
              cn(
                'rounded px-3 py-1.5 text-xs font-medium',
                vista === op.valor
                  ? 'bg-carvao text-branco'
                  : 'text-texto-secundario hover:bg-marfim',
              )
            "
            @click="escolherVista(op.valor as VistaNegocios)"
          >
            {{ op.rotulo }}
          </button>
        </div>
        <Button @click="formAberto = true">
          <Plus class="size-4" />
          Novo negócio
        </Button>
      </template>
    </CabecalhoPagina>

    <ListaNegociosPainel v-if="vista === 'lista'" :responsavel-id="responsavelId" />
    <div v-else class="flex min-h-0 flex-1 flex-col gap-3">
      <div class="space-y-2">
        <form class="flex flex-wrap items-center gap-2" @submit.prevent="executarBusca">
          <Input
            v-model="busca"
            class="min-w-[220px] flex-1"
            placeholder="Cliente, NEG, ORC, PED, parceiro…"
          />
          <Button type="submit" variante="secundario" tamanho="md" :disabled="buscando" class="shrink-0">
            <Search class="size-4" />
            Buscar
          </Button>
          <Button
            type="button"
            variante="secundario"
            tamanho="md"
            class="shrink-0"
            :class="
              cn(
                (filtrosVisiveis || filtrosAtivos > 0) && 'border-dourado bg-marfim',
              )
            "
            :aria-expanded="filtrosVisiveis"
            aria-controls="painel-filtros-negocios"
            @click="filtrosVisiveis = !filtrosVisiveis"
          >
            <Filter class="size-4" />
            Filtros
            <span
              v-if="filtrosAtivos > 0"
              class="inline-flex min-w-5 items-center justify-center rounded-full bg-carvao px-1.5 text-[10px] font-bold text-marfim"
            >
              {{ filtrosAtivos }}
            </span>
            <ChevronUp v-if="filtrosVisiveis" class="size-3.5 opacity-70" />
            <ChevronDown v-else class="size-3.5 opacity-70" />
          </Button>
        </form>
        <p class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-texto-secundario">
          <AjudaTermo termo="neg">NEG</AjudaTermo>
          <AjudaTermo termo="orc">ORC</AjudaTermo>
          <AjudaTermo termo="ped">PED</AjudaTermo>
        </p>

        <div
          v-if="filtrosVisiveis"
          id="painel-filtros-negocios"
          class="grid gap-3 rounded-md border border-borda bg-branco p-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div
            v-if="filtrosAtivos > 0"
            class="flex items-center justify-end sm:col-span-2 lg:col-span-4"
          >
            <button
              type="button"
              class="text-xs font-medium text-dourado-hover underline-offset-2 hover:underline"
              @click="limparFiltros"
            >
              Limpar filtros
            </button>
          </div>
          <div class="space-y-1">
            <p class="text-xs font-medium text-texto-secundario">Responsável</p>
            <SeletorUsuario v-model="responsavelId" incluir-vazio rotulo-vazio="Todos" />
          </div>
          <div v-if="auth.temModulo('parceiros')" class="space-y-1">
            <p class="text-xs font-medium text-texto-secundario">Parceiro</p>
            <SeletorContato v-model="parceiroId" somente-parceiros placeholder="Todos" />
          </div>
          <div class="space-y-1">
            <p class="text-xs font-medium text-texto-secundario">Escopo</p>
            <Select v-model="escopo" :opcoes="opcoesEscopo" />
          </div>
          <div class="space-y-1">
            <p class="text-xs font-medium text-texto-secundario">Finalizados</p>
            <Select v-model="finalizadosDias" :opcoes="opcoesFinalizados" />
          </div>
          <div class="space-y-1">
            <p class="text-xs font-medium text-texto-secundario">De</p>
            <Input v-model="periodoDe" type="date" />
          </div>
          <div class="space-y-1">
            <p class="text-xs font-medium text-texto-secundario">Até</p>
            <Input v-model="periodoAte" type="date" />
          </div>
        </div>
      </div>

      <p v-if="erroMovimento" class="text-sm text-erro">{{ erroMovimento }}</p>

      <EstadoErro v-if="isError" :erro="error" @tentar-novamente="refetch()" />
      <div v-else-if="isLoading" class="flex min-h-0 flex-1 gap-3">
        <Skeleton v-for="n in 4" :key="n" class="h-96 min-w-0 flex-1 basis-0" />
      </div>
      <template v-else>
        <section v-if="escopo !== 'pos'" class="flex min-h-0 flex-col gap-2">
          <h2
            class="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-texto-secundario"
          >
            Pré-venda <AjudaTermo termo="pre_venda" />
          </h2>
          <div class="overflow-x-auto pb-1">
            <div
              class="grid w-full gap-3"
              :style="faixaColunas(pre.length)"
            >
            <div
              v-for="coluna in pre"
              :key="coluna.chave"
              :data-coluna="coluna.chave"
              :class="[
                'flex min-w-0 flex-col overflow-hidden rounded-md border bg-marfim/45',
                destaqueColuna === coluna.chave
                  ? 'border-dourado ring-2 ring-dourado/40'
                  : 'border-borda/80',
              ]"
              @dragover="onDragOver"
              @drop.prevent="soltarPre(coluna.chave)"
            >
              <header class="border-b border-borda/70 bg-branco/70 px-3 py-3 backdrop-blur-sm">
                <h3 class="text-sm font-semibold leading-snug text-texto">{{ coluna.nome }}</h3>
                <span class="text-[10px] font-bold text-texto-secundario">{{
                  coluna.cards.length
                }}</span>
              </header>
              <div class="flex min-h-[120px] flex-1 flex-col gap-2 overflow-y-auto p-2.5">
                <article
                  v-for="card in coluna.cards"
                  :key="card.id"
                  draggable="true"
                  class="cursor-grab rounded-md border border-borda/90 bg-branco p-3 active:cursor-grabbing"
                  @dragstart="onDragStart('NEGOCIO', card.id, coluna.chave, $event)"
                  @click="abrirNegocio(card.id)"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <p class="text-xs font-medium text-texto-secundario">
                        {{ asNegocio(card).codigo }}
                      </p>
                      <h4 class="text-sm font-semibold text-texto">{{ asNegocio(card).titulo }}</h4>
                    </div>
                    <span class="text-[10px] text-texto-secundario"
                      >{{ asNegocio(card).diasParado }}d</span
                    >
                  </div>
                  <p class="mt-1 text-xs text-texto-secundario">
                    {{ asNegocio(card).clienteNome }}
                  </p>
                  <p
                    v-if="auth.temModulo('parceiros') && asNegocio(card).parceiroNome"
                    class="text-xs text-texto-secundario"
                  >
                    Parceiro: {{ asNegocio(card).parceiroNome
                    }}{{
                      asNegocio(card).parceiro2Nome ? ` + ${asNegocio(card).parceiro2Nome}` : ''
                    }}
                  </p>
                  <p
                    v-if="asNegocio(card).valorOrcamentoAberto != null"
                    class="mt-2 text-sm font-semibold"
                  >
                    {{ formatarMoeda(asNegocio(card).valorOrcamentoAberto!) }}
                  </p>
                  <p class="mt-1 text-[11px] text-texto-secundario">
                    {{ asNegocio(card).quantidadeOrcamentos }} orçamento(s)
                    <span v-if="asNegocio(card).responsavel">
                      · {{ asNegocio(card).responsavel!.nome }}
                    </span>
                  </p>
                </article>
              </div>
            </div>
            </div>
          </div>
        </section>

        <section v-if="escopo !== 'pre'" class="flex min-h-0 flex-col gap-2">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2
              class="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-texto-secundario"
            >
              Pós-venda <AjudaTermo termo="pos_venda" />
            </h2>
            <p class="text-[11px] text-texto-secundario">
              Arraste para avançar ou voltar · finalizado também por arrastar
            </p>
          </div>
          <div class="overflow-x-auto pb-1">
            <div
              class="grid w-full gap-3"
              :style="faixaColunas(pos.length)"
            >
            <div
              v-for="coluna in pos"
              :key="coluna.chave"
              :data-coluna="coluna.chave"
              :class="[
                'flex min-w-0 flex-col overflow-hidden rounded-md border bg-marfim/45',
                destaqueColuna === coluna.chave
                  ? 'border-dourado ring-2 ring-dourado/40'
                  : 'border-borda/80',
              ]"
              @dragover="onDragOver"
              @drop.prevent="soltarPos(coluna.chave)"
            >
              <header class="border-b border-borda/70 bg-branco/70 px-3 py-3 backdrop-blur-sm">
                <h3 class="text-sm font-semibold leading-snug text-texto">{{ coluna.nome }}</h3>
                <span class="text-[10px] font-bold text-texto-secundario">{{
                  coluna.cards.length
                }}</span>
              </header>
              <div class="flex min-h-[120px] flex-1 flex-col gap-2 overflow-y-auto p-2.5">
                <article
                  v-for="card in coluna.cards"
                  :key="card.id"
                  draggable="true"
                  class="cursor-grab rounded-md border border-borda/90 bg-branco p-3 active:cursor-grabbing"
                  @dragstart="onDragStart('PEDIDO', card.id, coluna.chave, $event)"
                  @click="abrirPedido(asPedido(card))"
                >
                  <div class="flex flex-wrap items-center gap-2">
                    <p class="text-xs font-medium text-texto-secundario">
                      {{ asPedido(card).numero }}
                    </p>
                    <span
                      v-if="asPedido(card).clientePagou === false"
                      class="rounded bg-alerta/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-alerta"
                    >
                      Não pago
                    </span>
                  </div>
                  <h4 class="text-sm font-semibold text-texto">
                    {{ asPedido(card).negocioTitulo || asPedido(card).negocioCodigo }}
                  </h4>
                  <p class="mt-1 text-xs text-texto-secundario">{{ asPedido(card).clienteNome }}</p>
                  <p class="mt-2 text-sm font-semibold">
                    {{ formatarMoeda(asPedido(card).valor) }}
                  </p>
                  <p
                    v-if="asPedido(card).dataEntrega"
                    class="mt-1 text-[11px] text-texto-secundario"
                  >
                    Entrega: {{ formatarDataCurta(asPedido(card).dataEntrega!) }}
                    <span v-if="asPedido(card).periodoEntrega === 'MANHA'"> · manhã</span
                    ><span v-else-if="asPedido(card).periodoEntrega === 'TARDE'"> · tarde</span>
                  </p>
                  <p
                    v-if="
                      coluna.chave === 'PRONTO_ENTREGA' && pedidoAguardandoAgenda(asPedido(card))
                    "
                    class="mt-2 rounded-sm bg-destaque/10 px-2 py-1.5 text-[11px] text-texto-secundario"
                  >
                    Entrega agendada. Registre a conclusão na Agenda (parcial ou final).
                  </p>
                  <div
                    v-else-if="coluna.chave === 'PRONTO_ENTREGA' && asPedido(card).entregaParcial"
                    class="mt-2 rounded-sm bg-alerta/10 px-2 py-1.5"
                  >
                    <p class="text-[10px] font-semibold uppercase tracking-wide text-alerta">
                      Entrega parcial
                    </p>
                    <p class="mt-0.5 text-[11px] text-alerta">
                      Ainda falta entregar o restante. Agende a próxima.
                    </p>
                  </div>
                  <p
                    v-if="asPedido(card).responsavel"
                    class="mt-1 text-[11px] text-texto-secundario"
                  >
                    {{ asPedido(card).responsavel!.nome }}
                  </p>
                  <Button
                    v-if="
                      auth.temModulo('agenda') &&
                      coluna.chave === 'PRONTO_ENTREGA' &&
                      podeAgendarEntrega(asPedido(card))
                    "
                    class="mt-2 w-full"
                    variante="secundario"
                    @click="agendarEntrega(asPedido(card), $event)"
                  >
                    {{ asPedido(card).entregaParcial ? 'Agendar restante' : 'Agendar entrega' }}
                  </Button>
                </article>
              </div>
            </div>
            </div>
          </div>
        </section>
      </template>
    </div>

    <OportunidadeFormulario v-model="formAberto" />
    <EntregaFormulario v-model="entregaAberto" :pedido-id="entregaPedidoId" />

    <Dialog v-model="perdaAberto" titulo="Marcar como perdido">
      <div class="space-y-3">
        <div class="space-y-1.5">
          <Label obrigatorio>Motivo</Label>
          <Select v-model="codigoMotivo" :opcoes="opcoesMotivo" :invalido="!!errosPerda.motivo" />
          <MensagemErro :mensagem="errosPerda.motivo" />
        </div>
        <div
          v-if="motivos.find((m) => m.codigo === codigoMotivo)?.exigeDescricao"
          class="space-y-1.5"
        >
          <Label obrigatorio>Descrição</Label>
          <Input
            v-model="motivoTexto"
            placeholder="Descreva o motivo"
            :invalido="!!errosPerda.descricao"
          />
          <MensagemErro :mensagem="errosPerda.descricao" />
        </div>
        <div class="flex justify-end gap-2">
          <Button variante="secundario" @click="perdaAberto = false">Cancelar</Button>
          <Button @click="confirmarPerda">Confirmar</Button>
        </div>
      </div>
    </Dialog>

    <Dialog v-model="finalizarAberto" titulo="Finalizar pedido">
      <div class="space-y-3">
        <p class="text-sm text-texto-secundario">
          Este pedido ainda não foi marcado como pago. Você pode finalizar mesmo assim — ou
          confirmar o pagamento agora.
        </p>
        <label
          class="flex items-start gap-2 rounded-md border border-borda bg-marfim/40 px-3 py-2 text-sm"
        >
          <input
            v-model="finalizarMarcarPago"
            type="checkbox"
            class="mt-0.5 size-4 rounded border-borda"
          />
          <span>
            <span class="font-medium text-texto">Cliente pagou</span>
            <span class="mt-0.5 block text-[11px] text-texto-secundario">
              Confirmação da equipe. Não recebe valores nem concilia parcelas.
            </span>
          </span>
        </label>
        <div class="flex justify-end gap-2">
          <Button variante="secundario" :disabled="finalizando" @click="finalizarAberto = false">
            Cancelar
          </Button>
          <Button :carregando="finalizando" @click="confirmarFinalizar">Finalizar</Button>
        </div>
      </div>
    </Dialog>

    <Dialog v-model="avisosAberto" titulo="Confirmar avanço no kanban">
      <div class="space-y-3">
        <p class="text-sm text-texto-secundario">
          Este movimento pula algo que costuma acontecer automaticamente. Confira antes de
          continuar.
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
            @click="concluirEntregaEMover"
          >
            Concluir entrega e mover
          </Button>
          <Button :carregando="avisosProcessando" @click="confirmarAvisosMover">
            Mover mesmo assim
          </Button>
        </div>
      </div>
    </Dialog>

    <Dialog v-model="retrocessoAberto" titulo="Voltar etapa no kanban">
      <div class="space-y-3">
        <p class="text-sm text-texto-secundario">
          Isso volta o pedido no funil. Confirme só se for correção consciente.
        </p>
        <div class="flex justify-end gap-2">
          <Button
            variante="secundario"
            :disabled="retrocessoProcessando"
            @click="cancelarRetrocessoMover"
          >
            Cancelar
          </Button>
          <Button :carregando="retrocessoProcessando" @click="confirmarRetrocessoMover">
            Voltar etapa
          </Button>
        </div>
      </div>
    </Dialog>
  </div>
</template>
