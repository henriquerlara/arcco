<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, RouterLink } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { ArrowLeft, PackagePlus, SlidersHorizontal } from 'lucide-vue-next';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import Skeleton from '@/components/compartilhados/Skeleton.vue';
import Card from '@/components/ui/Card.vue';
import CardHeader from '@/components/ui/CardHeader.vue';
import CardTitle from '@/components/ui/CardTitle.vue';
import CardContent from '@/components/ui/CardContent.vue';
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Dialog from '@/components/ui/Dialog.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import Textarea from '@/components/ui/Textarea.vue';
import Switch from '@/components/ui/Switch.vue';
import Select from '@/components/ui/Select.vue';
import AjudaTermo from '@/components/ui/AjudaTermo.vue';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import type { MovimentacaoEstoque, TipoMovimentacaoEstoque } from '@/types';
import { servicoFornecedores, servicoProdutos } from '@/services';
import { useNotificacao } from '@/composables/useNotificacao';
import {
  formatarNumero,
  formatarDataHora,
  formatarMoeda,
  parsearMoeda,
} from '@/composables/formatadores';
import {
  criarErrosFormulario,
  limparErros,
  temErros,
} from '@/composables/useErrosFormulario';
import { useAutenticacaoStore } from '@/stores/autenticacao';
import {
  MotivoAjusteEstoque,
  MOTIVO_AJUSTE_ESTOQUE_ROTULOS,
  PerfilUsuario,
  PermissaoComercial,
} from '@arcco/contratos';

const rota = useRoute();
const id = computed(() => String(rota.params.id));
const voltarPara = computed(() =>
  rota.query.de === 'estoque' ? '/app/estoque' : '/app/produtos',
);
const queryClient = useQueryClient();
const auth = useAutenticacaoStore();
const { notificarErro, sucesso } = useNotificacao();
const errosCadastro = criarErrosFormulario();
const errosEntrada = criarErrosFormulario();
const errosAjuste = criarErrosFormulario();

const podeEditar = computed(() =>
  auth.temPerfil(PerfilUsuario.PROPRIETARIO, PerfilUsuario.GESTOR, PerfilUsuario.VENDEDOR),
);
const podeAjustar = computed(
  () => podeEditar.value && auth.temPermissaoComercial(PermissaoComercial.AJUSTAR_ESTOQUE),
);
const podeInformarCusto = computed(() => auth.temPermissaoComercial(PermissaoComercial.VER_CUSTOS));

const opcoesMotivo = Object.values(MotivoAjusteEstoque).map((valor) => ({
  valor,
  rotulo: MOTIVO_AJUSTE_ESTOQUE_ROTULOS[valor],
}));

const {
  data: produto,
  isLoading,
  isError,
  error,
  refetch,
} = useQuery({
  queryKey: computed(() => ['produtos', 'detalhe', id.value]),
  queryFn: () => servicoProdutos.obter(id.value),
});

const { data: movs, refetch: refetchMovs } = useQuery({
  queryKey: computed(() => ['produtos', 'movimentacoes', id.value]),
  queryFn: () => servicoProdutos.movimentacoes(id.value),
  enabled: computed(() => Boolean(produto.value?.controlaEstoque)),
});

const { data: fornecedoresData } = useQuery({
  queryKey: ['fornecedores', 'produto-detalhe'],
  queryFn: () => servicoFornecedores.listar(),
  enabled: podeEditar,
});

const movimentacoes = computed(() => movs.value ?? []);
const opcoesFornecedor = computed(() => [
  { valor: '', rotulo: 'Sem fornecedor' },
  ...(fornecedoresData.value ?? []).map((f) => ({
    valor: f.id,
    rotulo: f.nomeCurto || f.nome,
  })),
]);

const form = reactive({
  sku: '',
  nome: '',
  descricao: '',
  unidade: 'un',
  ncm: '',
  precoVenda: 0,
  estoqueMinimo: 0,
  controlaEstoque: true,
  ativo: true,
});
const fornecedorIdEdit = ref('');
const codigoFornecedorEdit = ref('');
const salvandoCadastro = ref(false);
const salvandoFornecedor = ref(false);

watch(
  produto,
  (p) => {
    if (!p) return;
    form.sku = p.sku ?? '';
    form.nome = p.nome;
    form.descricao = p.descricao ?? '';
    form.unidade = p.unidade;
    form.ncm = p.ncm ?? '';
    form.precoVenda = p.precoVenda;
    form.estoqueMinimo = p.estoqueMinimo;
    form.controlaEstoque = p.controlaEstoque;
    form.ativo = p.ativo;
    fornecedorIdEdit.value = p.fornecedorId ?? p.fornecedor?.id ?? '';
    codigoFornecedorEdit.value = p.codigoFornecedor ?? '';
  },
  { immediate: true },
);

async function invalidarTudo() {
  await Promise.all([
    refetch(),
    refetchMovs(),
    queryClient.invalidateQueries({ queryKey: ['produtos'] }),
    queryClient.invalidateQueries({ queryKey: ['estoque'] }),
  ]);
}

function validarCadastro(): boolean {
  limparErros(errosCadastro);
  if (form.nome.trim().length < 2) errosCadastro.nome = 'Informe o nome';
  return !temErros(errosCadastro);
}

async function salvarCadastro() {
  if (!podeEditar.value || salvandoCadastro.value) return;
  if (!validarCadastro()) return;
  salvandoCadastro.value = true;
  try {
    await servicoProdutos.atualizar(id.value, {
      sku: form.sku || null,
      nome: form.nome,
      descricao: form.descricao || null,
      unidade: form.unidade || 'un',
      ncm: form.ncm.replace(/\D/g, '') || null,
      precoVenda: Number(form.precoVenda) || 0,
      estoqueMinimo: Number(form.estoqueMinimo) || 0,
      controlaEstoque: form.controlaEstoque,
      ativo: form.ativo,
    });
    sucesso('Produto atualizado.');
    await invalidarTudo();
  } catch (e) {
    notificarErro(e);
  } finally {
    salvandoCadastro.value = false;
  }
}

async function salvarFornecedor() {
  if (!podeEditar.value || salvandoFornecedor.value) return;
  salvandoFornecedor.value = true;
  try {
    await servicoProdutos.atualizar(id.value, {
      fornecedorId: fornecedorIdEdit.value || null,
      codigoFornecedor: codigoFornecedorEdit.value.trim() || null,
    });
    sucesso('Fornecedor do produto atualizado.');
    await invalidarTudo();
  } catch (e) {
    notificarErro(e);
  } finally {
    salvandoFornecedor.value = false;
  }
}

const ROTULO_TIPO: Record<TipoMovimentacaoEstoque, string> = {
  ENTRADA: 'Entrada',
  BAIXA: 'Baixa',
  AJUSTE: 'Ajuste',
};
function varianteTipo(tipo: TipoMovimentacaoEstoque) {
  if (tipo === 'ENTRADA') return 'sucesso' as const;
  if (tipo === 'BAIXA') return 'erro' as const;
  return 'alerta' as const;
}
function sinalQtd(m: MovimentacaoEstoque) {
  if (m.tipo === 'BAIXA') return `−${formatarNumero(Math.abs(m.quantidade))}`;
  if (m.tipo === 'AJUSTE') {
    return m.quantidade >= 0 ? `+${formatarNumero(m.quantidade)}` : formatarNumero(m.quantidade);
  }
  return `+${formatarNumero(m.quantidade)}`;
}

const modalEntrada = ref(false);
const modalAjuste = ref(false);
const qtdEntrada = ref(1);
const obsEntrada = ref('');
const modoAjuste = ref<'final' | 'diferenca'>('final');
const saldoContado = ref(0);
const diferencaAjuste = ref(0);
const motivoAjuste = ref<string>(MotivoAjusteEstoque.INVENTARIO);
const obsAjuste = ref('');
const custoAjuste = ref<number | null>(null);
const custoReferenciaAjuste = ref<number | null>(null);
const salvandoMov = ref(false);
const saldoAnteriorAjuste = computed(() => produto.value?.estoqueAtual ?? 0);
const saldoResultanteAjuste = computed(() => {
  if (modoAjuste.value === 'diferenca')
    return saldoAnteriorAjuste.value + Number(diferencaAjuste.value || 0);
  return Number(saldoContado.value);
});
const diferencaCalculada = computed(() => saldoResultanteAjuste.value - saldoAnteriorAjuste.value);

function abrirEntrada() {
  limparErros(errosEntrada);
  qtdEntrada.value = 1;
  obsEntrada.value = '';
  modalEntrada.value = true;
}
function abrirAjuste() {
  limparErros(errosAjuste);
  modoAjuste.value = 'final';
  saldoContado.value = produto.value?.estoqueAtual ?? 0;
  diferencaAjuste.value = 0;
  motivoAjuste.value = MotivoAjusteEstoque.INVENTARIO;
  obsAjuste.value = '';
  custoAjuste.value = null;
  custoReferenciaAjuste.value = null;
  modalAjuste.value = true;
}

function validarEntrada(): boolean {
  limparErros(errosEntrada);
  if (!(Number(qtdEntrada.value) > 0)) errosEntrada.quantidade = 'Informe a quantidade';
  return !temErros(errosEntrada);
}

function validarAjuste(): boolean {
  limparErros(errosAjuste);
  if (!motivoAjuste.value) errosAjuste.motivo = 'Informe o motivo';
  if (modoAjuste.value === 'final' && Number.isNaN(Number(saldoContado.value))) {
    errosAjuste.saldoContado = 'Informe o saldo final';
  }
  if (modoAjuste.value === 'diferenca' && Number.isNaN(Number(diferencaAjuste.value))) {
    errosAjuste.diferenca = 'Informe a diferença';
  }
  return !temErros(errosAjuste);
}

async function confirmarEntrada() {
  if (!validarEntrada()) return;
  salvandoMov.value = true;
  try {
    await servicoProdutos.entrada(
      id.value,
      Number(qtdEntrada.value),
      obsEntrada.value || undefined,
    );
    sucesso('Entrada registrada.');
    modalEntrada.value = false;
    await invalidarTudo();
  } catch (e) {
    notificarErro(e);
  } finally {
    salvandoMov.value = false;
  }
}

async function confirmarAjuste() {
  if (!validarAjuste()) return;
  salvandoMov.value = true;
  try {
    const corpo: {
      saldoContado?: number;
      diferenca?: number;
      saldoAnteriorEsperado?: number;
      motivo: string;
      observacao?: string;
      precoUnitarioCusto?: number;
      custoReferenciaSaldo?: number;
    } = {
      motivo: motivoAjuste.value,
      observacao: obsAjuste.value.trim() || undefined,
      saldoAnteriorEsperado: saldoAnteriorAjuste.value,
    };
    if (modoAjuste.value === 'diferenca') corpo.diferenca = Number(diferencaAjuste.value);
    else corpo.saldoContado = Number(saldoContado.value);
    if (podeInformarCusto.value && custoAjuste.value != null && diferencaCalculada.value > 0) {
      corpo.precoUnitarioCusto = Number(custoAjuste.value);
      if (custoReferenciaAjuste.value != null) {
        corpo.custoReferenciaSaldo = Number(custoReferenciaAjuste.value);
      }
    }
    await servicoProdutos.ajuste(id.value, corpo);
    sucesso('Ajuste registrado.');
    modalAjuste.value = false;
    await invalidarTudo();
  } catch (e) {
    notificarErro(e);
  } finally {
    salvandoMov.value = false;
  }
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex items-center gap-3">
      <RouterLink
        :to="voltarPara"
        class="inline-flex size-8 items-center justify-center rounded-sm text-texto hover:bg-marfim"
      >
        <ArrowLeft class="size-4" />
      </RouterLink>
      <div class="min-w-0">
        <p class="text-xs text-texto-secundario">Produto</p>
        <h1 class="truncate text-xl font-semibold text-texto">
          {{ produto?.nome ?? '…' }}
        </h1>
      </div>
    </div>

    <EstadoErro v-if="isError" :erro="error" @tentar-novamente="refetch()" />
    <Skeleton v-else-if="isLoading" class="h-40 w-full" />
    <template v-else-if="produto">
      <Card class="p-5">
        <div class="mb-4 flex flex-wrap items-center gap-2">
          <h2 class="text-sm font-semibold text-texto">Dados do produto</h2>
          <Badge v-if="!produto.ativo" variante="neutro">Inativo</Badge>
          <Badge v-if="!produto.controlaEstoque" variante="contorno">Sem estoque</Badge>
        </div>
        <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="salvarCadastro">
          <div class="space-y-1.5 sm:col-span-2">
            <Label obrigatorio>Nome</Label>
            <Input v-model="form.nome" :disabled="!podeEditar" :invalido="!!errosCadastro.nome" />
            <MensagemErro :mensagem="errosCadastro.nome" />
          </div>
          <div class="space-y-1.5">
            <Label class="inline-flex items-center gap-1">
              SKU <AjudaTermo termo="sku" />
            </Label>
            <Input v-model="form.sku" :disabled="!podeEditar" />
          </div>
          <div class="space-y-1.5">
            <Label>Unidade</Label>
            <Input v-model="form.unidade" :disabled="!podeEditar" />
          </div>
          <div class="space-y-1.5">
            <Label class="inline-flex items-center gap-1">
              NCM <AjudaTermo termo="ncm" />
            </Label>
            <Input v-model="form.ncm" mascara="ncm" placeholder="0000.00.00" :disabled="!podeEditar" />
          </div>
          <div class="space-y-1.5">
            <Label>Preço de venda</Label>
            <Input
              :model-value="form.precoVenda"
              mascara="moeda"
              placeholder="0,00"
              :disabled="!podeEditar"
              @update:model-value="(v) => (form.precoVenda = parsearMoeda(String(v)) ?? 0)"
            />
          </div>
          <div class="space-y-1.5">
            <Label>Estoque mínimo (alerta)</Label>
            <Input
              v-model.number="form.estoqueMinimo"
              type="number"
              min="0"
              step="0.01"
              :disabled="!podeEditar"
            />
          </div>
          <div class="space-y-1.5 sm:col-span-2">
            <Label>Descrição</Label>
            <Textarea v-model="form.descricao" :rows="2" :disabled="!podeEditar" />
          </div>
          <div class="flex items-center gap-2">
            <Switch v-model="form.controlaEstoque" :disabled="!podeEditar" />
            <span class="text-sm">Controla estoque</span>
          </div>
          <div class="flex items-center gap-2">
            <Switch v-model="form.ativo" :disabled="!podeEditar" />
            <span class="text-sm">Ativo</span>
          </div>
          <div v-if="podeEditar" class="sm:col-span-2 flex justify-end pt-1">
            <Button type="submit" :carregando="salvandoCadastro">Salvar dados</Button>
          </div>
        </form>
      </Card>

      <template v-if="produto.controlaEstoque">
        <div class="grid gap-4 lg:grid-cols-3">
          <Card class="p-5 lg:col-span-1">
            <p class="text-xs uppercase tracking-wide text-texto-secundario">Saldo atual</p>
            <p class="mt-2 text-3xl font-semibold text-texto">
              {{ formatarNumero(produto.estoqueAtual) }}
              <span class="text-base font-normal text-texto-secundario">{{ produto.unidade }}</span>
            </p>
            <div class="mt-3 flex flex-wrap gap-2">
              <Badge v-if="produto.zerado" variante="erro">Zerado</Badge>
              <Badge v-else-if="produto.critico" variante="alerta">Abaixo do mínimo</Badge>
              <Badge v-else variante="sucesso">Ok</Badge>
            </div>
            <dl class="mt-4 space-y-2 text-sm">
              <div class="flex justify-between gap-2">
                <dt class="text-texto-secundario">Mínimo</dt>
                <dd>{{ formatarNumero(produto.estoqueMinimo) }}</dd>
              </div>
              <div class="flex justify-between gap-2">
                <dt class="text-texto-secundario">SKU</dt>
                <dd>{{ produto.sku || '—' }}</dd>
              </div>
              <div class="flex justify-between gap-2">
                <dt class="text-texto-secundario">Preço</dt>
                <dd>{{ formatarMoeda(produto.precoVenda) }}</dd>
              </div>
              <div class="flex justify-between gap-2">
                <dt class="text-texto-secundario">Fornecedor</dt>
                <dd>{{ produto.fornecedor?.nome || '—' }}</dd>
              </div>
            </dl>
            <div v-if="podeEditar" class="mt-4 flex flex-wrap gap-2">
              <Button tamanho="sm" @click="abrirEntrada">
                <PackagePlus class="size-4" /> Entrada
              </Button>
              <Button v-if="podeAjustar" tamanho="sm" variante="contorno" @click="abrirAjuste">
                <SlidersHorizontal class="size-4" /> Ajustar estoque
              </Button>
            </div>
          </Card>

          <Card class="lg:col-span-2">
            <CardHeader>
              <CardTitle>Histórico de movimentações</CardTitle>
            </CardHeader>
            <CardContent>
              <p v-if="movimentacoes.length === 0" class="text-sm text-texto-secundario">
                Nenhuma movimentação ainda.
              </p>
              <ul v-else class="divide-y divide-borda">
                <li
                  v-for="m in movimentacoes"
                  :key="m.id"
                  class="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <Badge :variante="varianteTipo(m.tipo)">{{ ROTULO_TIPO[m.tipo] }}</Badge>
                      <span class="text-xs text-texto-secundario">{{
                        formatarDataHora(m.criadoEm)
                      }}</span>
                    </div>
                    <p v-if="m.motivo" class="mt-1 text-xs text-texto-secundario">
                      {{
                        MOTIVO_AJUSTE_ESTOQUE_ROTULOS[
                          m.motivo as keyof typeof MOTIVO_AJUSTE_ESTOQUE_ROTULOS
                        ] ?? m.motivo
                      }}
                    </p>
                    <p v-if="m.observacao" class="mt-1 text-sm text-texto">{{ m.observacao }}</p>
                    <RouterLink
                      v-if="m.oportunidadeId"
                      :to="`/app/oportunidades/${m.oportunidadeId}`"
                      class="mt-1 inline-block text-xs text-carvao underline-offset-2 hover:underline"
                    >
                      Ver negócio
                    </RouterLink>
                  </div>
                  <div class="text-right text-sm">
                    <p
                      class="font-semibold"
                      :class="
                        m.tipo === 'BAIXA' || (m.tipo === 'AJUSTE' && m.quantidade < 0)
                          ? 'text-erro'
                          : 'text-sucesso'
                      "
                    >
                      {{ sinalQtd(m) }} {{ produto.unidade }}
                    </p>
                    <p class="text-xs text-texto-secundario">
                      Saldo {{ formatarNumero(m.saldoApos) }}
                    </p>
                  </div>
                </li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </template>
      <p v-else class="rounded-md border border-borda/80 bg-marfim/40 px-4 py-3 text-sm text-texto-secundario">
        Este item não controla estoque. Ative “Controla estoque” nos dados acima para operar saldo e
        movimentações.
      </p>

      <Card v-if="podeEditar" class="p-5">
        <CardHeader class="px-0 pt-0">
          <CardTitle>Fornecedor</CardTitle>
        </CardHeader>
        <CardContent class="space-y-3 px-0 pb-0">
          <p class="text-sm text-texto-secundario">
            Sem fornecedor, o ST% no orçamento fica 0 e o item cai em “Sem fornecedor” na lista de
            compra.
          </p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1.5">
              <Label>Fornecedor</Label>
              <Select v-model="fornecedorIdEdit" :opcoes="opcoesFornecedor" />
            </div>
            <div class="space-y-1.5">
              <Label>Código no fornecedor</Label>
              <Input v-model="codigoFornecedorEdit" placeholder="SKU / código do emitente" />
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Button tamanho="sm" :carregando="salvandoFornecedor" @click="salvarFornecedor">
              Salvar vínculo
            </Button>
            <RouterLink
              to="/app/fornecedores"
              class="text-xs text-texto-secundario underline-offset-2 hover:underline"
            >
              Ir para Fornecedores
            </RouterLink>
          </div>
        </CardContent>
      </Card>
    </template>

    <Dialog v-model="modalEntrada" titulo="Entrada de estoque">
      <div class="space-y-3">
        <div class="space-y-1.5">
          <Label obrigatorio>Quantidade</Label>
          <Input
            v-model.number="qtdEntrada"
            type="number"
            min="0.01"
            step="0.01"
            :invalido="!!errosEntrada.quantidade"
          />
          <MensagemErro :mensagem="errosEntrada.quantidade" />
        </div>
        <div class="space-y-1.5">
          <Label>Observação</Label>
          <Textarea v-model="obsEntrada" :rows="2" />
        </div>
        <div class="flex justify-end gap-2">
          <Button variante="secundario" @click="modalEntrada = false">Cancelar</Button>
          <Button :carregando="salvandoMov" @click="confirmarEntrada">Registrar</Button>
        </div>
      </div>
    </Dialog>

    <Dialog v-model="modalAjuste" titulo="Ajustar estoque">
      <div class="space-y-3">
        <dl class="grid grid-cols-3 gap-2 rounded-sm border border-borda p-3 text-sm">
          <div>
            <dt class="text-texto-secundario">Anterior</dt>
            <dd class="font-medium">{{ formatarNumero(saldoAnteriorAjuste) }}</dd>
          </div>
          <div>
            <dt class="text-texto-secundario">Diferença</dt>
            <dd class="font-medium">{{ formatarNumero(diferencaCalculada) }}</dd>
          </div>
          <div>
            <dt class="text-texto-secundario">Resultante</dt>
            <dd class="font-medium">{{ formatarNumero(saldoResultanteAjuste) }}</dd>
          </div>
        </dl>
        <div class="flex gap-2 text-sm">
          <Button
            tamanho="sm"
            :variante="modoAjuste === 'final' ? 'primario' : 'contorno'"
            @click="modoAjuste = 'final'"
          >
            Saldo final
          </Button>
          <Button
            tamanho="sm"
            :variante="modoAjuste === 'diferenca' ? 'primario' : 'contorno'"
            @click="modoAjuste = 'diferenca'"
          >
            Diferença
          </Button>
        </div>
        <div v-if="modoAjuste === 'final'" class="space-y-1.5">
          <Label obrigatorio>Saldo final</Label>
          <Input
            v-model.number="saldoContado"
            type="number"
            step="0.01"
            :invalido="!!errosAjuste.saldoContado"
          />
          <MensagemErro :mensagem="errosAjuste.saldoContado" />
        </div>
        <div v-else class="space-y-1.5">
          <Label obrigatorio>Diferença</Label>
          <Input
            v-model.number="diferencaAjuste"
            type="number"
            step="0.01"
            :invalido="!!errosAjuste.diferenca"
          />
          <MensagemErro :mensagem="errosAjuste.diferenca" />
        </div>
        <div class="space-y-1.5">
          <Label obrigatorio>Motivo</Label>
          <Select v-model="motivoAjuste" :opcoes="opcoesMotivo" :invalido="!!errosAjuste.motivo" />
          <MensagemErro :mensagem="errosAjuste.motivo" />
        </div>
        <div class="space-y-1.5">
          <Label>Observação</Label>
          <Textarea v-model="obsAjuste" :rows="2" />
        </div>
        <template v-if="podeInformarCusto && diferencaCalculada > 0">
          <div class="space-y-1.5">
            <Label>Custo unitário</Label>
            <Input v-model.number="custoAjuste" type="number" min="0" step="0.0001" />
          </div>
          <div class="space-y-1.5">
            <Label>Custo de referência do saldo</Label>
            <Input v-model.number="custoReferenciaAjuste" type="number" min="0" step="0.0001" />
          </div>
        </template>
        <div class="flex justify-end gap-2">
          <Button variante="secundario" @click="modalAjuste = false">Cancelar</Button>
          <Button :carregando="salvandoMov" @click="confirmarAjuste">Registrar</Button>
        </div>
      </div>
    </Dialog>
  </div>
</template>
