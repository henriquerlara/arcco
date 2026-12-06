<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Plus } from 'lucide-vue-next';
import CabecalhoPagina from '@/components/layout/CabecalhoPagina.vue';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import EstadoVazio from '@/components/compartilhados/EstadoVazio.vue';
import Skeleton from '@/components/compartilhados/Skeleton.vue';
import Button from '@/components/ui/Button.vue';
import Dialog from '@/components/ui/Dialog.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import Textarea from '@/components/ui/Textarea.vue';
import { servicoProdutos } from '@/services';
import { useNotificacao } from '@/composables/useNotificacao';
import { formatarMoeda, parsearMoeda } from '@/composables/formatadores';
import { useAutenticacaoStore } from '@/stores/autenticacao';
import { PerfilUsuario } from '@arcco/contratos';
import AjudaTermo from '@/components/ui/AjudaTermo.vue';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import {
  criarErrosFormulario,
  limparErros,
  temErros,
} from '@/composables/useErrosFormulario';

const router = useRouter();
const queryClient = useQueryClient();
const auth = useAutenticacaoStore();
const { notificarErro, sucesso } = useNotificacao();

const podeEditar = computed(() =>
  auth.temPerfil(PerfilUsuario.PROPRIETARIO, PerfilUsuario.GESTOR, PerfilUsuario.VENDEDOR),
);

const formAberto = ref(false);
const salvando = ref(false);
const erros = criarErrosFormulario();

const { data, isLoading, isError, error, refetch } = useQuery({
  queryKey: ['produtos'],
  queryFn: () => servicoProdutos.listar(false),
});
const linhas = computed(() => data.value ?? []);

const form = reactive({
  sku: '',
  nome: '',
  descricao: '',
  unidade: 'un',
  precoVenda: 0,
  saldoInicial: 0,
  estoqueMinimo: 0,
});

function abrirNovo() {
  limparErros(erros);
  Object.assign(form, {
    sku: '',
    nome: '',
    descricao: '',
    unidade: 'un',
    precoVenda: 0,
    saldoInicial: 0,
    estoqueMinimo: 0,
  });
  formAberto.value = true;
}

function abrirDetalhe(id: string) {
  void router.push({ name: 'produto-detalhe', params: { id } });
}

function validar(): boolean {
  limparErros(erros);
  if (form.nome.trim().length < 2) erros.nome = 'Informe o nome';
  return !temErros(erros);
}

async function salvar() {
  if (!validar()) return;
  salvando.value = true;
  try {
    const criado = await servicoProdutos.criar({
      sku: form.sku || null,
      nome: form.nome,
      descricao: form.descricao || null,
      unidade: form.unidade || 'un',
      precoVenda: Number(form.precoVenda) || 0,
      saldoInicial: Number(form.saldoInicial) || 0,
      estoqueMinimo: Number(form.estoqueMinimo) || 0,
      ativo: true,
    });
    sucesso('Produto criado.');
    await queryClient.invalidateQueries({ queryKey: ['produtos'] });
    await queryClient.invalidateQueries({ queryKey: ['estoque'] });
    formAberto.value = false;
    void router.push({ name: 'produto-detalhe', params: { id: criado.id } });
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
      titulo="Produtos"
      descricao="Catálogo do que você vende. Abra um item para editar, ver saldo e movimentações."
    >
      <template #acoes>
        <Button v-if="podeEditar" @click="abrirNovo"><Plus class="size-4" /> Novo produto</Button>
      </template>
    </CabecalhoPagina>

    <EstadoErro v-if="isError" :erro="error" @tentar-novamente="refetch()" />
    <div v-else-if="isLoading" class="grid gap-3 sm:grid-cols-2">
      <Skeleton v-for="n in 4" :key="n" class="h-24" />
    </div>
    <EstadoVazio
      v-else-if="linhas.length === 0"
      titulo="Nenhum produto"
      descricao="Cadastre o catálogo aqui. Depois opere o saldo na ficha do produto."
    >
      <template v-if="podeEditar" #acao>
        <Button @click="abrirNovo"><Plus class="size-4" /> Novo produto</Button>
      </template>
    </EstadoVazio>
    <div v-else class="grid gap-3 sm:grid-cols-2">
      <button
        v-for="p in linhas"
        :key="p.id"
        type="button"
        class="rounded-md border border-borda/80 bg-branco p-4 text-left transition-colors hover:border-borda hover:bg-marfim/40"
        @click="abrirDetalhe(p.id)"
      >
        <div class="flex flex-wrap items-center gap-2">
          <p class="font-medium text-texto">{{ p.nome }}</p>
        </div>
        <p class="mt-1 text-sm text-texto-secundario">
          {{ p.sku ? `SKU ${p.sku} · ` : '' }}{{ formatarMoeda(p.precoVenda) }} / {{ p.unidade }}
        </p>
        <p class="mt-1 text-xs text-texto-secundario">
          Saldo {{ p.estoqueAtual }} · mínimo {{ p.estoqueMinimo }} {{ p.unidade }}
        </p>
      </button>
    </div>

    <Dialog v-model="formAberto" titulo="Novo produto">
      <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="salvar">
        <div class="space-y-1.5 sm:col-span-2">
          <Label obrigatorio>Nome</Label>
          <Input v-model="form.nome" :invalido="!!erros.nome" />
          <MensagemErro :mensagem="erros.nome" />
        </div>
        <div class="space-y-1.5">
          <Label class="inline-flex items-center gap-1">
            SKU <AjudaTermo termo="sku" />
          </Label>
          <Input v-model="form.sku" />
        </div>
        <div class="space-y-1.5">
          <Label>Unidade</Label>
          <Input v-model="form.unidade" />
        </div>
        <div class="space-y-1.5">
          <Label>Preço de custo</Label>
          <Input
            :model-value="form.precoVenda"
            mascara="moeda"
            placeholder="0,00"
            @update:model-value="(v) => (form.precoVenda = parsearMoeda(String(v)) ?? 0)"
          />
        </div>
        <div class="space-y-1.5">
          <Label>Estoque mínimo (alerta)</Label>
          <Input v-model.number="form.estoqueMinimo" type="number" min="0" step="1" />
        </div>
        <div class="space-y-1.5 sm:col-span-2">
          <Label>Saldo inicial</Label>
          <Input v-model.number="form.saldoInicial" type="number" min="0" step="1" />
          <p class="text-xs text-texto-secundario">
            Vira a primeira entrada no extrato. Depois só altera na ficha do produto.
          </p>
        </div>
        <div class="space-y-1.5 sm:col-span-2">
          <Label>Descrição</Label>
          <Textarea v-model="form.descricao" :rows="2" />
        </div>
        <div class="sm:col-span-2 flex justify-end gap-2 pt-2">
          <Button variante="secundario" type="button" @click="formAberto = false">Cancelar</Button>
          <Button :carregando="salvando" type="submit">Criar e abrir</Button>
        </div>
      </form>
    </Dialog>
  </div>
</template>
