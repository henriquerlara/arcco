<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Check } from 'lucide-vue-next';
import TabelaDados, { type ColunaTabela } from '@/components/compartilhados/TabelaDados.vue';
import Paginacao from '@/components/compartilhados/Paginacao.vue';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import ModalConfirmacao from '@/components/compartilhados/ModalConfirmacao.vue';
import Card from '@/components/ui/Card.vue';
import CardHeader from '@/components/ui/CardHeader.vue';
import CardTitle from '@/components/ui/CardTitle.vue';
import CardContent from '@/components/ui/CardContent.vue';
import Button from '@/components/ui/Button.vue';
import type { ComissaoParceiroLinha } from '@/types';
import { servicoContatos, servicoPedidos } from '@/services';
import { formatarData, formatarMoeda } from '@/composables/formatadores';
import { useNotificacao } from '@/composables/useNotificacao';

const props = defineProps<{ de?: string; ate?: string }>();

const queryClient = useQueryClient();
const { notificarErro, sucesso } = useNotificacao();
const pagina = ref(1);
const alvo = ref<ComissaoParceiroLinha | null>(null);
const confirmando = ref(false);

const filtros = computed(() => ({
  status: 'A_PAGAR',
  de: props.de,
  ate: props.ate,
  pagina: pagina.value,
  porPagina: 10,
}));

const { data, isLoading, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['comissoes', filtros.value]),
  queryFn: () => servicoContatos.listarComissoes(filtros.value),
});

const colunas: ColunaTabela[] = [
  { chave: 'data', rotulo: 'Data' },
  { chave: 'parceiro', rotulo: 'Parceiro' },
  { chave: 'cliente', rotulo: 'Cliente' },
  { chave: 'pedido', rotulo: 'Pedido' },
  { chave: 'venda', rotulo: 'Venda', alinhamento: 'direita' },
  { chave: 'rt', rotulo: 'RT', alinhamento: 'centro' },
  { chave: 'comissao', rotulo: 'Comissão', alinhamento: 'direita' },
  { chave: 'acao', rotulo: 'Pago', alinhamento: 'centro' },
];

const linhas = computed(() => data.value?.dados ?? []);

const modalAberto = computed({
  get: () => alvo.value != null,
  set: (aberto: boolean) => {
    if (!aberto) alvo.value = null;
  },
});

async function confirmarPago() {
  if (!alvo.value || confirmando.value) return;
  confirmando.value = true;
  try {
    await servicoPedidos.marcarComissaoPaga(alvo.value.pedidoId, {
      comissaoId: alvo.value.id,
    });
    sucesso('Comissão marcada como paga.');
    alvo.value = null;
    await refetch();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['comissoes'] }),
      queryClient.invalidateQueries({ queryKey: ['contatos'] }),
      queryClient.invalidateQueries({ queryKey: ['contato'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['pedidos'] }),
    ]);
  } catch (e) {
    notificarErro(e);
  } finally {
    confirmando.value = false;
  }
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle class="flex flex-wrap items-center justify-between gap-2">
        <span>Comissões a pagar</span>
        <span v-if="data?.totalComissaoAPagar != null" class="text-sm font-normal text-texto-secundario">
          Total: <strong class="text-texto">{{ formatarMoeda(data.totalComissaoAPagar) }}</strong>
        </span>
      </CardTitle>
    </CardHeader>
    <CardContent>
      <EstadoErro v-if="isError" :erro="error" @tentar-novamente="refetch()" />
      <p
        v-else-if="!isLoading && linhas.length === 0"
        class="text-sm text-texto-secundario"
      >
        Nenhuma comissão a pagar no período.
      </p>
      <TabelaDados v-else :colunas="colunas" :linhas="linhas" :carregando="isLoading">
        <template #celula-data="{ linha }">
          {{ formatarData((linha as ComissaoParceiroLinha).data) }}
        </template>
        <template #celula-parceiro="{ linha }">
          <RouterLink
            :to="`/app/parceiros/${(linha as ComissaoParceiroLinha).parceiroId}`"
            class="font-medium text-texto hover:text-dourado-hover"
          >
            {{ (linha as ComissaoParceiroLinha).parceiroNome || '—' }}
          </RouterLink>
        </template>
        <template #celula-cliente="{ linha }">
          {{ (linha as ComissaoParceiroLinha).clienteNome }}
        </template>
        <template #celula-pedido="{ linha }">
          <RouterLink
            :to="`/app/oportunidades/${(linha as ComissaoParceiroLinha).oportunidadeId}`"
            class="hover:text-dourado-hover"
          >
            {{ (linha as ComissaoParceiroLinha).pedidoNumero }}
            <span class="block text-xs text-texto-secundario">
              {{ (linha as ComissaoParceiroLinha).negocioCodigo }}
            </span>
          </RouterLink>
        </template>
        <template #celula-venda="{ linha }">
          {{ formatarMoeda((linha as ComissaoParceiroLinha).valorVenda) }}
        </template>
        <template #celula-rt="{ linha }">
          {{
            (linha as ComissaoParceiroLinha).rtPercentual != null
              ? `${(linha as ComissaoParceiroLinha).rtPercentual}%`
              : '—'
          }}
        </template>
        <template #celula-comissao="{ linha }">
          {{
            (linha as ComissaoParceiroLinha).valorComissao != null
              ? formatarMoeda((linha as ComissaoParceiroLinha).valorComissao)
              : '—'
          }}
        </template>
        <template #celula-acao="{ linha }">
          <Button
            variante="contorno"
            tamanho="icone-sm"
            title="Marcar como paga"
            aria-label="Marcar como paga"
            @click="alvo = linha as ComissaoParceiroLinha"
          >
            <Check class="size-4" />
          </Button>
        </template>
        <template #rodape>
          <Paginacao
            v-if="data?.paginacao"
            :paginacao="data.paginacao"
            @mudar="(p) => (pagina = p)"
          />
        </template>
      </TabelaDados>
    </CardContent>

    <ModalConfirmacao
      v-model="modalAberto"
      titulo="Marcar comissão como paga?"
      :descricao="
        alvo
          ? `Confirme que a comissão de ${formatarMoeda(alvo.valorComissao ?? 0)} (${alvo.parceiroNome || 'parceiro'} · ${alvo.pedidoNumero}) já foi paga fora do ARCCO. Só atualiza o registro.`
          : ''
      "
      texto-confirmar="Já paguei"
      :carregando="confirmando"
      @confirmar="confirmarPago"
    />
  </Card>
</template>
