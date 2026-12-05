<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Plus, Pencil, Trash2 } from 'lucide-vue-next';
import { EntidadeCampoPersonalizado, TipoCampoPersonalizado } from '@arcco/contratos';
import CabecalhoPagina from '@/components/layout/CabecalhoPagina.vue';
import NavConfiguracoes from './NavConfiguracoes.vue';
import EstadoErro from '@/components/compartilhados/EstadoErro.vue';
import EstadoVazio from '@/components/compartilhados/EstadoVazio.vue';
import Skeleton from '@/components/compartilhados/Skeleton.vue';
import ModalConfirmacao from '@/components/compartilhados/ModalConfirmacao.vue';
import Card from '@/components/ui/Card.vue';
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Dialog from '@/components/ui/Dialog.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import Textarea from '@/components/ui/Textarea.vue';
import Select from '@/components/ui/Select.vue';
import Switch from '@/components/ui/Switch.vue';
import Tabs from '@/components/ui/Tabs.vue';
import type { CampoPersonalizado } from '@/types';
import { servicoCamposPersonalizados } from '@/services';
import { useNotificacao } from '@/composables/useNotificacao';
import { gerarChaveCampo } from '@/composables/campos-personalizados';
import { ROTULO_TIPO_CAMPO, opcoesDe } from '@/composables/rotulos';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
const queryClient = useQueryClient();
const { notificarErro, sucesso } = useNotificacao();
const entidade = ref<string>(EntidadeCampoPersonalizado.CONTATO);
const abas = [
  { valor: EntidadeCampoPersonalizado.CONTATO, rotulo: 'Clientes e parceiros' },
  { valor: EntidadeCampoPersonalizado.OPORTUNIDADE, rotulo: 'Negócios' },
];
const opcoesTipo = opcoesDe(ROTULO_TIPO_CAMPO);
const formAberto = ref(false);
const salvando = ref(false);
const editando = ref<CampoPersonalizado | null>(null);
const confirmar = ref(false);
const alvo = ref<CampoPersonalizado | null>(null);
const excluindo = ref(false);
const { data, isLoading, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['campos-personalizados', entidade.value]),
  queryFn: () => servicoCamposPersonalizados.listar(entidade.value),
});
const campos = computed(() => data.value ?? []);
const form = reactive({
  chave: '',
  rotulo: '',
  descricao: '',
  tipo: TipoCampoPersonalizado.TEXTO as string,
  obrigatorio: false,
  opcoesTexto: '',
});
const erros = criarErrosFormulario();
const usaOpcoes = computed(
  () =>
    form.tipo === TipoCampoPersonalizado.SELECAO ||
    form.tipo === TipoCampoPersonalizado.MULTISSELECAO,
);
function abrirNovo() {
  editando.value = null;
  Object.assign(form, {
    chave: '',
    rotulo: '',
    descricao: '',
    tipo: TipoCampoPersonalizado.TEXTO,
    obrigatorio: false,
    opcoesTexto: '',
  });
  limparErros(erros);
  formAberto.value = true;
}
function abrirEdicao(campo: CampoPersonalizado) {
  editando.value = campo;
  Object.assign(form, {
    chave: campo.chave,
    rotulo: campo.rotulo,
    descricao: campo.descricao ?? '',
    tipo: campo.tipo,
    obrigatorio: campo.obrigatorio,
    opcoesTexto: (campo.opcoes ?? []).join(', '),
  });
  limparErros(erros);
  formAberto.value = true;
}
async function salvar() {
  limparErros(erros);
  if (form.rotulo.trim().length < 2) erros.rotulo = 'Informe o rótulo';
  if (usaOpcoes.value && !form.opcoesTexto.split(',').some((o) => o.trim())) {
    erros.opcoes = 'Informe ao menos uma opção';
  }
  if (temErros(erros)) return;
  salvando.value = true;
  try {
    const opcoes = usaOpcoes.value
      ? form.opcoesTexto
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean)
      : null;
    const payload = {
      entidade: entidade.value as EntidadeCampoPersonalizado,
      chave:
        editando.value?.chave ??
        gerarChaveCampo(
          form.rotulo,
          campos.value.map((c) => c.chave),
        ),
      rotulo: form.rotulo,
      descricao: form.descricao || undefined,
      tipo: form.tipo as TipoCampoPersonalizado,
      obrigatorio: form.obrigatorio,
      opcoes,
    };
    if (editando.value) await servicoCamposPersonalizados.atualizar(editando.value.id, payload);
    else await servicoCamposPersonalizados.criar(payload);
    sucesso('Campo salvo.');
    await queryClient.invalidateQueries({ queryKey: ['campos-personalizados'] });
    formAberto.value = false;
  } catch (e) {
    notificarErro(e);
  } finally {
    salvando.value = false;
  }
}
function pedirExclusao(campo: CampoPersonalizado) {
  alvo.value = campo;
  confirmar.value = true;
}
async function excluir() {
  if (!alvo.value) return;
  excluindo.value = true;
  try {
    await servicoCamposPersonalizados.excluir(alvo.value.id);
    sucesso('Campo excluído.');
    await queryClient.invalidateQueries({ queryKey: ['campos-personalizados'] });
    confirmar.value = false;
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
      titulo="Campos"
      descricao="Informações extras em clientes, parceiros e negócios."
    >
      <template #acoes>
        <Button @click="abrirNovo"><Plus class="size-4" /> Novo campo</Button>
      </template>
    </CabecalhoPagina>
    <NavConfiguracoes />

    <Tabs v-model="entidade" :itens="abas">
      <template v-for="aba in abas" :key="aba.valor" #[aba.valor]>
        <EstadoErro v-if="isError" :erro="error" @tentar-novamente="refetch()" />
        <div v-else-if="isLoading" class="space-y-2">
          <Skeleton v-for="n in 3" :key="n" class="h-16 w-full" />
        </div>
        <EstadoVazio
          v-else-if="campos.length === 0"
          titulo="Nenhum campo personalizado"
          :descricao="`Crie campos extras para ${aba.rotulo.toLowerCase()} conforme sua operação.`"
        >
          <template #acao
            ><Button @click="abrirNovo"><Plus class="size-4" /> Novo campo</Button></template
          >
        </EstadoVazio>
        <div v-else class="space-y-2">
          <Card v-for="campo in campos" :key="campo.id" class="flex items-center gap-3 p-4">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <p class="font-medium text-texto">{{ campo.rotulo }}</p>
                <Badge variante="neutro">{{ ROTULO_TIPO_CAMPO[campo.tipo] }}</Badge>
                <Badge v-if="campo.obrigatorio" variante="alerta">Obrigatório</Badge>
              </div>
            </div>
            <div class="flex gap-1">
              <Button
                variante="fantasma"
                tamanho="icone-sm"
                :aria-label="`Editar ${campo.rotulo}`"
                @click="abrirEdicao(campo)"
                ><Pencil class="size-4"
              /></Button>
              <Button
                variante="fantasma"
                tamanho="icone-sm"
                :aria-label="`Excluir ${campo.rotulo}`"
                @click="pedirExclusao(campo)"
              >
                <Trash2 class="size-4 text-erro" />
              </Button>
            </div>
          </Card>
        </div>
      </template>
    </Tabs>

    <Dialog v-model="formAberto" :titulo="editando ? 'Editar campo' : 'Novo campo'" tamanho="lg">
      <form class="space-y-4" @submit.prevent="salvar">
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="space-y-1.5">
            <Label obrigatorio>Rótulo</Label>
            <Input v-model="form.rotulo" :invalido="!!erros.rotulo" />
            <MensagemErro :mensagem="erros.rotulo" />
          </div>
          <div class="space-y-1.5">
            <Label>Tipo</Label>
            <Select v-model="form.tipo" :opcoes="opcoesTipo" />
          </div>
          <div class="flex items-center gap-2 pt-6">
            <Switch v-model="form.obrigatorio" /> <Label>Obrigatório</Label>
          </div>
          <div v-if="usaOpcoes" class="space-y-1.5 sm:col-span-2">
            <Label obrigatorio>Opções (separadas por vírgula)</Label>
            <Input
              v-model="form.opcoesTexto"
              :invalido="!!erros.opcoes"
              placeholder="Opção 1, Opção 2, Opção 3"
            />
            <MensagemErro :mensagem="erros.opcoes" />
          </div>
          <div class="space-y-1.5 sm:col-span-2">
            <Label>Descrição / ajuda</Label>
            <Textarea v-model="form.descricao" :rows="2" />
          </div>
        </div>
      </form>
      <template #rodape>
        <Button variante="secundario" @click="formAberto = false">Cancelar</Button>
        <Button :carregando="salvando" @click="salvar">Salvar</Button>
      </template>
    </Dialog>

    <ModalConfirmacao
      v-model="confirmar"
      titulo="Excluir campo?"
      descricao="Os valores já preenchidos deixarão de ser exibidos."
      texto-confirmar="Excluir"
      perigo
      :carregando="excluindo"
      @confirmar="excluir"
    />
  </div>
</template>
