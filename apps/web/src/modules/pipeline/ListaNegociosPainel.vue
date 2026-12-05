<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { Search } from 'lucide-vue-next';
import TabelaDados, { type ColunaTabela } from '@/components/compartilhados/TabelaDados.vue';
import Paginacao from '@/components/compartilhados/Paginacao.vue';
import EstadoVazio from '@/components/compartilhados/EstadoVazio.vue';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import Button from '@/components/ui/Button.vue';
import Input from '@/components/ui/Input.vue';
import Badge from '@/components/ui/Badge.vue';
import { servicoOportunidades, servicoPedidos, type Pedido } from '@/services';
import type { Oportunidade } from '@/types';
import { formatarMoeda, formatarDataCurta } from '@/composables/formatadores';
import { cn } from '@/composables/cn';
import { refDebounced } from '@vueuse/core';
import AjudaTermo from '@/components/ui/AjudaTermo.vue';
import { rotuloStatusPedido } from '@/composables/rotulos';
type TipoLista = 'negocios' | 'pedidos';
const props = defineProps<{
  responsavelId?: string | null;
}>();
const router = useRouter();
const rota = useRoute();
const tipoLista = computed<TipoLista>(() =>
  rota.query.lista === 'pedidos' ? 'pedidos' : 'negocios',
);
function escolherTipo(tipo: TipoLista) {
  void router.replace({
    query: { ...rota.query, vista: 'lista', lista: tipo },
  });
}
const busca = ref(typeof rota.query.q === 'string' ? rota.query.q : '');
const buscaDebounced = refDebounced(busca, 350);
const pagina = ref(1);
watch(buscaDebounced, () => {
  pagina.value = 1;
});
watch(tipoLista, () => {
  pagina.value = 1;
});
const filtrosNegocios = computed(() => ({
  busca: buscaDebounced.value || undefined,
  responsavelId: props.responsavelId ?? undefined,
  pagina: pagina.value,
  porPagina: 20,
}));
const filtrosPedidos = computed(() => ({
  busca: buscaDebounced.value || undefined,
  responsavelId: props.responsavelId ?? undefined,
  pagina: pagina.value,
  porPagina: 20,
}));
const negociosQuery = useQuery({
  queryKey: computed(() => ['negocios-lista', filtrosNegocios.value]),
  queryFn: () => servicoOportunidades.listar(filtrosNegocios.value),
  enabled: computed(() => tipoLista.value === 'negocios'),
});
const pedidosQuery = useQuery({
  queryKey: computed(() => ['pedidos-lista', filtrosPedidos.value]),
  queryFn: () => servicoPedidos.listar(filtrosPedidos.value),
  enabled: computed(() => tipoLista.value === 'pedidos'),
});
const colunasNegocios: ColunaTabela[] = [
  { chave: 'codigo', rotulo: 'Código' },
  { chave: 'titulo', rotulo: 'Negócio' },
  { chave: 'cliente', rotulo: 'Cliente' },
  { chave: 'etapa', rotulo: 'Etapa' },
  { chave: 'valor', rotulo: 'Valor', alinhamento: 'direita' },
  { chave: 'responsavel', rotulo: 'Responsável' },
  { chave: 'atualizado', rotulo: 'Atualizado' },
];
const colunasPedidos: ColunaTabela[] = [
  { chave: 'numero', rotulo: 'Pedido' },
  { chave: 'negocio', rotulo: 'Negócio' },
  { chave: 'cliente', rotulo: 'Cliente' },
  { chave: 'fase', rotulo: 'Fase' },
  { chave: 'status', rotulo: 'Status' },
  { chave: 'valor', rotulo: 'Valor', alinhamento: 'direita' },
  { chave: 'criado', rotulo: 'Criado' },
];
const linhasNegocios = computed(() => negociosQuery.data.value?.dados ?? []);
const linhasPedidos = computed(() => pedidosQuery.data.value?.dados ?? []);
const isLoading = computed(() =>
  tipoLista.value === 'negocios' ? negociosQuery.isLoading.value : pedidosQuery.isLoading.value,
);
const isError = computed(() =>
  tipoLista.value === 'negocios' ? negociosQuery.isError.value : pedidosQuery.isError.value,
);
const error = computed(() =>
  tipoLista.value === 'negocios' ? negociosQuery.error.value : pedidosQuery.error.value,
);
function refetch() {
  if (tipoLista.value === 'negocios') void negociosQuery.refetch();
  else void pedidosQuery.refetch();
}
function abrirNegocio(op: Oportunidade) {
  void router.push({ name: 'oportunidade-detalhe', params: { id: op.id } });
}
function abrirPedido(p: Pedido) {
  if (!p.oportunidadeId) return;
  void router.push({
    name: 'oportunidade-detalhe',
    params: { id: p.oportunidadeId },
    query: { pedidoId: p.id },
  });
}
function rotuloFase(fase: string | null | undefined) {
  const mapa: Record<string, string> = {
    PEDIDO_CONFIRMADO: 'Confirmado',
    EM_SEPARACAO: 'Separação / compra',
    PRONTO_ENTREGA: 'Pronto p/ entrega',
    ENTREGUE: 'Entregue',
    PEDIDO_FINALIZADO: 'Finalizado',
  };
  return fase ? (mapa[fase] ?? fase) : '—';
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div
        class="inline-flex rounded-md border border-borda bg-branco p-0.5"
        role="tablist"
        aria-label="Tipo de lista"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="tipoLista === 'negocios'"
          :class="
            cn(
              'rounded px-3 py-1.5 text-xs font-medium',
              tipoLista === 'negocios'
                ? 'bg-carvao text-branco'
                : 'text-texto-secundario hover:bg-marfim',
            )
          "
          @click="escolherTipo('negocios')"
        >
          Negócios
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="tipoLista === 'pedidos'"
          :class="
            cn(
              'rounded px-3 py-1.5 text-xs font-medium',
              tipoLista === 'pedidos'
                ? 'bg-carvao text-branco'
                : 'text-texto-secundario hover:bg-marfim',
            )
          "
          @click="escolherTipo('pedidos')"
        >
          Pedidos
        </button>
      </div>

      <div class="relative min-w-[14rem] flex-1 sm:max-w-sm space-y-1">
        <div class="relative">
          <Search class="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-secundario" />
          <Input
            v-model="busca"
            class="pl-9"
            :placeholder="
              tipoLista === 'pedidos' ? 'Buscar PED, NEG, cliente…' : 'Buscar NEG, cliente, título…'
            "
          />
        </div>
        <p
          class="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-1 text-[11px] text-texto-secundario"
        >
          <AjudaTermo termo="neg">NEG</AjudaTermo>
          <template v-if="tipoLista === 'pedidos'">
            <AjudaTermo termo="ped">PED</AjudaTermo>
            <AjudaTermo termo="neg">NEG</AjudaTermo> </template
          ><template v-else>
            <AjudaTermo termo="orc">ORC</AjudaTermo>
          </template>
        </p>
      </div>
    </div>

    <EstadoErro v-if="isError" :erro="error" @tentar-novamente="refetch()" /><template
      v-else-if="tipoLista === 'negocios'"
    >
      <EstadoVazio
        v-if="!isLoading && !linhasNegocios.length"
        titulo="Nenhum negócio encontrado"
        descricao="Ajuste a busca ou crie um novo negócio."
      /><TabelaDados
        v-else
        :colunas="colunasNegocios"
        :linhas="linhasNegocios"
        :carregando="isLoading"
        clicavel
        @linha-clique="abrirNegocio"
      >
        <template #celula-codigo="{ linha }">
          <span class="font-medium text-texto">{{ (linha as Oportunidade).codigo }}</span>
        </template>
        <template #celula-titulo="{ linha }">
          {{
            (linha as Oportunidade).titulo &&
            (linha as Oportunidade).titulo !== (linha as Oportunidade).codigo
              ? (linha as Oportunidade).titulo
              : '—'
          }}
        </template>
        <template #celula-cliente="{ linha }">
          {{ (linha as Oportunidade).contato?.nome || '—' }}
        </template>
        <template #celula-etapa="{ linha }">
          <Badge variante="neutro">{{ (linha as Oportunidade).etapa?.nome || '—' }}</Badge>
        </template>
        <template #celula-valor="{ linha }">
          {{ formatarMoeda((linha as Oportunidade).valorEstimado ?? 0) }}
        </template>
        <template #celula-responsavel="{ linha }">
          {{ (linha as Oportunidade).responsavel?.nome || '—' }}
        </template>
        <template #celula-atualizado="{ linha }">
          {{
            (linha as Oportunidade).atualizadoEm
              ? formatarDataCurta((linha as Oportunidade).atualizadoEm!)
              : '—'
          }}
        </template>
        <template #rodape>
          <Paginacao
            v-if="negociosQuery.data.value?.paginacao"
            :paginacao="negociosQuery.data.value.paginacao"
            @mudar="(p) => (pagina = p)"
          />
        </template>
      </TabelaDados> </template
    ><template v-else>
      <EstadoVazio
        v-if="!isLoading && !linhasPedidos.length"
        titulo="Nenhum pedido encontrado"
        descricao="Pedidos aparecem aqui após converter um orçamento."
      >
        <template #acao>
          <Button variante="secundario" @click="escolherTipo('negocios')">Ver negócios</Button>
        </template> </EstadoVazio
      ><TabelaDados
        v-else
        :colunas="colunasPedidos"
        :linhas="linhasPedidos"
        :carregando="isLoading"
        clicavel
        @linha-clique="abrirPedido"
      >
        <template #celula-numero="{ linha }">
          <span class="font-medium text-texto">{{ (linha as Pedido).numero }}</span>
        </template>
        <template #celula-negocio="{ linha }">
          <div class="min-w-0">
            <p class="truncate font-medium text-texto">
              {{ (linha as Pedido).negocioCodigo || '—' }}
            </p>
            <p
              v-if="(linha as Pedido).negocioTitulo"
              class="truncate text-xs text-texto-secundario"
            >
              {{ (linha as Pedido).negocioTitulo }}
            </p>
          </div>
        </template>
        <template #celula-cliente="{ linha }">
          {{ (linha as Pedido).clienteNome || '—' }}
        </template>
        <template #celula-fase="{ linha }">
          {{ rotuloFase((linha as Pedido).faseKanban) }}
        </template>
        <template #celula-status="{ linha }">
          <Badge :variante="(linha as Pedido).status === 'CANCELADO' ? 'alerta' : 'sucesso'">
            {{ rotuloStatusPedido((linha as Pedido).status) }}
          </Badge>
        </template>
        <template #celula-valor="{ linha }">
          {{ formatarMoeda((linha as Pedido).total) }}
        </template>
        <template #celula-criado="{ linha }">
          {{ (linha as Pedido).criadoEm ? formatarDataCurta((linha as Pedido).criadoEm!) : '—' }}
        </template>
        <template #rodape>
          <Paginacao
            v-if="pedidosQuery.data.value?.paginacao"
            :paginacao="pedidosQuery.data.value.paginacao"
            @mudar="(p) => (pagina = p)"
          />
        </template>
      </TabelaDados>
    </template>
  </div>
</template>
