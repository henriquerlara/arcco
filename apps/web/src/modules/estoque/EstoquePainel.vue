<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import {
  Search,
  SlidersHorizontal,
  ChevronRight,
  Plus,
} from 'lucide-vue-next';
import CabecalhoPagina from '@/components/layout/CabecalhoPagina.vue';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import EstadoVazio from '@/components/compartilhados/EstadoVazio.vue';
import Skeleton from '@/components/compartilhados/Skeleton.vue';
import Card from '@/components/ui/Card.vue';
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Dialog from '@/components/ui/Dialog.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import Textarea from '@/components/ui/Textarea.vue';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import AjudaTermo from '@/components/ui/AjudaTermo.vue';
import { servicoProdutos, servicoFornecedores } from '@/services';
import {
  formatarNumero,
  formatarMoeda,
  formatarDataHora,
  parsearMoeda,
} from '@/composables/formatadores';
import { rotuloMovimentacaoEstoque } from '@/composables/rotulos';
import { useNotificacao } from '@/composables/useNotificacao';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
import { useAutenticacaoStore } from '@/stores/autenticacao';
import {
  PerfilUsuario,
  PermissaoComercial,
  StatusEstoqueComercial,
  STATUS_ESTOQUE_COMERCIAL_ROTULOS,
  TipoMovimentacaoEstoque,
} from '@arcco/contratos';
import type { ProdutoEstoqueComercial, MovimentacaoEstoqueGlobal } from '@/types';
type Aba = 'produtos' | 'movimentacoes';
const queryClient = useQueryClient();
const auth = useAutenticacaoStore();
const rota = useRoute();
const router = useRouter();
const { notificarErro, sucesso } = useNotificacao();
const podeVerCustos = computed(() => auth.temPermissaoComercial(PermissaoComercial.VER_CUSTOS));
const podeEditarCatalogo = computed(() =>
  auth.temPerfil(PerfilUsuario.PROPRIETARIO, PerfilUsuario.GESTOR, PerfilUsuario.VENDEDOR),
);
const podeAjustar = computed(
  () =>
    podeEditarCatalogo.value && auth.temPermissaoComercial(PermissaoComercial.AJUSTAR_ESTOQUE),
);
const abaQuery = rota.query.aba;
const abaInicial: Aba =
  abaQuery === 'movimentacoes' ? 'movimentacoes' : 'produtos';
const aba = ref<Aba>(abaInicial);
watch(aba, (v) => {
  void router.replace({
    query: {
      ...rota.query,
      aba: v === 'produtos' ? undefined : v,
      ...(v !== 'produtos' ? { status: undefined } : {}),
    },
  });
});
const busca = ref('');
const buscaDebounced = ref('');
const statusFiltro = ref<string>(
  rota.query.aba === 'lista-compra'
    ? StatusEstoqueComercial.A_COMPRAR
    : typeof rota.query.status === 'string'
      ? rota.query.status
      : '',
);
const fornecedorFiltro = ref('');
watch(statusFiltro, (v) => {
  if (aba.value !== 'produtos') return;
  void router.replace({
    query: { ...rota.query, aba: undefined, status: v || undefined },
  });
});
let timer: ReturnType<typeof setTimeout> | undefined;
watch(busca, (v) => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    buscaDebounced.value = v.trim();
  }, 250);
});
const filtrosProdutos = computed(() => ({
  busca: buscaDebounced.value || undefined,
  status: (statusFiltro.value || undefined) as
    (typeof StatusEstoqueComercial)[keyof typeof StatusEstoqueComercial] | undefined,
  fornecedorId: fornecedorFiltro.value || undefined,
}));
const { data: resumo } = useQuery({
  queryKey: ['estoque', 'resumo'],
  queryFn: () => servicoProdutos.resumoEstoque(),
});
const {
  data: produtosData,
  isLoading: carregandoProdutos,
  isError: erroProdutos,
  error: erroProdutosObj,
  refetch: refetchProdutos,
} = useQuery({
  queryKey: computed(() => ['estoque', 'comercial', filtrosProdutos.value]),
  queryFn: () => servicoProdutos.listarEstoque(filtrosProdutos.value),
  enabled: computed(() => aba.value === 'produtos'),
});
const produtos = computed(() => (produtosData.value ?? []) as ProdutoEstoqueComercial[]);
/** Soma dos valores dos itens da lista atual (acompanha busca/filtros). */
const valorTotalEstoqueFiltrado = computed(() => {
  if (!podeVerCustos.value) return null;
  let soma = 0;
  let temValor = false;
  for (const p of produtos.value) {
    if (p.valorEstoque == null || !Number.isFinite(p.valorEstoque)) continue;
    soma += p.valorEstoque;
    temValor = true;
  }
  return temValor ? Math.round(soma * 100) / 100 : null;
});
const temFiltroEstoque = computed(
  () => Boolean(buscaDebounced.value || statusFiltro.value || fornecedorFiltro.value),
);
const { data: produtosFiltroMov } = useQuery({
  queryKey: ['estoque', 'comercial', 'filtro-mov'],
  queryFn: () => servicoProdutos.listarEstoque({}),
  enabled: computed(() => aba.value === 'movimentacoes'),
  staleTime: 60000,
});
const opcoesProdutoMov = computed(
  () => (produtosFiltroMov.value ?? []) as ProdutoEstoqueComercial[],
);
const { data: fornecedoresData } = useQuery({
  queryKey: ['fornecedores', 'filtro-estoque'],
  queryFn: () => servicoFornecedores.listar(),
  staleTime: 60000,
});
const filtroMovProduto = ref('');
const filtroMovTipo = ref('');
const filtroMovDe = ref('');
const filtroMovAte = ref('');
const filtroMovUsuario = ref('');
const filtrosMov = computed(() => ({
  produtoId: filtroMovProduto.value || undefined,
  tipo: (filtroMovTipo.value || undefined) as
    (typeof TipoMovimentacaoEstoque)[keyof typeof TipoMovimentacaoEstoque] | undefined,
  de: filtroMovDe.value || undefined,
  ate: filtroMovAte.value || undefined,
  usuarioId: filtroMovUsuario.value.trim() || undefined,
}));
const {
  data: movsData,
  isLoading: carregandoMovs,
  refetch: refetchMovs,
} = useQuery({
  queryKey: computed(() => ['estoque', 'movimentacoes-global', filtrosMov.value]),
  queryFn: () => servicoProdutos.listarMovimentacoesEstoque(filtrosMov.value),
  enabled: computed(() => aba.value === 'movimentacoes'),
});
const movimentacoes = computed(() => (movsData.value ?? []) as MovimentacaoEstoqueGlobal[]);
function varianteStatus(status: string) {
  if (status === 'A_COMPRAR') return 'erro' as const;
  if (status === 'BAIXO') return 'alerta' as const;
  return 'sucesso' as const;
}
async function atualizarAba() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['estoque'] }),
    queryClient.invalidateQueries({ queryKey: ['produtos'] }),
    refetchProdutos(),
    refetchMovs(),
  ]);
}

const formAberto = ref(false);
const salvando = ref(false);
const errosNovo = criarErrosFormulario();
const formNovo = reactive({
  sku: '',
  nome: '',
  descricao: '',
  unidade: 'un',
  custoUnitarioInicial: null as number | null,
  saldoInicial: 0,
  estoqueMinimo: 0,
});

function abrirNovo() {
  limparErros(errosNovo);
  Object.assign(formNovo, {
    sku: '',
    nome: '',
    descricao: '',
    unidade: 'un',
    custoUnitarioInicial: null,
    saldoInicial: 0,
    estoqueMinimo: 0,
  });
  formAberto.value = true;
}

function validarNovo(): boolean {
  limparErros(errosNovo);
  if (formNovo.nome.trim().length < 2) errosNovo.nome = 'Informe o nome';
  return !temErros(errosNovo);
}

async function salvarNovo() {
  if (!podeEditarCatalogo.value || !validarNovo()) return;
  salvando.value = true;
  try {
    const criado = await servicoProdutos.criar({
      sku: formNovo.sku || null,
      nome: formNovo.nome,
      descricao: formNovo.descricao || null,
      unidade: formNovo.unidade || 'un',
      saldoInicial: Number(formNovo.saldoInicial) || 0,
      custoUnitarioInicial:
        formNovo.custoUnitarioInicial != null ? Number(formNovo.custoUnitarioInicial) : null,
      estoqueMinimo: Number(formNovo.estoqueMinimo) || 0,
      ativo: true,
    });
    sucesso('Produto criado.');
    formAberto.value = false;
    await atualizarAba();
    void router.push({ name: 'produto-detalhe', params: { id: criado.id }, query: { de: 'estoque' } });
  } catch (e) {
    notificarErro(e);
  } finally {
    salvando.value = false;
  }
}
</script>

<template>
  <div class="space-y-5">
    <CabecalhoPagina
      titulo="Estoque"
      descricao="Catálogo, saldo e movimentações."
    >
      <template #acoes>
        <RouterLink
          v-if="
            auth.temModulo('fiscal') && auth.temPermissaoComercial(PermissaoComercial.IMPORTAR_XML)
          "
          to="/app/fiscal/notas-entrada"
          class="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-borda px-4 text-sm font-semibold text-carvao hover:border-dourado"
        >
          Importar XML
        </RouterLink>
        <Button v-if="podeEditarCatalogo" @click="abrirNovo">
          <Plus class="size-4" /> Novo produto
        </Button>
      </template>
    </CabecalhoPagina>

    <div class="grid gap-3 sm:grid-cols-3">
      <Card class="p-4">
        <p class="text-xs text-texto-secundario">Cadastrados</p>
        <p class="mt-1 text-2xl font-semibold">
          {{ formatarNumero(resumo?.produtosCadastrados ?? resumo?.totalComControle) }}
        </p>
      </Card>
      <Card class="p-4">
        <p class="text-xs text-texto-secundario">Abaixo do mínimo</p>
        <p class="mt-1 text-2xl font-semibold text-alerta">
          {{ formatarNumero(resumo?.abaixoMinimo ?? resumo?.criticos) }}
        </p>
      </Card>
      <Card
        interativo
        class="cursor-pointer p-4 text-left"
        role="button"
        tabindex="0"
        @click="
          aba = 'produtos';
          statusFiltro = StatusEstoqueComercial.A_COMPRAR;
        "
        @keydown.enter="
          aba = 'produtos';
          statusFiltro = StatusEstoqueComercial.A_COMPRAR;
        "
      >
        <p class="text-xs text-texto-secundario">A comprar</p>
        <p class="mt-1 text-2xl font-semibold text-erro">{{ formatarNumero(resumo?.aComprar) }}</p>
      </Card>
    </div>

    <div class="flex flex-wrap gap-1 border-b border-borda pb-px">
      <button
        v-for="item in [
          { id: 'produtos', rotulo: 'Catálogo e saldo' },
          { id: 'movimentacoes', rotulo: 'Movimentações' },
        ] as const"
        :key="item.id"
        type="button"
        class="rounded-t-md px-3 py-2 text-sm font-medium"
        :class="
          aba === item.id
            ? 'bg-marfim text-texto border border-b-0 border-borda'
            : 'text-texto-secundario hover:text-texto'
        "
        @click="aba = item.id"
      >
        {{ item.rotulo }}
      </button>
    </div>

    <!-- Produtos -->
    <div v-if="aba === 'produtos'" class="space-y-3">
      <div class="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div class="relative min-w-0 flex-1">
          <Search
            class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-secundario"
          />
          <Input
            v-model="busca"
            class="pl-9"
            placeholder="Buscar por nome, SKU, código, fornecedor ou EAN"
          />
        </div>
        <select
          v-model="statusFiltro"
          class="h-10 rounded-md border border-borda bg-fundo px-3 text-sm"
        >
          <option value="">Todos os status</option>
          <option
            v-for="(rotulo, chave) in STATUS_ESTOQUE_COMERCIAL_ROTULOS"
            :key="chave"
            :value="chave"
          >
            {{ rotulo }}
          </option>
        </select>
        <select
          v-model="fornecedorFiltro"
          class="h-10 rounded-md border border-borda bg-fundo px-3 text-sm"
        >
          <option value="">Todos os fornecedores</option>
          <option v-for="f in fornecedoresData ?? []" :key="f.id" :value="f.id">
            {{ f.nomeCurto || f.nome }}
          </option>
        </select>
      </div>

      <EstadoErro
        v-if="erroProdutos"
        :erro="erroProdutosObj"
        @tentar-novamente="refetchProdutos()"
      />
      <div v-else-if="carregandoProdutos" class="space-y-2">
        <Skeleton v-for="n in 5" :key="n" class="h-14" />
      </div>
      <EstadoVazio
        v-else-if="produtos.length === 0"
        titulo="Nenhum produto"
        descricao="Ajuste os filtros ou cadastre o primeiro item do catálogo."
      >
        <template v-if="podeEditarCatalogo" #acao>
          <Button @click="abrirNovo"><Plus class="size-4" /> Novo produto</Button>
        </template>
      </EstadoVazio>
      <div v-else class="overflow-x-auto rounded-md border border-borda">
        <table class="w-full min-w-[780px] text-left text-sm">
          <thead class="border-b border-borda bg-marfim/60 text-xs uppercase text-texto-secundario">
            <tr>
              <th class="px-3 py-2 font-medium">Descrição</th>
              <th class="px-3 py-2 font-medium">Cód. interno</th>
              <th class="px-3 py-2 font-medium">Cód. fornecedor</th>
              <th class="px-3 py-2 font-medium">Fornecedores</th>
              <th class="px-3 py-2 font-medium">Saldo</th>
              <th class="px-3 py-2 font-medium">Mín.</th>
              <th v-if="podeVerCustos" class="px-3 py-2 font-medium">Últ. compra</th>
              <th v-if="podeVerCustos" class="px-3 py-2 font-medium">Custo médio</th>
              <th v-if="podeVerCustos" class="px-3 py-2 font-medium">Valor em estoque</th>
              <th class="px-3 py-2 font-medium">Status</th>
              <th class="px-3 py-2 font-medium text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="p in produtos"
              :key="p.id"
              class="border-b border-borda/60 last:border-0 hover:bg-marfim/40"
            >
              <td class="px-3 py-2">
                <RouterLink :to="`/app/produtos/${p.id}?de=estoque`" class="font-medium hover:underline">
                  {{ p.descricaoComercial || p.nome }}
                </RouterLink>
                <p v-if="p.nomeFiscal || p.sku" class="text-xs text-texto-secundario">
                  <span v-if="p.sku">SKU {{ p.sku }}</span>
                  <span v-if="p.sku && p.nomeFiscal"> · </span>
                  <span v-if="p.nomeFiscal">{{ p.nomeFiscal }}</span>
                </p>
              </td>
              <td class="px-3 py-2 font-mono text-xs text-texto-secundario">
                {{ p.codigoInterno || '—' }}
              </td>
              <td class="px-3 py-2 font-mono text-xs text-texto-secundario">
                {{
                  p.codigoFornecedor
                    || p.fornecedores?.find((v) => v.principal)?.codigoFornecedor
                    || p.fornecedores?.[0]?.codigoFornecedor
                    || '—'
                }}
              </td>
              <td class="px-3 py-2 text-texto-secundario">
                <template v-if="p.fornecedor || (p.fornecedores && p.fornecedores.length)">
                  {{ p.fornecedor?.nomeCurto || p.fornecedor?.nome || p.fornecedores?.[0]?.fornecedor?.nomeCurto || p.fornecedores?.[0]?.fornecedor?.nome || '—' }}
                  <span
                    v-if="(p.fornecedores?.length ?? 0) > 1"
                    class="text-xs"
                  >
                    +{{ (p.fornecedores?.length ?? 1) - 1 }}
                  </span>
                </template>
                <template v-else>—</template>
              </td>
              <td class="px-3 py-2 font-medium">
                {{ formatarNumero(p.estoqueAtual) }}
                <span class="text-texto-secundario">{{ p.unidade }}</span>
              </td>
              <td class="px-3 py-2 text-texto-secundario">{{ formatarNumero(p.estoqueMinimo) }}</td>
              <td v-if="podeVerCustos" class="px-3 py-2">
                {{ p.ultimoPreco != null ? formatarMoeda(p.ultimoPreco) : '—' }}
              </td>
              <td v-if="podeVerCustos" class="px-3 py-2">
                {{ p.custoMedio != null ? formatarMoeda(p.custoMedio) : '—' }}
              </td>
              <td v-if="podeVerCustos" class="px-3 py-2">
                {{ p.valorEstoque != null ? formatarMoeda(p.valorEstoque) : '—' }}
              </td>
              <td class="px-3 py-2">
                <Badge :variante="varianteStatus(p.status)">
                  {{ STATUS_ESTOQUE_COMERCIAL_ROTULOS[p.status] || p.status }}
                </Badge>
              </td>
              <td class="px-3 py-2">
                <div class="flex justify-end gap-1">
                  <RouterLink
                    v-if="podeAjustar"
                    :to="`/app/produtos/${p.id}?de=estoque`"
                    class="inline-flex size-8 items-center justify-center rounded-sm hover:bg-marfim"
                    title="Ajustar estoque"
                  >
                    <SlidersHorizontal class="size-4" />
                  </RouterLink>
                  <RouterLink
                    :to="`/app/produtos/${p.id}?de=estoque`"
                    class="inline-flex size-8 items-center justify-center rounded-sm hover:bg-marfim"
                    title="Ficha / movimentações"
                  >
                    <ChevronRight class="size-4" />
                  </RouterLink>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <div
          v-if="podeVerCustos"
          class="flex flex-wrap items-baseline justify-between gap-2 border-t border-borda bg-marfim/40 px-3 py-3 text-sm"
        >
          <p class="text-texto-secundario">
            {{ temFiltroEstoque ? 'Soma dos itens filtrados' : 'Soma de todos os itens' }}
          </p>
          <p class="text-base font-semibold text-texto">
            Valor total do estoque:
            {{
              valorTotalEstoqueFiltrado != null
                ? formatarMoeda(valorTotalEstoqueFiltrado)
                : '—'
            }}
          </p>
        </div>
      </div>
    </div>
    <div v-else-if="aba === 'movimentacoes'" class="space-y-3">
      <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <select
          v-model="filtroMovProduto"
          class="h-10 rounded-md border border-borda bg-fundo px-3 text-sm"
        >
          <option value="">Todos os produtos</option>
          <option v-for="p in opcoesProdutoMov" :key="p.id" :value="p.id">
            {{ p.descricaoComercial || p.nome }}
          </option>
        </select>
        <select
          v-model="filtroMovTipo"
          class="h-10 rounded-md border border-borda bg-fundo px-3 text-sm"
        >
          <option value="">Todos os tipos</option>
          <option value="ENTRADA">Entrada</option>
          <option value="BAIXA">Baixa</option>
          <option value="AJUSTE">Ajuste</option>
        </select>
        <Input v-model="filtroMovDe" type="date" class="h-10" />
        <Input v-model="filtroMovAte" type="date" class="h-10" />
        <Input v-model="filtroMovUsuario" class="h-10 max-w-[14rem]" placeholder="Usuário (id)" />
        <Button variante="secundario" @click="atualizarAba">Atualizar</Button>
      </div>
      <div v-if="carregandoMovs" class="space-y-2">
        <Skeleton v-for="n in 4" :key="n" class="h-12" />
      </div>
      <EstadoVazio
        v-else-if="movimentacoes.length === 0"
        titulo="Sem movimentações"
        descricao="Nenhum lançamento no filtro."
      />
      <div v-else class="overflow-x-auto rounded-md border border-borda">
        <table class="w-full text-left text-sm">
          <thead class="border-b border-borda bg-marfim/60 text-xs uppercase text-texto-secundario">
            <tr>
              <th class="px-3 py-2">Data</th>
              <th class="px-3 py-2">Produto</th>
              <th class="px-3 py-2">Tipo</th>
              <th class="px-3 py-2">Qtd</th>
              <th class="px-3 py-2">Saldo após</th>
              <th class="px-3 py-2">Obs.</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="m in movimentacoes" :key="m.id" class="border-b border-borda/60">
              <td class="px-3 py-2 whitespace-nowrap">{{ formatarDataHora(m.criadoEm) }}</td>
              <td class="px-3 py-2">
                <RouterLink :to="`/app/produtos/${m.produtoId}?de=estoque`" class="hover:underline">
                  {{ m.produto?.descricaoComercial || m.produto?.nome || m.produtoId }}
                </RouterLink>
              </td>
              <td class="px-3 py-2">{{ rotuloMovimentacaoEstoque(m.tipo) }}</td>
              <td class="px-3 py-2">{{ formatarNumero(m.quantidade) }}</td>
              <td class="px-3 py-2">{{ formatarNumero(m.saldoApos) }}</td>
              <td class="px-3 py-2 text-texto-secundario">{{ m.observacao || m.motivo || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <Dialog v-model="formAberto" titulo="Novo produto">
      <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="salvarNovo">
        <div class="space-y-1.5 sm:col-span-2">
          <Label obrigatorio>Nome</Label>
          <Input v-model="formNovo.nome" :invalido="!!errosNovo.nome" />
          <MensagemErro :mensagem="errosNovo.nome" />
        </div>
        <div class="space-y-1.5">
          <Label class="inline-flex items-center gap-1">
            SKU <AjudaTermo termo="sku" />
          </Label>
          <Input v-model="formNovo.sku" />
        </div>
        <div class="space-y-1.5">
          <Label>Unidade</Label>
          <Input v-model="formNovo.unidade" />
        </div>
        <div class="space-y-1.5">
          <Label>Estoque mínimo (alerta)</Label>
          <Input v-model.number="formNovo.estoqueMinimo" type="number" min="0" step="1" />
        </div>
        <div class="space-y-1.5">
          <Label>Saldo inicial</Label>
          <Input v-model.number="formNovo.saldoInicial" type="number" min="0" step="1" />
        </div>
        <div v-if="podeVerCustos" class="space-y-1.5 sm:col-span-2">
          <Label>Custo unitário de compra</Label>
          <Input
            :model-value="formNovo.custoUnitarioInicial ?? ''"
            mascara="moeda"
            placeholder="0,00"
            @update:model-value="
              (v) => (formNovo.custoUnitarioInicial = parsearMoeda(String(v)))
            "
          />
          <p class="text-xs text-texto-secundario">
            Com saldo inicial, define o custo médio ponderado e o último preço de compra.
          </p>
        </div>
        <div class="space-y-1.5 sm:col-span-2">
          <Label>Descrição</Label>
          <Textarea v-model="formNovo.descricao" :rows="2" />
        </div>
        <div class="sm:col-span-2 flex justify-end gap-2 pt-2">
          <Button variante="secundario" type="button" @click="formAberto = false">Cancelar</Button>
          <Button :carregando="salvando" type="submit">Criar e abrir</Button>
        </div>
      </form>
    </Dialog>
  </div>
</template>
