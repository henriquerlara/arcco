<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useQueryClient } from '@tanstack/vue-query';
import {
  NaturezaPessoa,
  OrigemNegocio,
  PermissaoComercial,
  PrioridadeOportunidade,
} from '@arcco/contratos';
import type { Contato, Oportunidade } from '@/types';
import Dialog from '@/components/ui/Dialog.vue';
import Input from '@/components/ui/Input.vue';
import Label from '@/components/ui/Label.vue';
import Textarea from '@/components/ui/Textarea.vue';
import Select from '@/components/ui/Select.vue';
import Button from '@/components/ui/Button.vue';
import SeletorContato from '@/components/formularios/SeletorContato.vue';
import SeletorUsuario from '@/components/formularios/SeletorUsuario.vue';
import { servicoContatos, servicoOportunidades } from '@/services';
import { useNotificacao } from '@/composables/useNotificacao';
import { useAutenticacaoStore } from '@/stores/autenticacao';
import { parsearMoeda } from '@/composables/formatadores';
import MensagemErro from '@/components/ui/MensagemErro.vue';
import { criarErrosFormulario, limparErros, temErros } from '@/composables/useErrosFormulario';
import { useAutofillCep } from '@/composables/useCep';
const props = defineProps<{
  modelValue: boolean;
  contatoId?: string | null;
}>();
const emit = defineEmits<{
  (e: 'update:modelValue', valor: boolean): void;
  (e: 'salvo', oportunidade: Oportunidade): void;
}>();
const router = useRouter();
const queryClient = useQueryClient();
const auth = useAutenticacaoStore();
const { notificarErro, sucesso } = useNotificacao();
const salvando = ref(false);
const clienteNome = ref('');
const podeVerComissoes = computed(() =>
  auth.temPermissaoComercial(PermissaoComercial.VER_COMISSOES),
);
const opcoesOrigem = [
  { valor: OrigemNegocio.CLIENTE_DIRETO, rotulo: 'Cliente direto' },
  { valor: OrigemNegocio.VIA_PARCEIRO, rotulo: 'Via parceiro' },
];
const aberto = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
});
const form = reactive({
  titulo: '',
  contatoId: null as string | null,
  clienteRapido: false,
  clienteNome: '',
  clienteTelefone: '',
  clienteNatureza: NaturezaPessoa.PF as string,
  responsavelId: null as string | null,
  categoriaId: null as string | null,
  origem: '',
  origemNegocio: OrigemNegocio.CLIENTE_DIRETO as string,
  parceiroId: null as string | null,
  rtNegocio: '',
  parceiro2Id: null as string | null,
  rtNegocio2: '',
  prioridade: PrioridadeOportunidade.MEDIA as string,
  valorEstimado: '',
  descricao: '',
  obraCep: '',
  obraLogradouro: '',
  obraNumero: '',
  obraComplemento: '',
  obraBairro: '',
  obraCidade: '',
  obraUf: '',
});
const erros = criarErrosFormulario();
const { buscando: buscandoCep, reiniciar: reiniciarCep } = useAutofillCep(
  () => form.obraCep,
  (dados) => {
    if (dados.logradouro) form.obraLogradouro = dados.logradouro;
    if (dados.bairro) form.obraBairro = dados.bairro;
    if (dados.cidade) form.obraCidade = dados.cidade;
    if (dados.uf) form.obraUf = dados.uf;
  },
);
watch(
  () => props.modelValue,
  (ab) => {
    if (!ab) return;
    form.titulo = '';
    form.contatoId = props.contatoId ?? null;
    form.clienteRapido = !auth.temModulo('clientes');
    form.clienteNome = '';
    form.clienteTelefone = '';
    form.clienteNatureza = NaturezaPessoa.PF;
    form.responsavelId = auth.usuario?.id ?? null;
    form.categoriaId = null;
    form.origem = '';
    form.origemNegocio = OrigemNegocio.CLIENTE_DIRETO;
    form.parceiroId = null;
    form.rtNegocio = '';
    form.parceiro2Id = null;
    form.rtNegocio2 = '';
    form.prioridade = PrioridadeOportunidade.MEDIA;
    form.valorEstimado = '';
    form.descricao = '';
    form.obraCep = '';
    form.obraLogradouro = '';
    form.obraNumero = '';
    form.obraComplemento = '';
    form.obraBairro = '';
    form.obraCidade = '';
    form.obraUf = '';
    clienteNome.value = '';
    limparErros(erros);
    reiniciarCep('');
  },
);
watch(
  () => form.contatoId,
  async (id) => {
    if (!id) return;
    try {
      const c = await servicoContatos.obter(id);
      clienteNome.value = c.nome;
      if (!form.titulo.trim()) form.titulo = `${c.nome} — Projeto`;
    } catch {}
  },
);
async function onParceiro(contato: { id: string; nome: string }) {
  if (!podeVerComissoes.value) return;
  try {
    const p = await servicoContatos.obter(contato.id);
    if (p.rtPadrao != null && !form.rtNegocio) form.rtNegocio = String(p.rtPadrao);
  } catch {}
}
async function onParceiro2(contato: { id: string; nome: string }) {
  if (!podeVerComissoes.value) return;
  try {
    const p = await servicoContatos.obter(contato.id);
    if (p.rtPadrao != null && !form.rtNegocio2) form.rtNegocio2 = String(p.rtPadrao);
  } catch {}
}
async function copiarEnderecoCliente() {
  if (!form.contatoId) return;
  try {
    const c: Contato = await servicoContatos.obter(form.contatoId);
    form.obraCep = c.cep ?? '';
    form.obraLogradouro = c.logradouro ?? '';
    form.obraNumero = c.numero ?? '';
    form.obraComplemento = c.complemento ?? '';
    form.obraBairro = c.bairro ?? '';
    form.obraCidade = c.cidade ?? '';
    form.obraUf = c.uf ?? '';
    reiniciarCep(form.obraCep);
  } catch (e) {
    notificarErro(e);
  }
}
async function salvar() {
  limparErros(erros);
  {
    if (form.clienteRapido) {
      if (form.clienteNome.trim().length < 2) erros.clienteNome = 'Informe o nome';
      const digitosTel = form.clienteTelefone.replace(/\D/g, '');
      if (digitosTel.length > 0 && digitosTel.length < 8) {
        erros.clienteTelefone = 'Telefone inválido';
      }
    } else if (!form.contatoId) {
      erros.contatoId = 'Selecione o cliente';
    }
    if (!form.titulo.trim()) erros.titulo = 'Informe o nome do negócio';
    if (!form.origemNegocio) erros.origemNegocio = 'Informe a origem';
    if (form.origemNegocio === OrigemNegocio.VIA_PARCEIRO && !form.parceiroId) {
      erros.parceiroId = 'Selecione o parceiro';
    }
    if (
      form.origemNegocio === OrigemNegocio.VIA_PARCEIRO &&
      form.parceiro2Id &&
      form.parceiro2Id === form.parceiroId
    ) {
      erros.parceiro2Id = 'Os dois parceiros devem ser diferentes';
    }
    if (!form.responsavelId) erros.responsavelId = 'Informe o responsável';
  }
  if (temErros(erros)) return;
  salvando.value = true;
  try {
    const valor = parsearMoeda(form.valorEstimado) ?? undefined;
    const payload: Record<string, unknown> = {
      responsavelId: form.responsavelId,
      categoriaId: form.categoriaId,
      prioridade: form.prioridade as PrioridadeOportunidade,
      valorEstimado: Number.isFinite(valor) ? valor : undefined,
      descricao: form.descricao.trim() || undefined,
    };
    {
      payload.titulo = form.titulo.trim();
      payload.origemNegocio = form.origemNegocio;
      if (form.origemNegocio === OrigemNegocio.VIA_PARCEIRO) {
        payload.parceiroId = form.parceiroId;
        if (podeVerComissoes.value && form.rtNegocio !== '') {
          payload.rtNegocio = Number(String(form.rtNegocio).replace(',', '.'));
        }
        payload.parceiro2Id = form.parceiro2Id || null;
        if (form.parceiro2Id && podeVerComissoes.value && form.rtNegocio2 !== '') {
          payload.rtNegocio2 = Number(String(form.rtNegocio2).replace(',', '.'));
        }
      } else {
        payload.parceiroId = null;
        payload.parceiro2Id = null;
      }
      payload.obraCep = form.obraCep || null;
      payload.obraLogradouro = form.obraLogradouro || null;
      payload.obraNumero = form.obraNumero || null;
      payload.obraComplemento = form.obraComplemento || null;
      payload.obraBairro = form.obraBairro || null;
      payload.obraCidade = form.obraCidade || null;
      payload.obraUf = form.obraUf || null;
      if (form.clienteRapido) {
        payload.clienteMinimo = {
          nome: form.clienteNome,
          telefone: form.clienteTelefone,
          natureza: form.clienteNatureza,
        };
      } else {
        payload.contatoId = form.contatoId;
      }
    }
    const criado = await servicoOportunidades.criar(payload);
    sucesso('Negócio criado.');
    await queryClient.invalidateQueries({ queryKey: ['pipeline'] });
    await queryClient.invalidateQueries({ queryKey: ['oportunidades'] });
    await queryClient.invalidateQueries({ queryKey: ['contato'] });
    emit('salvo', criado);
    aberto.value = false;
    await router.push({ name: 'oportunidade-detalhe', params: { id: criado.id } });
  } catch (e) {
    notificarErro(e);
  } finally {
    salvando.value = false;
  }
}
</script>

<template>
  <Dialog
    v-model="aberto"
    titulo="Novo negócio"
    :descricao="'Código NEG gerado automaticamente. Sem orçamento, inicia em Novo contato.'"
    tamanho="lg"
  >
    <form class="space-y-4" @submit.prevent="salvar">
      <div class="space-y-1.5">
        <Label obrigatorio>Nome do negócio</Label>
        <Input v-model="form.titulo" :invalido="!!erros.titulo" placeholder="Cliente — Projeto" />
        <MensagemErro :mensagem="erros.titulo" />
      </div>

      <label v-if="auth.temModulo('clientes')" class="flex items-center gap-2 text-sm text-texto">
        <input v-model="form.clienteRapido" type="checkbox" class="rounded border-borda" />
        Cadastro mínimo de cliente agora
      </label>

      <div v-if="form.clienteRapido" class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-1.5">
          <Label obrigatorio>Nome</Label>
          <Input v-model="form.clienteNome" :invalido="!!erros.clienteNome" />
          <MensagemErro :mensagem="erros.clienteNome" />
        </div>
        <div class="space-y-1.5">
          <Label>Telefone</Label>
          <Input
            v-model="form.clienteTelefone"
            mascara="telefone"
            :invalido="!!erros.clienteTelefone"
          />
          <MensagemErro :mensagem="erros.clienteTelefone" />
        </div>
        <div class="space-y-1.5">
          <Label>Tipo</Label>
          <Select
            v-model="form.clienteNatureza"
            :opcoes="[
              { valor: 'PF', rotulo: 'Pessoa física' },
              { valor: 'PJ', rotulo: 'Pessoa jurídica' },
            ]"
          />
        </div>
      </div>
      <div v-else class="space-y-1.5">
        <Label obrigatorio>Cliente</Label>
        <SeletorContato v-model="form.contatoId" :invalido="!!erros.contatoId" />
        <MensagemErro :mensagem="erros.contatoId" />
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <div v-if="auth.temModulo('parceiros')" class="space-y-1.5">
          <Label obrigatorio>Origem</Label>
          <Select
            v-model="form.origemNegocio"
            :opcoes="opcoesOrigem"
            :invalido="!!erros.origemNegocio"
          />
          <MensagemErro :mensagem="erros.origemNegocio" />
        </div>
        <div class="space-y-1.5">
          <Label obrigatorio>Responsável</Label>
          <SeletorUsuario v-model="form.responsavelId" :invalido="!!erros.responsavelId" />
          <MensagemErro :mensagem="erros.responsavelId" />
        </div>
      </div>

      <div
        v-if="auth.temModulo('parceiros') && form.origemNegocio === 'VIA_PARCEIRO'"
        class="space-y-3"
      >
        <div class="space-y-1.5">
          <Label obrigatorio>Parceiro</Label>
          <div class="flex gap-2">
            <div class="min-w-0 flex-1">
              <SeletorContato
                v-model="form.parceiroId"
                somente-parceiros
                :invalido="!!erros.parceiroId"
                @selecionado="onParceiro"
              />
            </div>
            <div v-if="podeVerComissoes" class="w-20 shrink-0">
              <Input v-model="form.rtNegocio" placeholder="RT %" class="text-center" title="RT %" />
            </div>
          </div>
          <MensagemErro :mensagem="erros.parceiroId" />
        </div>
        <div class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <Label>Segundo parceiro</Label>
            <button
              v-if="form.parceiro2Id"
              type="button"
              class="text-xs text-texto-secundario hover:text-texto"
              @click="
                form.parceiro2Id = null;
                form.rtNegocio2 = '';
              "
            >
              Remover
            </button>
          </div>
          <div class="flex gap-2">
            <div class="min-w-0 flex-1">
              <SeletorContato
                v-model="form.parceiro2Id"
                somente-parceiros
                :invalido="!!erros.parceiro2Id"
                placeholder="Opcional…"
                @selecionado="onParceiro2"
              />
            </div>
            <div v-if="podeVerComissoes && form.parceiro2Id" class="w-20 shrink-0">
              <Input
                v-model="form.rtNegocio2"
                placeholder="RT %"
                class="text-center"
                title="RT %"
              />
            </div>
          </div>
          <MensagemErro :mensagem="erros.parceiro2Id" />
        </div>
      </div>

      <div class="space-y-3 border-t border-borda pt-4">
        <div class="flex items-center justify-between gap-2">
          <p class="text-sm font-medium text-texto">Endereço da obra</p>
          <Button
            type="button"
            variante="secundario"
            :disabled="!form.contatoId"
            @click="copiarEnderecoCliente"
          >
            Copiar do cliente
          </Button>
        </div>
        <div class="grid gap-3 sm:grid-cols-6">
          <div class="space-y-1 sm:col-span-2">
            <Label>CEP</Label>
            <Input v-model="form.obraCep" mascara="cep" :disabled="buscandoCep" />
            <p v-if="buscandoCep" class="text-[11px] text-texto-secundario">Buscando endereço…</p>
          </div>
          <div class="space-y-1 sm:col-span-4">
            <Label>Rua</Label>
            <Input v-model="form.obraLogradouro" />
          </div>
          <div class="space-y-1 sm:col-span-2">
            <Label>Número</Label>
            <Input v-model="form.obraNumero" />
          </div>
          <div class="space-y-1 sm:col-span-4">
            <Label>Complemento</Label>
            <Input v-model="form.obraComplemento" />
          </div>
          <div class="space-y-1 sm:col-span-2">
            <Label>Bairro</Label>
            <Input v-model="form.obraBairro" />
          </div>
          <div class="space-y-1 sm:col-span-3">
            <Label>Cidade</Label>
            <Input v-model="form.obraCidade" />
          </div>
          <div class="space-y-1 sm:col-span-1">
            <Label>UF</Label>
            <Input v-model="form.obraUf" mascara="uf" placeholder="UF" />
          </div>
        </div>
      </div>

      <div class="space-y-1.5">
        <Label>Valor estimado</Label>
        <Input v-model="form.valorEstimado" mascara="moeda" placeholder="0,00" />
      </div>
      <div class="space-y-1.5">
        <Label>Observações</Label>
        <Textarea v-model="form.descricao" :rows="3" placeholder="Contexto do negócio…" />
      </div>
    </form>

    <template #rodape>
      <Button variante="secundario" @click="aberto = false">Cancelar</Button>
      <Button :carregando="salvando" @click="salvar">Criar negócio</Button>
    </template>
  </Dialog>
</template>
