<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import {
  Copy,
  FileText,
  Plus,
  Send,
  AlertTriangle,
  List,
  ShoppingCart,
  Trash2,
  ChevronDown,
} from 'lucide-vue-next';
import {
  PermissaoComercial,
  calcularMargemEfetiva,
  calcularPrecoUnitarioLinha,
} from '@arcco/contratos';
import type { BaseCustoItemOrcamento } from '@/types';
import Card from '@/components/ui/Card.vue';
import CardHeader from '@/components/ui/CardHeader.vue';
import CardTitle from '@/components/ui/CardTitle.vue';
import CardContent from '@/components/ui/CardContent.vue';
import Button from '@/components/ui/Button.vue';
import Badge from '@/components/ui/Badge.vue';
import Dialog from '@/components/ui/Dialog.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import AjudaTermo from '@/components/ui/AjudaTermo.vue';
import Select from '@/components/ui/Select.vue';
import Textarea from '@/components/ui/Textarea.vue';
import ModalConfirmacao from '@/components/compartilhados/ModalConfirmacao.vue';
import AssistenteConversaoPedido from './AssistenteConversaoPedido.vue';
import { rotuloStatusOrcamento } from '@/composables/rotulos';
import type { Orcamento, Produto } from '@/types';
import {
  servicoArquivos,
  servicoEmpresa,
  servicoFornecedores,
  servicoOrcamentos,
  servicoProdutos,
} from '@/services';
import { useNotificacao } from '@/composables/useNotificacao';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { formatarMoeda, parsearMoeda } from '@/composables/formatadores';
import { useAutenticacaoStore } from '@/stores/autenticacao';
const props = defineProps<{
  oportunidadeId: string;
  codigoPedido: string;
  podeEnviar: boolean;
  /** RTs do negócio — só leitura no orçamento; base % vem da empresa. */
  parceirosRt?: Array<{ nome: string; rt: number | null }>;
}>();
const emit = defineEmits<{
  (e: 'atualizado'): void;
}>();
const auth = useAutenticacaoStore();
const podeVerCustos = computed(() => auth.temPermissaoComercial(PermissaoComercial.VER_CUSTOS));
const podeVerComissoes = computed(() =>
  auth.temPermissaoComercial(PermissaoComercial.VER_COMISSOES),
);
const podeConverterPedido = computed(() =>
  auth.temPermissaoComercial(PermissaoComercial.CONVERTER_PEDIDO),
);
const rtsVisiveis = computed(() =>
  (props.parceirosRt ?? []).filter((p) => p.rt != null && Number(p.rt) > 0),
);
const { data: parametrosComerciais } = useQuery({
  queryKey: ['parametros-comerciais'],
  queryFn: () => servicoEmpresa.parametrosComerciais(),
  enabled: computed(
    () => auth.temModulo('parceiros') && podeVerComissoes.value && rtsVisiveis.value.length > 0,
  ),
  staleTime: 60_000,
});
const percentualBaseRtVenda = computed(
  () => parametrosComerciais.value?.percentualBaseRtVenda ?? 100,
);
const STATUS_CONVERSIVEIS = new Set(['RASCUNHO', 'ENVIADO', 'ACEITO']);
const conversaoAberta = ref(false);
const orcamentoConversaoId = ref<string | null>(null);
function abrirConversao(o: Orcamento) {
  orcamentoConversaoId.value = o.id;
  conversaoAberta.value = true;
}
function aposConversao() {
  void refetch();
  void queryClient.invalidateQueries({ queryKey: ['pedidos', props.oportunidadeId] });
  void queryClient.invalidateQueries({ queryKey: ['pipeline-comercial'] });
  void queryClient.invalidateQueries({ queryKey: ['oportunidade', props.oportunidadeId] });
  emit('atualizado');
}
function podeConverterOrcamento(o: Orcamento) {
  return podeConverterPedido.value && STATUS_CONVERSIVEIS.has(o.status) && podeUsarItens(o);
}
function podeUsarItens(o: Orcamento) {
  return auth.temModulo('estoque') || !(o.itens ?? []).some((i) => i.produtoId);
}
const queryClient = useQueryClient();
const { notificarErro, sucesso } = useNotificacao();
const { data: orcamentos, refetch } = useQuery({
  queryKey: computed(() => ['orcamentos', props.oportunidadeId]),
  queryFn: () => servicoOrcamentos.listar(props.oportunidadeId),
});
const { data: produtos } = useQuery({
  queryKey: ['produtos', 'ativos'],
  queryFn: () => servicoProdutos.listar(true),
  enabled: computed(() => auth.temModulo('estoque')),
});
const { data: fornecedores } = useQuery({
  queryKey: ['fornecedores', 'orcamento'],
  queryFn: () => servicoFornecedores.listar(),
  enabled: computed(() => auth.temModulo('estoque')),
});
const lista = computed(() => orcamentos.value ?? []);
const editorAberto = ref(false);
const enviando = ref(false);
const salvando = ref(false);
const duplicando = ref(false);
const marcandoEnviado = ref(false);
const confirmarExclusao = ref(false);
const excluindo = ref(false);
const orcamentoParaExcluir = ref<Orcamento | null>(null);
const editandoId = ref<string | null>(null);
const textoEnvio = ref('');
const errosEnvio = criarErrosFormulario();
const modalEnvio = ref(false);
const orcamentoParaEnvio = ref<Orcamento | null>(null);
const modalDetalhes = ref(false);
const orcamentoDetalhes = ref<Orcamento | null>(null);
const modalCadastroRapido = ref(false);
type ModoLinha = 'CATALOGO' | 'NOVO' | 'AVULSO';
type LinhaEditor = {
  modo: ModoLinha;
  produtoId: string;
  nome: string;
  unidade: string;
  quantidade: number;
  precoUnitario: number;
  baseCusto: BaseCustoItemOrcamento;
  custoBase: number | null;
  ipiPercentual: number;
  stPercentual: number;
  margem: number | null;
  precoManual: boolean;
  codigoInterno: string | null;
  fornecedorId: string;
  /** Detalhe custo/IPI/ST/multiplicador — recolhido por padrão pra preço direto. */
  precificacaoAberta: boolean;
};
function linhaVazia(
  modo: ModoLinha = auth.temModulo('estoque') ? 'CATALOGO' : 'AVULSO',
): LinhaEditor {
  return {
    modo,
    produtoId: '',
    nome: '',
    unidade: 'un',
    quantidade: 1,
    precoUnitario: 0,
    baseCusto: modo === 'NOVO' || modo === 'AVULSO' ? 'INFORMADO' : 'ULTIMO_PRECO',
    custoBase: null,
    ipiPercentual: 0,
    stPercentual: 0,
    margem: modo === 'NOVO' ? 1.6 : null,
    precoManual: modo === 'AVULSO',
    codigoInterno: null,
    fornecedorId: '',
    precificacaoAberta: modo === 'NOVO',
  };
}
const opcoesFornecedor = computed(() =>
  (fornecedores.value ?? []).map((f) => ({
    valor: f.id,
    rotulo: f.nomeCurto ? `${f.nomeCurto} — ${f.nome}` : f.nome,
  })),
);
const linhas = ref<LinhaEditor[]>([linhaVazia()]);
const descontoValor = ref(0);
const descontoTipo = ref<'VALOR' | 'PERCENTUAL'>('VALOR');
const descontoPercentual = ref(0);
const observacoes = ref('');
const opcoesProduto = computed(() =>
  (produtos.value ?? []).map((p) => {
    const rotulo = [
      p.descricaoComercial || p.nome,
      p.codigoInterno,
      p.codigoFornecedor,
      p.nomeFiscal && p.nomeFiscal !== p.nome ? p.nomeFiscal : null,
      `est. ${p.estoqueAtual} ${p.unidade}`,
    ]
      .filter(Boolean)
      .join(' · ');
    return { valor: p.id, rotulo };
  }),
);
const avisos = computed(() => {
  const mapa = new Map((produtos.value ?? []).map((p) => [p.id, p]));
  return linhas.value
    .filter((l) => l.produtoId)
    .map((l) => {
      const p = mapa.get(l.produtoId);
      if (!p) return null;
      if (l.quantidade <= p.estoqueAtual) return null;
      return {
        nome: p.nome,
        solicitado: l.quantidade,
        disponivel: p.estoqueAtual,
      };
    })
    .filter(Boolean) as Array<{
    nome: string;
    solicitado: number;
    disponivel: number;
  }>;
});
const totalPreview = computed(() => {
  const sub = linhas.value.reduce((acc, l) => acc + l.quantidade * l.precoUnitario, 0);
  if (descontoTipo.value === 'PERCENTUAL') {
    return Math.max(0, sub - (sub * (descontoPercentual.value || 0)) / 100);
  }
  return Math.max(0, sub - (descontoValor.value || 0));
});
function produtoPorId(id: string): Produto | undefined {
  return (produtos.value ?? []).find((p) => p.id === id);
}
function recalcularLinha(linha: LinhaEditor) {
  if (linha.precoManual && podeVerCustos.value) return;
  const calc = calcularPrecoUnitarioLinha({
    custoBase: linha.custoBase,
    ipiPercentual: linha.ipiPercentual,
    stPercentual: linha.stPercentual,
    margem: linha.margem,
  });
  if (calc != null) {
    linha.precoUnitario = calc;
    linha.precoManual = false;
  }
}
function temCustoNumerico(valor: number | null | undefined): boolean {
  return valor != null && Number.isFinite(valor) && valor > 0;
}
/** Preço de custo do cadastro do produto (campo da ficha). */
function precoCustoCadastro(p: { precoVenda?: number | null } | null | undefined): number | null {
  if (!p || !temCustoNumerico(p.precoVenda) || !(p.precoVenda! > 0)) return null;
  return Number(p.precoVenda);
}
/** Só oferece bases que o produto realmente tem. */
function opcoesBaseCusto(produtoId: string) {
  const p = produtoPorId(produtoId);
  const opcoes: Array<{
    valor: string;
    rotulo: string;
  }> = [];
  if (temCustoNumerico(p?.ultimoPreco)) {
    opcoes.push({
      valor: 'ULTIMO_PRECO',
      rotulo: `Últ. compra (${formatarMoeda(p!.ultimoPreco!)})`,
    });
  }
  if (temCustoNumerico(p?.custoMedio)) {
    opcoes.push({
      valor: 'CUSTO_MEDIO',
      rotulo: `Custo médio (${formatarMoeda(p!.custoMedio!)})`,
    });
  }
  const custoFicha = precoCustoCadastro(p);
  opcoes.push({
    valor: 'INFORMADO',
    rotulo: custoFicha != null ? `Preço de custo (${formatarMoeda(custoFicha)})` : 'Informar na mão',
  });
  return opcoes;
}
function garantirBaseDisponivel(linha: LinhaEditor) {
  const opcoes = opcoesBaseCusto(linha.produtoId);
  if (!opcoes.some((o) => o.valor === linha.baseCusto)) {
    linha.baseCusto = 'INFORMADO';
  }
}
/** O que falta para IPI/ST/margem gerarem preço. */
function pendenciasPrecificacao(linha: LinhaEditor): string[] {
  const faltas: string[] = [];
  if (!temCustoNumerico(linha.custoBase)) faltas.push('custo base');
  if (linha.margem == null || !Number.isFinite(linha.margem) || linha.margem <= 0) {
    faltas.push('multiplicador de preço');
  }
  return faltas;
}
function precoPelaFormula(linha: LinhaEditor): number | null {
  return calcularPrecoUnitarioLinha({
    custoBase: linha.custoBase,
    ipiPercentual: linha.ipiPercentual,
    stPercentual: linha.stPercentual,
    margem: linha.margem,
  });
}
function margemEfetivaLinha(linha: LinhaEditor): number | null {
  if (!linha.precoManual) return linha.margem;
  return calcularMargemEfetiva({
    precoUnitario: linha.precoUnitario,
    custoBase: linha.custoBase,
    ipiPercentual: linha.ipiPercentual,
    stPercentual: linha.stPercentual,
  });
}
function stDoCadastro(produtoId?: string, fornecedorId?: string): number {
  if (fornecedorId) {
    const f = (fornecedores.value ?? []).find((x) => x.id === fornecedorId);
    if (f?.aliquotaSt != null) return Number(f.aliquotaSt);
  }
  if (produtoId) {
    const p = produtoPorId(produtoId);
    if (p?.fornecedor?.aliquotaSt != null) return Number(p.fornecedor.aliquotaSt);
    const principal = p?.fornecedores?.find((v) => v.principal)?.fornecedor;
    if (principal && 'aliquotaSt' in principal && principal.aliquotaSt != null) {
      return Number(principal.aliquotaSt);
    }
  }
  return 0;
}
function aoEscolherProduto(idx: number, produtoId: string) {
  const p = produtoPorId(produtoId);
  if (!p) return;
  const qtd = linhas.value[idx]?.quantidade || 1;
  const ultimo = temCustoNumerico(p.ultimoPreco) ? Number(p.ultimoPreco) : null;
  const medio = temCustoNumerico(p.custoMedio) ? Number(p.custoMedio) : null;
  const custoFicha = precoCustoCadastro(p);
  const base: BaseCustoItemOrcamento =
    ultimo != null ? 'ULTIMO_PRECO' : medio != null ? 'CUSTO_MEDIO' : 'INFORMADO';
  const custoBase =
    base === 'ULTIMO_PRECO' ? ultimo : base === 'CUSTO_MEDIO' ? medio : custoFicha;
  const linha: LinhaEditor = {
    modo: 'CATALOGO',
    produtoId: p.id,
    nome: p.descricaoComercial || p.nome,
    unidade: p.unidade,
    quantidade: qtd,
    precoUnitario: p.precoSugerido ?? 0,
    baseCusto: base,
    custoBase,
    ipiPercentual: p.ipi ?? 0,
    stPercentual: stDoCadastro(p.id, p.fornecedorId ?? undefined),
    margem: p.margem ?? null,
    precoManual: false,
    codigoInterno: p.codigoInterno ?? null,
    fornecedorId: p.fornecedorId ?? '',
    precificacaoAberta: linhas.value[idx]?.precificacaoAberta ?? false,
  };
  garantirBaseDisponivel(linha);
  recalcularLinha(linha);
  if (linha.precoUnitario === 0 && p.precoSugerido) linha.precoUnitario = p.precoSugerido;
  linhas.value[idx] = linha;
}
function aoEscolherFornecedor(idx: number, fornecedorId: string) {
  const linha = linhas.value[idx];
  if (!linha) return;
  linha.fornecedorId = fornecedorId;
  // Só preenche ST inicial do cadastro; não grava de volta no fornecedor.
  if (linha.modo === 'NOVO') {
    linha.stPercentual = stDoCadastro(undefined, fornecedorId);
    recalcularLinha(linha);
  }
}
function aoMudarBase(idx: number, base: BaseCustoItemOrcamento) {
  const linha = linhas.value[idx];
  if (!linha) return;
  const permitidas = new Set(opcoesBaseCusto(linha.produtoId).map((o) => o.valor));
  if (!permitidas.has(base)) {
    linha.baseCusto = 'INFORMADO';
    return;
  }
  linha.baseCusto = base;
  const p = produtoPorId(linha.produtoId);
  if (base === 'ULTIMO_PRECO') linha.custoBase = p?.ultimoPreco ?? null;
  else if (base === 'CUSTO_MEDIO') linha.custoBase = p?.custoMedio ?? null;
  else linha.custoBase = precoCustoCadastro(p);
  linha.precoManual = false;
  recalcularLinha(linha);
}
function aoEditarPreco(idx: number, valor: number) {
  const linha = linhas.value[idx];
  if (!linha || !podeVerCustos.value) return;
  linha.precoUnitario = valor;
  linha.precoManual = true;
}
function adicionarLinha() {
  linhas.value.push(linhaVazia('CATALOGO'));
}
function adicionarItemNovo() {
  linhas.value.push(linhaVazia('NOVO'));
}
function adicionarItemAvulso() {
  linhas.value.push(linhaVazia('AVULSO'));
}
function abrirNovo() {
  editandoId.value = null;
  linhas.value = [linhaVazia()];
  descontoValor.value = 0;
  descontoTipo.value = 'VALOR';
  descontoPercentual.value = 0;
  observacoes.value = '';
  editorAberto.value = true;
}
function abrirEdicao(o: Orcamento) {
  if (o.status !== 'RASCUNHO') return;
  editandoId.value = o.id;
  linhas.value = o.itens.map((i) => {
    const precoManual = Boolean(i.precoManual) || !i.produtoId;
    return {
      modo: (i.produtoId ? 'CATALOGO' : 'AVULSO') as ModoLinha,
      produtoId: i.produtoId ?? '',
      nome: i.nome,
      unidade: i.unidade,
      quantidade: i.quantidade,
      precoUnitario: i.precoUnitario,
      baseCusto: i.baseCusto ?? (i.produtoId ? 'ULTIMO_PRECO' : 'INFORMADO'),
      custoBase: i.custoBase ?? null,
      ipiPercentual: i.ipiPercentual ?? 0,
      stPercentual: i.stPercentual ?? 0,
      margem: i.margem ?? null,
      precoManual,
      codigoInterno: i.codigoInterno ?? null,
      fornecedorId: '',
      precificacaoAberta: Boolean(i.produtoId) && !precoManual,
    };
  });
  if (linhas.value.length === 0) linhas.value = [linhaVazia()];
  descontoValor.value = o.descontoValor;
  descontoTipo.value = o.descontoTipo ?? 'VALOR';
  descontoPercentual.value = o.descontoPercentual ?? 0;
  observacoes.value = o.observacoes ?? '';
  editorAberto.value = true;
}
function formatarDataHora(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('pt-BR');
}
function montarPayloadItens(salvarNovosNoCadastro: boolean) {
  return linhas.value
    .filter((l) => l.nome || l.produtoId)
    .map((l) => {
      const base = {
        produtoId: l.modo === 'CATALOGO' ? l.produtoId || null : null,
        nome: l.nome || produtoPorId(l.produtoId)?.nome || 'Item',
        unidade: l.unidade || 'un',
        quantidade: Number(l.quantidade) || 1,
        precoUnitario: Number(l.precoUnitario) || 0,
        desconto: 0,
      };
      const novoNoCadastro = l.modo === 'NOVO' && salvarNovosNoCadastro;
      return {
        ...base,
        codigoInterno: l.codigoInterno,
        baseCusto: l.baseCusto,
        custoBase: l.custoBase,
        ipiPercentual: l.ipiPercentual,
        stPercentual: l.stPercentual,
        margem: l.margem,
        precoManual: l.modo === 'AVULSO' ? true : l.precoManual,
        ...(novoNoCadastro ? { salvarNoCadastro: true, fornecedorId: l.fornecedorId || null } : {}),
      };
    });
}
async function persistirOrcamento(salvarNovosNoCadastro: boolean) {
  const itens = montarPayloadItens(salvarNovosNoCadastro);
  salvando.value = true;
  try {
    const payloadDesconto = {
      descontoValor: Number(descontoValor.value) || 0,
      descontoTipo: descontoTipo.value,
      descontoPercentual:
        descontoTipo.value === 'PERCENTUAL' ? Number(descontoPercentual.value) || 0 : null,
      observacoes: observacoes.value || null,
    };
    if (editandoId.value) {
      await servicoOrcamentos.atualizar(editandoId.value, { itens, ...payloadDesconto });
    } else {
      await servicoOrcamentos.criar({
        oportunidadeId: props.oportunidadeId,
        itens,
        ...payloadDesconto,
      });
    }
    sucesso('Orçamento salvo.');
    editorAberto.value = false;
    modalCadastroRapido.value = false;
    await queryClient.invalidateQueries({ queryKey: ['produtos'] });
    await refetch();
    emit('atualizado');
  } catch (e) {
    notificarErro(e);
  } finally {
    salvando.value = false;
  }
}
async function salvar() {
  const temNovo = linhas.value.some((l) => l.modo === 'NOVO' && l.nome.trim());
  if (temNovo) {
    modalCadastroRapido.value = true;
    return;
  }
  await persistirOrcamento(false);
}
async function confirmarCadastroRapido(salvarNoCadastro: boolean) {
  modalCadastroRapido.value = false;
  await persistirOrcamento(salvarNoCadastro);
}
async function garantirPdf(o: Orcamento): Promise<Orcamento> {
  // COMERCIAL enviado: backend também recusa regenerar; evita round-trip desnecessário.
  if (o.status !== 'RASCUNHO' && o.arquivoId) return o;
  const atualizado = await servicoOrcamentos.gerarPdf(o.id);
  await refetch();
  return atualizado;
}
async function gerarPdf(o: Orcamento) {
  try {
    const atualizado = await garantirPdf(o);
    if (atualizado.arquivoId) {
      await servicoArquivos.abrir(atualizado.arquivoId);
      sucesso('PDF aberto.');
    } else {
      sucesso('PDF pronto.');
    }
  } catch (e) {
    notificarErro(e);
  }
}
async function duplicar(o: Orcamento) {
  duplicando.value = true;
  try {
    const novo = await servicoOrcamentos.duplicar(o.id);
    sucesso(`Orçamento ${novo.numero} criado a partir de ${o.numero}.`);
    await refetch();
    emit('atualizado');
  } catch (e) {
    notificarErro(e);
  } finally {
    duplicando.value = false;
  }
}
async function marcarEnviado(o: Orcamento) {
  if (o.status !== 'RASCUNHO') return;
  marcandoEnviado.value = true;
  try {
    await servicoOrcamentos.marcarEnviado(o.id);
    sucesso('Orçamento marcado como enviado.');
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['oportunidade', props.oportunidadeId] });
    emit('atualizado');
  } catch (e) {
    notificarErro(e);
  } finally {
    marcandoEnviado.value = false;
  }
}
function podeExcluirOrcamento(o: Orcamento) {
  return (
    o.status === 'RASCUNHO' &&
    auth.temPermissaoComercial(PermissaoComercial.EXCLUIR_ORCAMENTO_RASCUNHO)
  );
}
function pedirExclusao(o: Orcamento) {
  orcamentoParaExcluir.value = o;
  confirmarExclusao.value = true;
}
async function excluirOrcamento() {
  const o = orcamentoParaExcluir.value;
  if (!o) return;
  excluindo.value = true;
  try {
    await servicoOrcamentos.excluir(o.id);
    sucesso(`Orçamento ${o.numero} excluído.`);
    confirmarExclusao.value = false;
    orcamentoParaExcluir.value = null;
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['oportunidade', props.oportunidadeId] });
    emit('atualizado');
  } catch (e) {
    notificarErro(e);
  } finally {
    excluindo.value = false;
  }
}
function abrirDetalhes(o: Orcamento) {
  orcamentoDetalhes.value = o;
  modalDetalhes.value = true;
}
watch(modalEnvio, (aberto) => {
  if (aberto) limparErros(errosEnvio);
});
function validarEnvio(): boolean {
  limparErros(errosEnvio);
  if (!textoEnvio.value.trim()) errosEnvio.texto = 'Informe a mensagem do WhatsApp';
  return !temErros(errosEnvio);
}
async function confirmarEnvio() {
  if (!orcamentoParaEnvio.value) return;
  if (!validarEnvio()) return;
  enviando.value = true;
  try {
    await servicoOrcamentos.enviar(orcamentoParaEnvio.value.id, textoEnvio.value.trim());
    sucesso('Orçamento enviado. Este passa a ser o vigente.');
    modalEnvio.value = false;
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['oportunidade', props.oportunidadeId] });
    emit('atualizado');
  } catch (e) {
    notificarErro(e);
  } finally {
    enviando.value = false;
  }
}
watch(
  () => props.oportunidadeId,
  () => refetch(),
);
</script>

<template>
  <Card>
    <CardHeader class="flex flex-row items-center justify-between gap-3">
      <CardTitle>Orçamento</CardTitle>
      <Button tamanho="sm" @click="abrirNovo">
        <Plus class="size-4" />
        {{ 'Novo orçamento' }}
      </Button>
    </CardHeader>
    <CardContent class="space-y-4">
      <p v-if="lista.length === 0" class="text-sm text-texto-secundario">
        Crie um orçamento em branco ou com itens. Após marcar como enviado, ele fica somente leitura
        — use Duplicar para uma nova versão.
      </p>

      <div
        v-if="auth.temModulo('parceiros') && podeVerComissoes && rtsVisiveis.length"
        class="rounded-md border border-borda bg-superficie/60 px-3 py-2 text-sm"
      >
        <p class="font-medium text-texto">
          RT
          <AjudaTermo termo="rt" />
          · base
          <AjudaTermo termo="base_rt_venda" />
          {{ percentualBaseRtVenda }}% da venda
        </p>
        <ul class="mt-1 space-y-0.5 text-xs text-texto-secundario">
          <li v-for="p in rtsVisiveis" :key="p.nome">
            {{ p.nome }}: RT {{ p.rt }}% sobre {{ percentualBaseRtVenda }}% do total do orçamento
          </li>
        </ul>
        <p class="mt-1 text-xs text-texto-secundario">
          Essa base é da empresa e não se altera neste orçamento.
        </p>
      </div>

      <div v-for="o in lista" :key="o.id" class="rounded-md border border-borda p-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <p class="font-medium text-texto">{{ o.numero }}</p>
              <Badge :variante="o.status === 'ENVIADO' || o.vigente ? 'sucesso' : 'neutro'">
                {{ rotuloStatusOrcamento(o.status) }}
                <template v-if="o.vigente"> · vigente</template>
              </Badge>
            </div>
            <p class="mt-1 text-sm text-texto-secundario">
              {{ codigoPedido }} ·
              {{ o.criadoEm ? new Date(o.criadoEm).toLocaleDateString('pt-BR') : '—' }}
              · {{ formatarMoeda(o.total) }}
              <template v-if="o.enviadoEm">
                · Enviado {{ formatarDataHora(o.enviadoEm) }}
              </template>
            </p>
            <p v-if="o.orcamentoOrigem?.numero" class="mt-0.5 text-xs text-texto-secundario">
              Baseado em {{ o.orcamentoOrigem.numero }}
            </p>
          </div>
          <div class="flex flex-col items-stretch gap-2 sm:items-end">
            <div class="flex flex-wrap justify-end gap-1">
              <Button v-if="podeConverterOrcamento(o)" tamanho="sm" @click="abrirConversao(o)">
                <ShoppingCart class="size-4" /> Converter em pedido
              </Button>
              <Button
                v-if="o.status === 'RASCUNHO'"
                tamanho="sm"
                :carregando="marcandoEnviado"
                @click="marcarEnviado(o)"
              >
                <Send class="size-4" /> Marcar como enviado
              </Button>
              <Button
                v-if="o.status === 'RASCUNHO' && podeUsarItens(o)"
                tamanho="sm"
                @click="abrirEdicao(o)"
              >
                Editar
              </Button>
            </div>
            <div class="flex flex-wrap justify-end gap-1">
              <Button variante="contorno" tamanho="sm" @click="abrirDetalhes(o)">
                <List class="size-4" /> Detalhes
              </Button>
              <Button
                variante="contorno"
                tamanho="sm"
                :carregando="duplicando"
                @click="duplicar(o)"
              >
                <Copy class="size-4" /> Duplicar
              </Button>
              <Button variante="contorno" tamanho="sm" @click="gerarPdf(o)">
                <FileText class="size-4" /> PDF
              </Button>
              <Button
                v-if="podeExcluirOrcamento(o)"
                variante="contorno"
                tamanho="sm"
                @click="pedirExclusao(o)"
              >
                <Trash2 class="size-4" /> Excluir
              </Button>
            </div>
          </div>
        </div>

        <p v-if="!podeUsarItens(o)" class="mt-2 text-xs text-texto-secundario">
          Este orçamento usa produtos de um módulo indisponível para a empresa. O histórico continua
          disponível para consulta.
        </p>

        <ul v-if="o.avisosEstoque?.length" class="mt-2 space-y-1">
          <li
            v-for="a in o.avisosEstoque"
            :key="a.produtoId"
            class="flex items-start gap-1.5 text-xs text-alerta"
          >
            <AlertTriangle class="mt-0.5 size-3.5 shrink-0" />
            {{ a.nome }}: pediu {{ a.solicitado }}, estoque {{ a.disponivel }}
          </li>
        </ul>
      </div>
    </CardContent>
  </Card>

  <Dialog
    v-model="editorAberto"
    :titulo="editandoId ? 'Editar orçamento' : 'Novo orçamento'"
    tamanho="2xl"
  >
    <div class="space-y-4">
      <div
        v-if="avisos.length"
        class="rounded-md border border-alerta/30 bg-alerta/10 p-3 text-sm text-alerta"
      >
        <p class="font-medium">Atenção de estoque (pode orçar mesmo assim):</p>
        <ul class="mt-1 list-disc pl-4">
          <li v-for="(a, i) in avisos" :key="i">
            {{ a.nome }} — pediu {{ a.solicitado }}, disponível {{ a.disponivel }}
          </li>
        </ul>
      </div>

      <div
        v-for="(linha, idx) in linhas"
        :key="idx"
        class="space-y-3 rounded-md border border-borda/60 p-3"
      >
        <div v-if="linha.modo !== 'CATALOGO'" class="flex items-center gap-2">
          <Badge variante="contorno">
            {{ linha.modo === 'NOVO' ? 'Item novo' : 'Item avulso' }}
          </Badge>
        </div>

        <div class="grid gap-3 sm:grid-cols-12">
          <div v-if="linha.modo === 'CATALOGO'" class="sm:col-span-5 space-y-1">
            <Label>{{ 'Produto / busca' }}</Label>
            <Select
              :model-value="linha.produtoId"
              :opcoes="opcoesProduto"
              placeholder="Descrição, código interno ou fornecedor…"
              @update:model-value="(v) => aoEscolherProduto(idx, v)"
            />
          </div>
          <div
            class="space-y-1"
            :class="linha.modo === 'CATALOGO' ? 'sm:col-span-5' : 'sm:col-span-10'"
          >
            <Label>{{ 'Descrição comercial' }}</Label>
            <Input v-model="linha.nome" :disabled="false" />
          </div>
          <div class="sm:col-span-2 space-y-1">
            <Label>Qtd</Label>
            <Input v-model.number="linha.quantidade" type="number" min="1" step="1" />
          </div>
        </div>

        <div class="grid gap-3 sm:grid-cols-12">
          <div class="sm:col-span-4 space-y-1">
            <Label>Preço unit.</Label>
            <Input
              :model-value="linha.precoUnitario"
              mascara="moeda"
              placeholder="0,00"
              :disabled="!podeVerCustos"
              @update:model-value="(v) => aoEditarPreco(idx, parsearMoeda(String(v)) ?? 0)"
            />
            <p v-if="!podeVerCustos && linha.modo === 'AVULSO'" class="text-xs text-alerta">
              Seu acesso não permite definir o preço de itens avulsos. Solicite ajuda ao responsável
              comercial.
            </p>
            <p
              v-if="podeVerCustos && linha.precoManual && linha.modo !== 'AVULSO'"
              class="text-xs text-texto-secundario"
            >
              Preço manual · multiplicador efetivo
              {{ margemEfetivaLinha(linha)?.toFixed(4) ?? '—' }}
            </p>
          </div>
          <div class="sm:col-span-2 flex items-end text-sm font-medium text-texto">
            {{ formatarMoeda(linha.quantidade * linha.precoUnitario) }}
          </div>
        </div>

        <div
          v-if="podeVerCustos && (linha.modo === 'CATALOGO' || linha.modo === 'NOVO')"
          class="overflow-hidden rounded-md border border-borda/70"
        >
          <button
            type="button"
            class="flex w-full items-center justify-between gap-2 bg-marfim/40 px-3 py-2.5 text-left transition-colors hover:bg-marfim"
            :aria-expanded="linha.precificacaoAberta"
            @click="linha.precificacaoAberta = !linha.precificacaoAberta"
          >
            <span class="min-w-0">
              <span class="block text-xs font-semibold uppercase tracking-wide text-texto">
                Precificação
              </span>
              <span class="mt-0.5 block text-[11px] text-texto-secundario">
                {{
                  linha.precificacaoAberta
                    ? 'Custo, IPI, ST e multiplicador'
                    : 'Opcional — abra para calcular pelo custo; ou informe só o preço unitário acima'
                }}
              </span>
            </span>
            <ChevronDown
              class="size-4 shrink-0 text-texto-secundario transition-transform"
              :class="linha.precificacaoAberta ? 'rotate-180' : ''"
            />
          </button>

          <div v-if="linha.precificacaoAberta" class="space-y-3 border-t border-borda/70 bg-branco p-3">
            <p class="text-xs text-texto-secundario">
              Preço = custo × (1+
              <AjudaTermo termo="ipi">IPI%</AjudaTermo>
              ) × (1+
              <AjudaTermo termo="st">ST%</AjudaTermo>
              ) ×
              <AjudaTermo termo="margem">multiplicador de preço</AjudaTermo>
            </p>

            <div v-if="linha.modo === 'NOVO'" class="grid gap-3 sm:grid-cols-2 text-sm">
              <div class="space-y-1 sm:col-span-2">
                <Label>Fornecedor</Label>
                <Select
                  :model-value="linha.fornecedorId"
                  :opcoes="opcoesFornecedor"
                  placeholder="Selecione… (preenche ST%)"
                  @update:model-value="(v) => aoEscolherFornecedor(idx, v)"
                />
              </div>
            </div>

            <div v-if="linha.modo === 'CATALOGO'" class="grid gap-3 sm:grid-cols-2 text-sm">
              <div class="space-y-1">
                <Label class="inline-flex items-center gap-1">
                  De onde vem o custo
                  <AjudaTermo termo="custo_base" />
                </Label>
                <Select
                  :model-value="linha.baseCusto"
                  :opcoes="opcoesBaseCusto(linha.produtoId)"
                  @update:model-value="(v) => aoMudarBase(idx, v as BaseCustoItemOrcamento)"
                />
                <p
                  v-if="opcoesBaseCusto(linha.produtoId).length === 1"
                  class="text-xs text-texto-secundario"
                >
                  Sem último preço nem custo médio neste produto — informe o custo.
                </p>
              </div>
              <div class="space-y-1">
                <Label class="inline-flex items-center gap-1">
                  Custo (R$)
                  <AjudaTermo termo="custo_base" />
                </Label>
                <Input
                  :model-value="linha.custoBase ?? ''"
                  type="number"
                  step="0.0001"
                  placeholder="0,00"
                  :disabled="linha.baseCusto !== 'INFORMADO'"
                  @update:model-value="
                    (v) => {
                      linha.custoBase = v === '' ? null : Number(v);
                      linha.baseCusto = 'INFORMADO';
                      linha.precoManual = false;
                      recalcularLinha(linha);
                    }
                  "
                />
              </div>
            </div>
            <div v-else class="grid gap-3 sm:grid-cols-2 text-sm">
              <div class="space-y-1 sm:col-span-2">
                <Label class="inline-flex items-center gap-1">
                  Custo (R$)
                  <AjudaTermo termo="custo_base" />
                </Label>
                <Input
                  :model-value="linha.custoBase ?? ''"
                  type="number"
                  step="0.0001"
                  placeholder="0,00"
                  @update:model-value="
                    (v) => {
                      linha.custoBase = v === '' ? null : Number(v);
                      linha.baseCusto = 'INFORMADO';
                      linha.precoManual = false;
                      recalcularLinha(linha);
                    }
                  "
                />
              </div>
            </div>

            <p class="text-xs text-texto-secundario">
              IPI vem do produto; ST do fornecedor. Alterar aqui vale só nesta venda — não muda o
              cadastro.
            </p>
            <div class="grid gap-3 sm:grid-cols-3 text-sm">
              <div class="space-y-1">
                <Label class="inline-flex items-center gap-1">
                  IPI% (desta venda)
                  <AjudaTermo termo="ipi" />
                </Label>
                <Input
                  :model-value="linha.ipiPercentual"
                  type="number"
                  step="0.01"
                  @update:model-value="
                    (v) => {
                      linha.ipiPercentual = v === '' ? 0 : Number(v);
                      linha.precoManual = false;
                      recalcularLinha(linha);
                    }
                  "
                />
              </div>
              <div class="space-y-1">
                <Label class="inline-flex items-center gap-1">
                  ST% (desta venda)
                  <AjudaTermo termo="st" />
                </Label>
                <Input
                  :model-value="linha.stPercentual"
                  type="number"
                  step="0.01"
                  @update:model-value="
                    (v) => {
                      linha.stPercentual = v === '' ? 0 : Number(v);
                      linha.precoManual = false;
                      recalcularLinha(linha);
                    }
                  "
                />
              </div>
              <div class="space-y-1">
                <Label class="inline-flex items-center gap-1">
                  Multiplicador de preço
                  <AjudaTermo termo="margem" />
                </Label>
                <Input
                  :model-value="linha.margem ?? ''"
                  type="number"
                  step="0.01"
                  placeholder="ex.: 1,6"
                  @update:model-value="
                    (v) => {
                      linha.margem = v === '' ? null : Number(v);
                      linha.precoManual = false;
                      recalcularLinha(linha);
                    }
                  "
                />
              </div>
            </div>

            <p
              v-if="pendenciasPrecificacao(linha).length"
              class="flex items-start gap-1.5 text-xs text-alerta"
            >
              <AlertTriangle class="mt-0.5 size-3.5 shrink-0" />
              <span>
                Informe
                <strong>{{ pendenciasPrecificacao(linha).join(' e ') }}</strong>
                para IPI/ST entrarem no preço. Sem isso, o preço unitário não é calculado.
              </span>
            </p>
            <p
              v-else-if="!linha.precoManual && precoPelaFormula(linha) != null"
              class="text-xs text-texto-secundario"
            >
              Preço calculado: {{ formatarMoeda(precoPelaFormula(linha)!) }}
              <template v-if="linha.stPercentual || linha.ipiPercentual">
                · com
                <template v-if="linha.ipiPercentual">IPI {{ linha.ipiPercentual }}%</template>
                <template v-if="linha.ipiPercentual && linha.stPercentual"> e </template>
                <template v-if="linha.stPercentual">ST {{ linha.stPercentual }}%</template>
              </template>
            </p>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap gap-2">
        <Button
          v-if="auth.temModulo('estoque')"
          variante="contorno"
          tamanho="sm"
          @click="adicionarLinha"
        >
          <Plus class="size-4" /> Item
        </Button>
        <Button
          v-if="podeVerCustos && auth.temModulo('estoque')"
          variante="contorno"
          tamanho="sm"
          @click="adicionarItemNovo"
        >
          <Plus class="size-4" /> Item novo
        </Button>
        <Button variante="contorno" tamanho="sm" @click="adicionarItemAvulso">
          <Plus class="size-4" /> Item avulso
        </Button>
      </div>

      <div class="grid gap-3 sm:grid-cols-3">
        <div class="space-y-1.5">
          <Label>Tipo de desconto</Label>
          <Select
            :model-value="descontoTipo"
            :opcoes="[
              { valor: 'VALOR', rotulo: 'Valor (R$)' },
              { valor: 'PERCENTUAL', rotulo: 'Percentual (%)' },
            ]"
            :disabled="!podeVerCustos"
            @update:model-value="(v) => (descontoTipo = v as 'VALOR' | 'PERCENTUAL')"
          />
        </div>
        <div class="space-y-1.5">
          <Label>{{ descontoTipo === 'PERCENTUAL' ? 'Desconto (%)' : 'Desconto (R$)' }}</Label>
          <Input
            v-if="descontoTipo === 'PERCENTUAL'"
            v-model.number="descontoPercentual"
            type="number"
            min="0"
            max="100"
            step="0.01"
            :disabled="!podeVerCustos"
          /><Input
            v-else
            :model-value="descontoValor"
            mascara="moeda"
            placeholder="0,00"
            :disabled="!podeVerCustos"
            @update:model-value="(v) => (descontoValor = parsearMoeda(String(v)) ?? 0)"
          />
        </div>
        <div class="flex items-end justify-end text-lg font-semibold text-texto">
          Total {{ formatarMoeda(totalPreview) }}
        </div>
      </div>

      <div class="space-y-1.5">
        <Label>Nota interna</Label>
        <Textarea
          v-model="observacoes"
          :rows="2"
          placeholder="Só para a equipe — não entra no PDF enviado ao cliente"
        />
      </div>

      <div class="flex justify-end gap-2">
        <Button variante="secundario" @click="editorAberto = false">Cancelar</Button>
        <Button :carregando="salvando" @click="salvar">Salvar orçamento</Button>
      </div>
    </div>
  </Dialog>

  <Dialog
    v-model="modalDetalhes"
    :titulo="orcamentoDetalhes ? `Orçamento ${orcamentoDetalhes.numero}` : 'Detalhes do orçamento'"
    tamanho="lg"
  >
    <div v-if="orcamentoDetalhes" class="space-y-4">
      <p class="text-sm text-texto-secundario">
        {{ codigoPedido }} · {{ rotuloStatusOrcamento(orcamentoDetalhes.status) }}

        <template v-if="orcamentoDetalhes.vigente"> · vigente</template>
        <template v-if="orcamentoDetalhes.enviadoEm">
          · Enviado {{ formatarDataHora(orcamentoDetalhes.enviadoEm) }}
        </template>
      </p>
      <p v-if="orcamentoDetalhes.orcamentoOrigem?.numero" class="text-sm text-texto-secundario">
        Baseado em {{ orcamentoDetalhes.orcamentoOrigem.numero }}
      </p>

      <div class="overflow-x-auto rounded-md border border-borda">
        <table class="w-full min-w-[28rem] text-left text-sm">
          <thead class="bg-marfim/50 text-xs uppercase tracking-wide text-texto-secundario">
            <tr>
              <th class="px-3 py-2 font-medium">Produto</th>
              <th class="px-3 py-2 font-medium">Qtd</th>
              <th class="px-3 py-2 font-medium">Unit.</th>
              <th class="px-3 py-2 font-medium text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in orcamentoDetalhes.itens"
              :key="item.id"
              class="border-t border-borda/60"
            >
              <td class="px-3 py-2 text-texto">{{ item.nome }}</td>
              <td class="px-3 py-2 text-texto-secundario">
                {{ item.quantidade }} {{ item.unidade }}
              </td>
              <td class="px-3 py-2 text-texto-secundario">
                {{ formatarMoeda(item.precoUnitario) }}
              </td>
              <td class="px-3 py-2 text-right font-medium text-texto">
                {{ formatarMoeda(item.totalLinha) }}
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr class="border-t border-borda bg-marfim/30">
              <td colspan="3" class="px-3 py-2 text-right text-texto-secundario">
                <span v-if="orcamentoDetalhes.descontoValor > 0">
                  Subtotal {{ formatarMoeda(orcamentoDetalhes.subtotal) }} · Desconto
                  {{ formatarMoeda(orcamentoDetalhes.descontoValor) }} ·
                </span>
                Total
              </td>
              <td class="px-3 py-2 text-right font-semibold text-texto">
                {{ formatarMoeda(orcamentoDetalhes.total) }}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div
        v-if="orcamentoDetalhes.observacoes"
        class="rounded-md border border-borda/70 bg-marfim/40 px-3 py-2 text-sm"
      >
        <p class="text-xs font-medium uppercase tracking-wide text-texto-secundario">
          Nota interna
        </p>
        <p class="mt-1 text-texto-secundario">{{ orcamentoDetalhes.observacoes }}</p>
      </div>

      <div class="flex justify-end">
        <Button variante="secundario" @click="modalDetalhes = false">Fechar</Button>
      </div>
    </div>
  </Dialog>

  <Dialog v-model="modalEnvio" titulo="Enviar orçamento no WhatsApp">
    <div class="space-y-3">
      <p class="text-sm text-texto-secundario">
        O PDF gerado pela ARCCO será anexado. Este orçamento passa a ser o vigente.
      </p>
      <div class="space-y-1.5">
        <Label obrigatorio>Mensagem</Label>
        <Textarea v-model="textoEnvio" :rows="5" :invalido="!!errosEnvio.texto" />
        <MensagemErro :mensagem="errosEnvio.texto" />
      </div>
      <div class="flex justify-end gap-2">
        <Button variante="secundario" @click="modalEnvio = false">Cancelar</Button>
        <Button :carregando="enviando" @click="confirmarEnvio">
          <Send class="size-4" /> Enviar
        </Button>
      </div>
    </div>
  </Dialog>

  <Dialog v-model="modalCadastroRapido" titulo="Salvar este item no cadastro?">
    <div class="space-y-3">
      <p class="text-sm text-texto-secundario">
        Há itens novos neste orçamento. Deseja gravá-los no cadastro de produtos (saldo zero, sem
        movimentação de estoque)?
      </p>
      <div class="flex flex-wrap justify-end gap-2">
        <Button
          variante="secundario"
          :carregando="salvando"
          @click="confirmarCadastroRapido(false)"
        >
          Não, só no orçamento
        </Button>
        <Button :carregando="salvando" @click="confirmarCadastroRapido(true)">
          Sim, salvar no cadastro
        </Button>
      </div>
    </div>
  </Dialog>

  <ModalConfirmacao
    v-model="confirmarExclusao"
    titulo="Excluir orçamento?"
    :descricao="
      orcamentoParaExcluir
        ? `O rascunho ${orcamentoParaExcluir.numero} será removido. Esta ação não poderá ser desfeita.`
        : ''
    "
    texto-confirmar="Excluir"
    perigo
    :carregando="excluindo"
    @confirmar="excluirOrcamento"
  />

  <AssistenteConversaoPedido
    :aberto="conversaoAberta"
    :orcamento-id="orcamentoConversaoId"
    @fechar="conversaoAberta = false"
    @convertido="aposConversao"
  />
</template>
