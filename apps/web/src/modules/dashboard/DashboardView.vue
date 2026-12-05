<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuery } from '@tanstack/vue-query';
import { useRouter, RouterLink } from 'vue-router';
import {
  TrendingUp,
  Trophy,
  Wallet,
  AlertTriangle,
  Clock,
  ChevronRight,
  ShoppingBag,
  FileText,
} from 'lucide-vue-next';
import { moduloDoCaminhoWeb } from '@arcco/contratos';
import CartaoMetrica from '@/components/compartilhados/CartaoMetrica.vue';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import SeletorPeriodo, { type Periodo } from '@/components/compartilhados/SeletorPeriodo.vue';
import Card from '@/components/ui/Card.vue';
import CardHeader from '@/components/ui/CardHeader.vue';
import CardTitle from '@/components/ui/CardTitle.vue';
import CardContent from '@/components/ui/CardContent.vue';
import Skeleton from '@/components/compartilhados/Skeleton.vue';
import GraficoFunil from './GraficoFunil.vue';
import { servicoDashboard } from '@/services';
import type { PontoFunil } from '@/types';
import { formatarMoeda, formatarPercentual, formatarNumero } from '@/composables/formatadores';
import { useAutenticacaoStore } from '@/stores/autenticacao';
import { cn } from '@/composables/cn';
import { rotuloTipoParceiro } from '@/composables/rotulos';
const auth = useAutenticacaoStore();
const router = useRouter();
const periodo = ref<Periodo>({ chave: 'mes', de: undefined, ate: undefined });
// inicializa de/ate para este mês no comercial
if (!periodo.value.de) {
  const agora = new Date();
  periodo.value = {
    chave: 'mes',
    de: new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString(),
    ate: agora.toISOString(),
  };
}
const filtros = computed(() => ({
  de: periodo.value.de,
  ate: periodo.value.ate,
  chave: periodo.value.chave,
  dias: undefined,
}));
const metricasQuery = useQuery({
  queryKey: computed(() => ['dashboard', 'metricas', filtros.value]),
  queryFn: () => servicoDashboard.metricas(filtros.value),
});
const m = computed(() => metricasQuery.data.value);
const carregando = computed(() => metricasQuery.isLoading.value);
const indicadores = computed(() => m.value?.indicadores);
const temFinanceiro = computed(() => Boolean(indicadores.value));
const parceiros = computed(() => m.value?.parceiros ?? []);
const alertasComercial = computed(() =>
  (m.value?.alertas ?? []).filter((a) => {
    const modulo = a.link ? moduloDoCaminhoWeb(a.link) : undefined;
    return !modulo || auth.temModulo(modulo);
  }),
);
const funil = computed<PontoFunil[]>(() =>
  (m.value?.funil ?? []).map((ponto) => ({
    etapa: ponto.nome,
    total: ponto.quantidade,
    valor: ponto.valor,
    tipo: ponto.tipo,
    tipoCard: ponto.tipoCard,
    chave: ponto.chave,
    link: ponto.link,
  })),
);
const corGravidade: Record<string, string> = {
  info: 'border-info/25 bg-info/8 text-info',
  alerta: 'border-alerta/25 bg-alerta/8 text-alerta',
  erro: 'border-erro/25 bg-erro/8 text-erro',
};
function ajudaVariacao() {
  const v = indicadores.value?.variacaoFaturamentoPercentual;
  if (v == null) return 'Sem base no período anterior';
  const sinal = v > 0 ? '+' : '';
  return `${sinal}${formatarPercentual(v)} vs período anterior`;
}
function aoClicarFunil(ponto: PontoFunil) {
  if (ponto.link) {
    void router.push(ponto.link);
    return;
  }
  if (ponto.chave) {
    void router.push({ path: '/app/pipeline', query: { coluna: ponto.chave } });
  }
}
</script>

<template>
  <div class="space-y-6">
    <header
      class="relative overflow-hidden border border-borda/80 bg-carvao px-6 py-7 text-marfim sm:px-8 sm:py-8"
    >
      <div
        class="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-dourado/15 blur-3xl"
        aria-hidden="true"
      />
      <div class="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div class="min-w-0">
          <p class="rotulo-editorial text-dourado-claro/70">
            {{ 'Visão geral' }}
          </p>
          <h1 class="fonte-marca mt-2 text-3xl leading-none md:text-4xl">
            Olá, {{ auth.usuario?.nome?.split(' ')[0] ?? '' }}
          </h1>
          <p class="mt-3 max-w-lg text-sm text-marfim/55">
            Indicadores do período, funil e o que precisa da sua atenção.
          </p>
        </div>
        <div class="flex flex-col items-start gap-3 sm:items-end">
          <SeletorPeriodo v-model="periodo" />
          <div v-if="!carregando && temFinanceiro" class="text-left sm:text-right">
            <p class="rotulo-editorial text-marfim/40">Orçamentos em aberto</p>
            <p class="fonte-marca mt-1 text-2xl text-dourado-claro md:text-3xl">
              {{ formatarMoeda(indicadores?.orcamentosAbertos?.valor) }}
            </p>
            <p class="text-xs text-marfim/45">
              {{ formatarNumero(indicadores?.orcamentosAbertos?.quantidade) }} ORC
            </p>
          </div>
          <Skeleton v-else-if="carregando" class="h-12 w-40 bg-white/10" />
        </div>
      </div>
    </header>

    <EstadoErro
      v-if="metricasQuery.isError.value"
      :erro="metricasQuery.error.value"
      @tentar-novamente="metricasQuery.refetch()"
    /><template v-else>
      <div
        v-if="temFinanceiro"
        class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        data-testid="dashboard-indicadores"
      >
        <CartaoMetrica
          rotulo="Valor em pedidos"
          :valor="formatarMoeda(indicadores?.faturamento)"
          :icone="Wallet"
          :ajuda="ajudaVariacao()"
          :carregando="carregando"
          destaque
        />
        <CartaoMetrica
          rotulo="Pedidos gerados"
          :valor="formatarNumero(indicadores?.vendasConcluidas)"
          :icone="Trophy"
          :ajuda="
            indicadores
              ? `${formatarPercentual((indicadores.taxaConversaoNegocio ?? 0) * 100)} conversão por negócio`
              : undefined
          "
          :carregando="carregando"
        />
        <CartaoMetrica
          rotulo="Orçamentos em aberto"
          :valor="formatarNumero(indicadores?.orcamentosAbertos?.quantidade)"
          :icone="FileText"
          :ajuda="indicadores ? formatarMoeda(indicadores.orcamentosAbertos?.valor) : undefined"
          :carregando="carregando"
        />
        <CartaoMetrica
          rotulo="Ticket médio"
          :valor="formatarMoeda(indicadores?.ticketMedio)"
          :icone="TrendingUp"
          :carregando="carregando"
        />
      </div>

      <div class="grid gap-6 lg:grid-cols-3">
        <Card v-if="temFinanceiro" class="lg:col-span-2">
          <CardHeader class="flex-row items-center justify-between">
            <CardTitle>Negócios por etapa</CardTitle>
            <RouterLink
              to="/app/pipeline"
              class="flex items-center gap-1 text-sm text-dourado-hover hover:underline"
            >
              Ver Kanban <ChevronRight class="size-4" />
            </RouterLink>
          </CardHeader>
          <CardContent>
            <Skeleton v-if="carregando" class="h-72 w-full" /><GraficoFunil
              v-else
              :dados="funil"
              @selecionar="aoClicarFunil"
            />
          </CardContent>
        </Card>

        <Card :class="temFinanceiro ? '' : 'lg:col-span-3'">
          <CardHeader>
            <CardTitle class="flex items-center gap-2">
              <AlertTriangle class="size-4 text-alerta" />
              Precisa da sua atenção
            </CardTitle>
          </CardHeader>
          <CardContent class="space-y-2.5">
            <template v-if="carregando">
              <Skeleton v-for="n in 3" :key="n" class="h-16 w-full" /> </template
            ><template v-else-if="alertasComercial.length">
              <RouterLink
                v-for="alerta in alertasComercial"
                :key="alerta.id"
                :to="alerta.link ?? '/app/agenda'"
                :class="
                  cn(
                    'block rounded-md border px-3 py-2.5 transition-[border-color,background-color] hover:border-dourado/70',
                    corGravidade[alerta.gravidade],
                  )
                "
                data-testid="dashboard-alerta"
              >
                <p class="flex items-center gap-1.5 text-sm font-medium">
                  <Clock class="size-3.5" />
                  {{ alerta.titulo }}
                </p>
              </RouterLink>
            </template>
            <p v-else class="py-6 text-center text-sm text-texto-secundario">
              Nada pendente. Bom trabalho!
            </p>
            <RouterLink
              v-if="auth.temModulo('agenda')"
              to="/app/agenda"
              class="mt-2 flex items-center gap-1 text-sm text-dourado-hover hover:underline"
            >
              Abrir agenda <ChevronRight class="size-4" />
            </RouterLink>
          </CardContent>
        </Card>
      </div>

      <Card
        v-if="auth.temModulo('parceiros') && temFinanceiro && parceiros.length"
        data-testid="dashboard-parceiros"
      >
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <ShoppingBag class="size-4" />
            Vendas por parceiro
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="text-xs text-texto-secundario">
                <tr>
                  <th class="pb-2 font-medium">Parceiro</th>
                  <th class="pb-2 font-medium">Tipo</th>
                  <th class="pb-2 text-right font-medium">Pedidos</th>
                  <th class="pb-2 text-right font-medium">Vendido</th>
                  <th
                    v-if="parceiros[0]?.comissaoGerada != null"
                    class="pb-2 text-right font-medium"
                  >
                    Comissão
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="p in parceiros"
                  :key="String(p.parceiroId)"
                  class="border-t border-borda"
                >
                  <td class="py-2 font-medium text-texto">{{ p.nome }}</td>
                  <td class="py-2 text-texto-secundario">
                    {{ rotuloTipoParceiro(p.tipoParceiro) }}
                  </td>
                  <td class="py-2 text-right">
                    {{ formatarNumero(p.quantidadePedidos as number) }}
                  </td>
                  <td class="py-2 text-right">{{ formatarMoeda(p.valorVendido as number) }}</td>
                  <td v-if="p.comissaoGerada != null" class="py-2 text-right">
                    {{ formatarMoeda(p.comissaoGerada as number) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </template>
  </div>
</template>
