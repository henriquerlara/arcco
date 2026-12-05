<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter, RouterLink } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import {
  Plus,
  CheckCircle2,
  Circle,
  CalendarClock,
  User,
  Target,
  ChevronLeft,
  ChevronRight,
} from 'lucide-vue-next';
import {
  TipoAtividade,
  avancarPeriodo,
  fimMes,
  fimSemana,
  inicioMes,
  inicioSemana,
} from '@arcco/contratos';
import CabecalhoPagina from '@/components/layout/CabecalhoPagina.vue';
import EstadoVazio from '@/components/compartilhados/EstadoVazio.vue';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import Skeleton from '@/components/compartilhados/Skeleton.vue';
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Select from '@/components/ui/Select.vue';
import Card from '@/components/ui/Card.vue';
import Dialog from '@/components/ui/Dialog.vue';
import Label from '@/components/ui/Label.vue';
import Textarea from '@/components/ui/Textarea.vue';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
import SeletorUsuario from '@/components/formularios/SeletorUsuario.vue';
import AtividadeFormulario from './AtividadeFormulario.vue';
import EntregaFormulario from './EntregaFormulario.vue';
import AgendaCalendario from './AgendaCalendario.vue';
import type { Atividade } from '@/types';
import { servicoAtividades } from '@/services';
import {
  ROTULO_TIPO_ATIVIDADE,
  ROTULO_TIPO_ATIVIDADE_COMERCIAL,
  opcoesDe,
} from '@/composables/rotulos';
import { LEGENDA_TIPOS_COMERCIAL } from '@/composables/agenda-cores';
import { formatarDataHora, estaAtrasada } from '@/composables/formatadores';
import { useNotificacao } from '@/composables/useNotificacao';
import { cn } from '@/composables/cn';
const rota = useRoute();
const router = useRouter();
const queryClient = useQueryClient();
const { notificarErro, sucesso } = useNotificacao();
type SituacaoAgenda = 'pendentes' | 'atrasadas' | 'concluidas' | 'todas' | 'entregas';
type VistaAgenda = 'lista' | 'semana' | 'mes';
const situacao = ref<SituacaoAgenda>(
  rota.query.entregas === '1'
    ? 'entregas'
    : rota.query.atrasadas === '1' || rota.query.atrasadas === 'true'
      ? 'atrasadas'
      : 'pendentes',
);
const tipo = ref('');
const responsavelId = ref<string | null>(null);
const vista = ref<VistaAgenda>(
  rota.query.vista === 'semana' || rota.query.vista === 'mes'
    ? (rota.query.vista as VistaAgenda)
    : 'lista',
);
const ancora = ref(new Date());
const formAberto = ref(false);
const atividadeEmEdicao = ref<Atividade | null>(null);
const entregaAberto = ref(false);
const entregaPedidoId = ref<string | null>(null);
const atividadeAberta = ref<Atividade | null>(null);
const concluirEntregaId = ref<string | null>(null);
const concluirEntregaAberto = ref(false);
const concluirFuId = ref<string | null>(null);
const concluirFuAberto = ref(false);
const resultadoFu = ref('');
const errosFu = criarErrosFormulario();
const opcoesTipo = computed(() => [
  { valor: '', rotulo: 'Todos os tipos' },
  ...opcoesDe(ROTULO_TIPO_ATIVIDADE_COMERCIAL as Record<string, string>),
]);
const opcoesSituacao = computed(() => [
  { valor: 'pendentes', rotulo: 'Pendentes' },
  { valor: 'entregas', rotulo: 'Entregas a fazer' },
  { valor: 'atrasadas', rotulo: 'Atrasadas' },
  { valor: 'concluidas', rotulo: 'Concluídas' },
  { valor: 'todas', rotulo: 'Todas' },
]);
const opcoesVista = [
  { valor: 'lista', rotulo: 'Lista' },
  { valor: 'semana', rotulo: 'Semana' },
  { valor: 'mes', rotulo: 'Mês' },
];
watch(
  () => rota.query.atrasadas,
  (valor) => {
    if (valor === '1' || valor === 'true') situacao.value = 'atrasadas';
  },
);
watch(situacao, (valor) => {
  const querAtrasadas = valor === 'atrasadas';
  const naUrl = rota.query.atrasadas === '1' || rota.query.atrasadas === 'true';
  if (querAtrasadas === naUrl) return;
  void router.replace({
    query: querAtrasadas
      ? { ...rota.query, atrasadas: '1' }
      : { ...rota.query, atrasadas: undefined },
  });
});
function sincronizarVistaNaUrl(valor: VistaAgenda) {
  const atual = typeof rota.query.vista === 'string' ? rota.query.vista : 'lista';
  if (valor === atual || (valor === 'lista' && !rota.query.vista)) return;
  const proxima = { ...rota.query } as Record<string, unknown>;
  if (valor === 'lista') delete proxima.vista;
  else proxima.vista = valor;
  void router.replace({ query: proxima as typeof rota.query });
}
watch(vista, (valor) => sincronizarVistaNaUrl(valor));
watch(
  () => rota.query.vista,
  (v) => {
    const desejada: VistaAgenda = v === 'semana' || v === 'mes' ? v : 'lista';
    if (vista.value !== desejada) vista.value = desejada;
  },
);
function escolherVista(valor: VistaAgenda) {
  vista.value = valor;
  sincronizarVistaNaUrl(valor);
}
const intervaloCalendario = computed(() => {
  if (vista.value === 'semana') {
    return { de: inicioSemana(ancora.value), ate: fimSemana(ancora.value) };
  }
  if (vista.value === 'mes') {
    const dias = /* grade completa */ {
      de: inicioSemana(inicioMes(ancora.value)),
      ate: fimSemana(fimMes(ancora.value)),
    };
    return dias;
  }
  return null;
});
const rotuloPeriodo = computed(() => {
  const a = ancora.value;
  if (vista.value === 'semana') {
    const i = inicioSemana(a);
    const f = fimSemana(a);
    const fmt = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
    return `${fmt(i)} – ${fmt(f)} ${f.getFullYear()}`;
  }
  return a.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
});
const filtros = computed(() => {
  const base: Record<string, unknown> = {
    tipo: situacao.value === 'entregas' ? TipoAtividade.ENTREGA : tipo.value || undefined,
    responsavelId: responsavelId.value ?? undefined,
    atrasadas: situacao.value === 'atrasadas' ? true : undefined,
    entregasAFazer: situacao.value === 'entregas' ? true : undefined,
    concluida:
      situacao.value === 'todas' || situacao.value === 'atrasadas' || situacao.value === 'entregas'
        ? undefined
        : situacao.value === 'concluidas',
    porPagina: vista.value === 'lista' ? 50 : 500,
  };
  const faixa = intervaloCalendario.value;
  if (faixa) {
    base.de = faixa.de.toISOString();
    base.ate = faixa.ate.toISOString();
  }
  return base;
});
const { data, isLoading, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['atividades', filtros.value]),
  queryFn: () => servicoAtividades.listar(filtros.value),
});
const linhas = computed(() => data.value?.dados ?? []);
async function invalidarAgenda() {
  await queryClient.invalidateQueries({ queryKey: ['atividades'] });
  await queryClient.invalidateQueries({ queryKey: ['resumo-agenda'] });
}
async function confirmarFollowUp() {
  if (!concluirFuId.value) return;
  limparErros(errosFu);
  if (resultadoFu.value.trim().length < 2) {
    errosFu.resultado = 'Informe o resultado do contato (mínimo 2 caracteres)';
  }
  if (temErros(errosFu)) return;
  try {
    await servicoAtividades.concluirFollowUp(concluirFuId.value, resultadoFu.value.trim());
    sucesso('Follow-up concluído. Sai da lista de pendentes e permanece em Concluídas.');
    concluirFuAberto.value = false;
    atividadeAberta.value = null;
    await invalidarAgenda();
  } catch (e) {
    notificarErro(e);
  }
}
async function alternar(ativ: Atividade) {
  if (ativ.tipo === TipoAtividade.ENTREGA && !ativ.concluida) {
    concluirEntregaId.value = ativ.id;
    concluirEntregaAberto.value = true;
    return;
  }
  if (ativ.tipo === TipoAtividade.FOLLOW_UP && !ativ.concluida) {
    concluirFuId.value = ativ.id;
    resultadoFu.value = '';
    limparErros(errosFu);
    concluirFuAberto.value = true;
    return;
  }
  if (ativ.concluida) return;
  try {
    await servicoAtividades.concluir(ativ.id, true);
    sucesso('Atividade concluída. Sai da lista de pendentes e permanece em Concluídas.');
    atividadeAberta.value = null;
    await invalidarAgenda();
  } catch (e) {
    notificarErro(e);
  }
}
async function confirmarConclusaoEntrega(final: boolean) {
  if (!concluirEntregaId.value) return;
  try {
    await servicoAtividades.concluirEntrega(concluirEntregaId.value, final);
    sucesso(
      final
        ? 'Entrega final registrada. O pedido segue para Entregue.'
        : 'Entrega parcial registrada. O pedido permanece na coluna atual.',
    );
    concluirEntregaAberto.value = false;
    atividadeAberta.value = null;
    await invalidarAgenda();
    await queryClient.invalidateQueries({ queryKey: ['pipeline-comercial'] });
  } catch (e) {
    notificarErro(e);
  }
}
async function abrirDetalhe(ativ: Atividade) {
  atividadeAberta.value = ativ;
  try {
    atividadeAberta.value = await servicoAtividades.obter(ativ.id);
  } catch {
    /* mantém o resumo da lista */
  }
}
function editar(ativ: Atividade) {
  atividadeAberta.value = null;
  atividadeEmEdicao.value = ativ;
  formAberto.value = true;
}
function enderecoEntrega(ativ: Atividade) {
  const rua = [ativ.entregaLogradouro, ativ.entregaNumero].filter(Boolean).join(', ');
  const cidade = [ativ.entregaCidade, ativ.entregaUf].filter(Boolean).join(' / ');
  return [rua, ativ.entregaBairro, cidade, ativ.entregaCep].filter(Boolean).join(' · ');
}
function novaAtividade() {
  atividadeEmEdicao.value = null;
  formAberto.value = true;
}
function contatoDaAtividade(ativ: Atividade) {
  return ativ.contato ?? ativ.oportunidade?.contato ?? null;
}
function rotuloTipo(t: string) {
  if (ROTULO_TIPO_ATIVIDADE_COMERCIAL[t as TipoAtividade]) {
    return ROTULO_TIPO_ATIVIDADE_COMERCIAL[t as TipoAtividade];
  }
  return ROTULO_TIPO_ATIVIDADE[t as TipoAtividade] ?? t;
}
function navegar(delta: number) {
  if (vista.value === 'semana' || vista.value === 'mes') {
    ancora.value = avancarPeriodo(ancora.value, vista.value, delta);
  }
}
function irHoje() {
  ancora.value = new Date();
}
async function aoSalvarFormulario() {
  await invalidarAgenda();
  await refetch();
}
</script>

<template>
  <div class="space-y-5">
    <CabecalhoPagina titulo="Agenda" descricao="Tarefas, follow-ups e compromissos da equipe.">
      <template #acoes>
        <Button @click="novaAtividade"><Plus class="size-4" /> Nova atividade</Button>
      </template>
    </CabecalhoPagina>

    <div class="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
      <Select v-model="situacao" :opcoes="opcoesSituacao" />
      <Select v-model="tipo" :opcoes="opcoesTipo" />
      <SeletorUsuario v-model="responsavelId" incluir-vazio rotulo-vazio="Todos os responsáveis" />
      <div
        class="flex rounded-md border border-borda bg-branco p-0.5"
        role="tablist"
        aria-label="Visualização da agenda"
        data-testid="agenda-vista"
      >
        <button
          v-for="op in opcoesVista"
          :key="op.valor"
          type="button"
          role="tab"
          :aria-selected="vista === op.valor"
          :data-vista="op.valor"
          :class="
            cn(
              'flex-1 rounded px-2 py-1.5 text-xs font-medium',
              vista === op.valor
                ? 'bg-carvao text-branco'
                : 'text-texto-secundario hover:bg-marfim',
            )
          "
          @click="escolherVista(op.valor as VistaAgenda)"
        >
          {{ op.rotulo }}
        </button>
      </div>
    </div>

    <div
      v-if="vista !== 'lista'"
      class="flex flex-wrap items-center justify-between gap-2"
      data-testid="agenda-nav-periodo"
    >
      <div class="flex items-center gap-1">
        <Button variante="secundario" class="!px-2" aria-label="Anterior" @click="navegar(-1)">
          <ChevronLeft class="size-4" />
        </Button>
        <Button variante="secundario" class="!px-2" aria-label="Próximo" @click="navegar(1)">
          <ChevronRight class="size-4" />
        </Button>
        <Button variante="secundario" data-testid="agenda-hoje" @click="irHoje">Hoje</Button>
      </div>
      <p class="text-sm font-medium capitalize text-texto">{{ rotuloPeriodo }}</p>
      <ul class="flex flex-wrap gap-2 text-[11px] text-texto-secundario">
        <li
          v-for="item in LEGENDA_TIPOS_COMERCIAL"
          :key="item.tipo"
          class="flex items-center gap-1"
        >
          <span class="inline-block size-2.5 rounded-sm" :style="{ backgroundColor: item.cor }" />
          {{ item.rotulo }}
        </li>
      </ul>
    </div>

    <EstadoErro v-if="isError" :erro="error" @tentar-novamente="refetch()" />
    <div v-else-if="isLoading" class="space-y-2">
      <Skeleton v-for="n in 5" :key="n" class="h-16 w-full" />
    </div>
    <template v-else-if="vista !== 'lista'">
      <EstadoVazio
        v-if="linhas.length === 0"
        titulo="Nada neste período"
        descricao="Nenhuma atividade com os filtros atuais neste intervalo."
        :icone="CalendarClock"
      /><AgendaCalendario
        v-else
        :modo="vista"
        :ancora="ancora"
        :atividades="linhas"
        @selecionar="abrirDetalhe"
      /> </template
    ><EstadoVazio
      v-else-if="linhas.length === 0"
      titulo="Nenhuma atividade"
      descricao="Nada pendente neste filtro. Atividades concluídas ficam em Concluídas."
      :icone="CalendarClock"
    >
      <template #acao>
        <Button @click="novaAtividade"><Plus class="size-4" /> Nova atividade</Button>
      </template>
    </EstadoVazio>
    <div v-else class="space-y-2">
      <Card v-for="ativ in linhas" :key="ativ.id" class="flex items-center gap-4 p-4">
        <button
          class="shrink-0"
          :title="ativ.concluida ? 'Concluída' : 'Marcar como concluída'"
          :disabled="ativ.concluida"
          @click="alternar(ativ)"
        >
          <CheckCircle2 v-if="ativ.concluida" class="size-6 text-sucesso" /><Circle
            v-else
            class="size-6 text-texto-secundario hover:text-dourado"
          />
        </button>

        <button class="min-w-0 flex-1 text-left" @click="abrirDetalhe(ativ)">
          <div class="flex items-center gap-2">
            <p
              :class="
                cn(
                  'truncate text-sm font-medium',
                  ativ.concluida ? 'text-texto-secundario line-through' : 'text-texto',
                )
              "
            >
              {{ ativ.titulo }}
            </p>
            <Badge variante="neutro">{{ rotuloTipo(ativ.tipo) }}</Badge>
          </div>
          <div class="mt-1 flex flex-wrap items-center gap-3 text-xs text-texto-secundario">
            <span
              class="flex items-center gap-1"
              :class="
                !ativ.concluida && estaAtrasada(ativ.vencimento) ? 'font-medium text-erro' : ''
              "
            >
              <CalendarClock class="size-3.5" /> {{ formatarDataHora(ativ.vencimento) }}
            </span>
            <RouterLink
              v-if="contatoDaAtividade(ativ)"
              :to="`/app/contatos/${contatoDaAtividade(ativ)!.id}`"
              class="flex items-center gap-1 hover:text-dourado-hover"
              @click.stop
            >
              <User class="size-3.5" /> {{ contatoDaAtividade(ativ)!.nome }}
            </RouterLink>
            <span v-if="ativ.oportunidade" class="flex items-center gap-1">
              <Target class="size-3.5" /> {{ ativ.oportunidade.codigo }}
            </span>
            <span v-if="ativ.pedido" class="flex items-center gap-1">
              {{ ativ.pedido.numero }}
            </span>
            <Badge v-if="ativ.conclusaoEntrega" variante="neutro">
              {{ ativ.conclusaoEntrega === 'FINAL' ? 'Entrega final' : 'Entrega parcial' }}
            </Badge>
            <span v-if="enderecoEntrega(ativ)" class="truncate">{{ enderecoEntrega(ativ) }}</span>
          </div>
        </button>

        <RouterLink
          v-if="ativ.oportunidadeId"
          :to="`/app/oportunidades/${ativ.oportunidadeId}`"
          class="shrink-0 rounded-md p-2 text-texto-secundario hover:bg-marfim hover:text-dourado-hover"
          title="Ver negócio"
        >
          <Target class="size-4" />
        </RouterLink>
      </Card>
    </div>

    <AtividadeFormulario
      v-model="formAberto"
      :atividade="atividadeEmEdicao"
      @salvo="aoSalvarFormulario"
    />
    <EntregaFormulario
      v-model="entregaAberto"
      :pedido-id="entregaPedidoId"
      @salvo="aoSalvarFormulario"
    />

    <Dialog
      :model-value="!!atividadeAberta"
      :titulo="atividadeAberta?.titulo ?? 'Atividade'"
      tamanho="md"
      @update:model-value="(v) => { if (!v) atividadeAberta = null; }"
    >
      <div v-if="atividadeAberta" class="space-y-3 text-sm">
        <div class="flex flex-wrap items-center gap-2">
          <Badge variante="neutro">{{ rotuloTipo(atividadeAberta.tipo) }}</Badge>
          <Badge v-if="atividadeAberta.concluida" variante="sucesso">Concluída</Badge>
          <Badge v-else-if="estaAtrasada(atividadeAberta.vencimento)" variante="erro">Atrasada</Badge>
        </div>
        <p class="text-texto-secundario">{{ formatarDataHora(atividadeAberta.vencimento) }}</p>
        <p v-if="atividadeAberta.responsavel">Responsável: {{ atividadeAberta.responsavel.nome }}</p>
        <p v-if="atividadeAberta.descricao" class="whitespace-pre-wrap text-texto">
          {{ atividadeAberta.descricao }}
        </p>
        <p v-if="enderecoEntrega(atividadeAberta)">
          <span class="font-medium text-texto">Endereço. </span>
          {{ enderecoEntrega(atividadeAberta) }}
          <span v-if="atividadeAberta.entregaComplemento">
            · {{ atividadeAberta.entregaComplemento }}
          </span>
        </p>
        <p v-if="atividadeAberta.contatoLocalNome">
          Contato no local: {{ atividadeAberta.contatoLocalNome }}
          <template v-if="atividadeAberta.contatoLocalTelefone">
            · {{ atividadeAberta.contatoLocalTelefone }}
          </template>
        </p>
        <div v-if="atividadeAberta.itensConferencia?.length">
          <p class="mb-1 text-xs font-semibold uppercase tracking-wide text-texto-secundario">
            Itens para conferência
          </p>
          <ul class="space-y-1 text-xs">
            <li v-for="item in atividadeAberta.itensConferencia" :key="item.id">
              {{ item.descricaoComercial }} · {{ item.quantidade }} {{ item.unidade }}
            </li>
          </ul>
        </div>
        <p v-if="atividadeAberta.resultadoConclusao" class="text-texto-secundario">
          Resultado: {{ atividadeAberta.resultadoConclusao }}
        </p>
      </div>
      <div v-if="atividadeAberta" class="mt-4 flex flex-wrap justify-end gap-2">
        <Button variante="secundario" @click="editar(atividadeAberta)">Editar</Button>
        <Button v-if="!atividadeAberta.concluida" @click="alternar(atividadeAberta)">
          Marcar como concluída
        </Button>
      </div>
    </Dialog>

    <Dialog v-model="concluirEntregaAberto" titulo="Concluir entrega">
      <div class="space-y-2 text-sm text-texto-secundario">
        <p>
          <span class="font-medium text-texto">Entrega final</span> conclui o compromisso e move o
          pedido para Entregue.
        </p>
        <p>
          <span class="font-medium text-texto">Entrega parcial</span> conclui este compromisso. O
          pedido permanece na coluna atual para uma nova entrega.
        </p>
      </div>
      <div class="mt-4 flex flex-wrap justify-end gap-2">
        <Button variante="secundario" @click="concluirEntregaAberto = false">Cancelar</Button>
        <Button variante="secundario" @click="confirmarConclusaoEntrega(false)">
          Entrega parcial
        </Button>
        <Button @click="confirmarConclusaoEntrega(true)">Entrega final</Button>
      </div>
    </Dialog>

    <Dialog v-model="concluirFuAberto" titulo="Resultado do follow-up">
      <p class="mb-2 text-sm text-texto-secundario">
        Informe o resultado do contato — fica no histórico do negócio.
      </p>
      <div class="space-y-1.5">
        <Label obrigatorio>Resultado</Label>
        <Textarea
          v-model="resultadoFu"
          placeholder="Ex.: Cliente pediu revisão de prazo"
          :invalido="!!errosFu.resultado"
        />
        <MensagemErro :mensagem="errosFu.resultado" />
      </div>
      <div class="mt-4 flex justify-end gap-2">
        <Button variante="secundario" @click="concluirFuAberto = false">Cancelar</Button>
        <Button @click="confirmarFollowUp">Concluir</Button>
      </div>
    </Dialog>
  </div>
</template>
