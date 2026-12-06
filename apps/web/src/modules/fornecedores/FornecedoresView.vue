<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Plus, Pencil, Trash2 } from 'lucide-vue-next';
import { PerfilUsuario, PermissaoComercial } from '@arcco/contratos';
import CabecalhoPagina from '@/components/layout/CabecalhoPagina.vue';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import EstadoVazio from '@/components/compartilhados/EstadoVazio.vue';
import Skeleton from '@/components/compartilhados/Skeleton.vue';
import Button from '@/components/ui/Button.vue';
import Dialog from '@/components/ui/Dialog.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import Textarea from '@/components/ui/Textarea.vue';
import type { Fornecedor } from '@/types';
import { servicoFornecedores } from '@/services/fornecedores';
import { aplicarMascara } from '@/composables/formatadores';
import { useNotificacao } from '@/composables/useNotificacao';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { useAutenticacaoStore } from '@/stores/autenticacao';
import AjudaTermo from '@/components/ui/AjudaTermo.vue';
const props = withDefaults(
  defineProps<{
    embutido?: boolean;
  }>(),
  { embutido: false },
);
const queryClient = useQueryClient();
const auth = useAutenticacaoStore();
const { notificarErro, sucesso } = useNotificacao();
const podeEditar = computed(() =>
  auth.temPerfil(PerfilUsuario.PROPRIETARIO, PerfilUsuario.GESTOR, PerfilUsuario.VENDEDOR),
);
const podeExcluir = computed(() =>
  auth.temPerfil(PerfilUsuario.PROPRIETARIO, PerfilUsuario.GESTOR),
);
const podeVerSt = computed(() => auth.temPermissaoComercial(PermissaoComercial.VER_CUSTOS));
const busca = ref('');
const formAberto = ref(false);
const salvando = ref(false);
const excluindo = ref(false);
const editando = ref<Fornecedor | null>(null);
const { data, isLoading, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['fornecedores', busca.value.trim()]),
  queryFn: () => servicoFornecedores.listar(busca.value.trim() || undefined),
});
const linhas = computed(() => data.value ?? []);
const erros = criarErrosFormulario();
const form = reactive({
  nome: '',
  nomeCurto: '',
  cnpj: '',
  aliquotaSt: 0,
  contatoNome: '',
  telefone: '',
  email: '',
  observacoes: '',
});
function abrirNovo() {
  editando.value = null;
  limparErros(erros);
  Object.assign(form, {
    nome: '',
    nomeCurto: '',
    cnpj: '',
    aliquotaSt: 0,
    contatoNome: '',
    telefone: '',
    email: '',
    observacoes: '',
  });
  formAberto.value = true;
}
function abrirEdicao(f: Fornecedor) {
  editando.value = f;
  limparErros(erros);
  Object.assign(form, {
    nome: f.nome,
    nomeCurto: f.nomeCurto ?? '',
    cnpj: f.cnpj,
    aliquotaSt: f.aliquotaSt ?? 0,
    contatoNome: f.contatoNome ?? '',
    telefone: f.telefone ?? '',
    email: f.email ?? '',
    observacoes: f.observacoes ?? '',
  });
  formAberto.value = true;
}
function formatarCnpj(valor: string): string {
  return aplicarMascara('cnpj', valor);
}
function validar(): boolean {
  limparErros(erros);
  if (form.nome.trim().length < 2) erros.nome = 'Informe o nome ou a razão social';
  if (form.cnpj.replace(/\D/g, '').length < 14) erros.cnpj = 'Informe um CNPJ válido';
  if (podeVerSt.value || !editando.value) {
    const st = Number(form.aliquotaSt);
    if (form.aliquotaSt === null || (form.aliquotaSt as unknown) === '' || Number.isNaN(st)) {
      erros.aliquotaSt = 'Informe a ST % (zero é permitido)';
    } else if (st < 0 || st > 100) {
      erros.aliquotaSt = 'ST % inválida (0 a 100)';
    }
  }
  return !temErros(erros);
}
async function salvar() {
  if (!validar()) return;
  salvando.value = true;
  try {
    const payload = {
      nome: form.nome.trim(),
      nomeCurto: form.nomeCurto.trim() || null,
      cnpj: form.cnpj,
      aliquotaSt: Number(form.aliquotaSt) || 0,
      contatoNome: form.contatoNome.trim() || null,
      telefone: form.telefone.trim() || null,
      email: form.email.trim() || null,
      observacoes: form.observacoes.trim() || null,
      ativo: true,
    };
    if (editando.value) {
      const corpo: Partial<typeof payload> = { ...payload };
      if (!podeVerSt.value) delete corpo.aliquotaSt;
      await servicoFornecedores.atualizar(editando.value.id, corpo);
    } else {
      await servicoFornecedores.criar(payload);
    }
    sucesso('Fornecedor salvo.');
    await queryClient.invalidateQueries({ queryKey: ['fornecedores'] });
    formAberto.value = false;
  } catch (e) {
    notificarErro(e);
  } finally {
    salvando.value = false;
  }
}
async function excluir(f: Fornecedor) {
  if (!podeExcluir.value) return;
  if (!confirm(`Excluir o fornecedor ${f.nome}?`)) return;
  excluindo.value = true;
  try {
    await servicoFornecedores.remover(f.id);
    sucesso('Fornecedor excluído.');
    await queryClient.invalidateQueries({ queryKey: ['fornecedores'] });
  } catch (e) {
    notificarErro(e);
  } finally {
    excluindo.value = false;
  }
}
</script>

<template>
  <div class="space-y-5">
    <CabecalhoPagina
      v-if="!props.embutido"
      titulo="Fornecedores"
      descricao="Dados dos fornecedores para compras e importação de notas de entrada."
    >
      <template #acoes>
        <Button v-if="podeEditar" @click="abrirNovo"
          ><Plus class="size-4" /> Novo fornecedor</Button
        >
      </template>
    </CabecalhoPagina>
    <div v-else class="flex justify-end">
      <Button v-if="podeEditar" @click="abrirNovo"><Plus class="size-4" /> Novo fornecedor</Button>
    </div>

    <div class="max-w-sm">
      <Input v-model="busca" placeholder="Buscar por nome ou CNPJ" />
    </div>

    <EstadoErro v-if="isError" :erro="error" @tentar-novamente="refetch()" />
    <div v-else-if="isLoading" class="space-y-2">
      <Skeleton v-for="n in 5" :key="n" class="h-14" />
    </div>
    <EstadoVazio
      v-else-if="linhas.length === 0"
      titulo="Nenhum fornecedor"
      descricao="Cadastre o emitente da nota com ST% para usar nas compras."
    >
      <template v-if="podeEditar" #acao>
        <Button @click="abrirNovo"><Plus class="size-4" /> Novo fornecedor</Button>
      </template>
    </EstadoVazio>
    <div v-else class="overflow-x-auto rounded-md border border-borda">
      <table class="w-full min-w-[640px] text-left text-sm">
        <thead class="border-b border-borda bg-marfim/60 text-xs uppercase text-texto-secundario">
          <tr>
            <th class="px-3 py-2 font-medium">Nome</th>
            <th class="px-3 py-2 font-medium">CNPJ</th>
            <th v-if="podeVerSt" class="px-3 py-2 font-medium">ST %</th>
            <th class="px-3 py-2 font-medium">Contato</th>
            <th class="px-3 py-2 font-medium text-right">Ações</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="f in linhas"
            :key="f.id"
            class="border-b border-borda/60 last:border-0 hover:bg-marfim/40"
          >
            <td class="px-3 py-2">
              <p class="font-medium text-texto">{{ f.nomeCurto || f.nome }}</p>
              <p v-if="f.nomeCurto" class="text-xs text-texto-secundario">{{ f.nome }}</p>
            </td>
            <td class="px-3 py-2 text-texto-secundario">{{ formatarCnpj(f.cnpj) }}</td>
            <td v-if="podeVerSt" class="px-3 py-2 text-texto-secundario">
              {{ f.aliquotaSt != null ? `${f.aliquotaSt}%` : '—' }}
            </td>
            <td class="px-3 py-2 text-texto-secundario">
              {{
                [f.contatoNome, f.telefone, f.email].filter(Boolean).join(' · ') || '—'
              }}
            </td>
            <td class="px-3 py-2">
              <div class="flex justify-end gap-1">
                <Button
                  v-if="podeEditar"
                  variante="fantasma"
                  tamanho="icone-sm"
                  @click="abrirEdicao(f)"
                >
                  <Pencil class="size-4" />
                </Button>
                <Button
                  v-if="podeExcluir"
                  variante="fantasma"
                  tamanho="icone-sm"
                  :disabled="excluindo"
                  @click="excluir(f)"
                >
                  <Trash2 class="size-4" />
                </Button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <Dialog v-model="formAberto" :titulo="editando ? 'Editar fornecedor' : 'Novo fornecedor'">
      <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="salvar">
        <div class="space-y-1.5 sm:col-span-2">
          <Label obrigatorio>Nome / razão social</Label>
          <Input v-model="form.nome" :invalido="!!erros.nome" />
          <MensagemErro :mensagem="erros.nome" />
        </div>
        <div class="space-y-1.5">
          <Label>Nome curto</Label>
          <Input v-model="form.nomeCurto" maxlength="60" />
        </div>
        <div class="space-y-1.5">
          <Label obrigatorio>CNPJ</Label>
          <Input
            v-model="form.cnpj"
            mascara="cnpj"
            placeholder="00.000.000/0000-00"
            :invalido="!!erros.cnpj"
          />
          <MensagemErro :mensagem="erros.cnpj" />
        </div>
        <div v-if="podeVerSt || !editando" class="space-y-1.5">
          <Label obrigatorio class="inline-flex items-center gap-1">
            ST % <AjudaTermo termo="st_fornecedor" />
          </Label>
          <Input
            v-model.number="form.aliquotaSt"
            type="number"
            min="0"
            max="100"
            step="0.0001"
            :invalido="!!erros.aliquotaSt"
          />
          <MensagemErro :mensagem="erros.aliquotaSt" />
          <p class="text-xs text-texto-secundario">
            Obrigatório; zero permitido. Não altera preço de custo do produto.
          </p>
        </div>
        <div class="space-y-1.5">
          <Label>Contato</Label>
          <Input v-model="form.contatoNome" />
        </div>
        <div class="space-y-1.5">
          <Label>Telefone</Label>
          <Input v-model="form.telefone" mascara="telefone" placeholder="(11) 90000-0000" />
        </div>
        <div class="space-y-1.5 sm:col-span-2">
          <Label>E-mail</Label>
          <Input v-model="form.email" type="email" />
        </div>
        <div class="space-y-1.5 sm:col-span-2">
          <Label>Observações</Label>
          <Textarea v-model="form.observacoes" :rows="2" />
        </div>
        <div class="sm:col-span-2 flex justify-end gap-2 pt-2">
          <Button variante="secundario" type="button" @click="formAberto = false">Cancelar</Button>
          <Button :carregando="salvando" type="submit">Salvar</Button>
        </div>
      </form>
    </Dialog>
  </div>
</template>
