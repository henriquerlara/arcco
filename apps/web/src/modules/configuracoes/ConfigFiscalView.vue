<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query';
import { ExternalLink } from 'lucide-vue-next';
import CabecalhoPagina from '@/components/layout/CabecalhoPagina.vue';
import NavConfiguracoes from './NavConfiguracoes.vue';
import Card from '@/components/ui/Card.vue';
import CardHeader from '@/components/ui/CardHeader.vue';
import CardTitle from '@/components/ui/CardTitle.vue';
import CardContent from '@/components/ui/CardContent.vue';
import Badge from '@/components/ui/Badge.vue';
import Skeleton from '@/components/compartilhados/Skeleton.vue';
import AjudaTermo from '@/components/ui/AjudaTermo.vue';
import { servicoNotasFiscais } from '@/services';
import { rotuloParametroFiscal } from '@/composables/rotulos-fiscais';
const { data, isLoading, isError } = useQuery({
  queryKey: ['focus-nfe-status'],
  queryFn: () => servicoNotasFiscais.statusIntegracao(),
});
const { data: homolog } = useQuery({
  queryKey: ['fiscal', 'status-homologacao'],
  queryFn: () => servicoNotasFiscais.statusHomologacao(),
  enabled: true,
  retry: false,
});
</script>

<template>
  <div class="space-y-6">
    <CabecalhoPagina
      titulo="Nota fiscal"
      descricao="Integração Focus NFe para emissão de NF-e a partir dos pedidos."
    />
    <NavConfiguracoes />

    <Card>
      <CardHeader>
        <CardTitle class="inline-flex items-center gap-1.5">
          <AjudaTermo termo="focus_nfe">Focus NFe</AjudaTermo>
        </CardTitle>
      </CardHeader>
      <CardContent class="space-y-4 text-sm">
        <template v-if="isLoading">
          <Skeleton class="h-4 w-48" />
          <Skeleton class="h-4 w-64" /> </template
        ><template v-else-if="isError">
          <p class="text-erro">Não foi possível consultar o status da integração.</p> </template
        ><template v-else-if="data">
          <div class="flex flex-wrap items-center gap-2">
            <Badge :variante="data.configurado ? 'sucesso' : 'alerta'">
              {{
                data.modo === 'mock' ? 'Demonstração — sem emissão real' : 'Integração configurada'
              }}
            </Badge>
            <Badge v-if="data.modo !== 'mock'" variante="neutro">
              Ambiente: {{ data.ambiente === 'producao' ? 'produção' : 'homologação' }}
            </Badge>
            <Badge v-if="homolog" :variante="homolog.p3Completo ? 'sucesso' : 'alerta'">
              Dados fiscais: {{ homolog.p3Completo ? 'completos' : 'pendentes' }}
            </Badge>
          </div>
          <p class="text-texto-secundario">
            {{
              data.modo === 'mock'
                ? 'Integração não configurada no servidor. As ações são demonstrações, sem emissão na Sefaz ou envio de e-mail. Solicite a configuração ao administrador.'
                : 'Integração configurada. Confira os dados fiscais e o ambiente antes de emitir.'
            }}
          </p>

          <div
            class="space-y-1 rounded border border-borda bg-superficie p-3"
            data-testid="certificado-a1"
          >
            <p class="font-medium text-texto">Certificado digital A1</p>
            <p class="text-texto-secundario">
              O certificado A1 e a senha são gerenciados no painel da Focus NFe. Solicite ao
              administrador a configuração da integração no servidor.
            </p>
          </div>

          <div v-if="homolog" class="space-y-1 text-texto-secundario">
            <p>
              Emissão real:
              <strong class="text-texto">
                {{ homolog.emissaoRealHabilitada ? 'habilitada' : 'bloqueada' }}
              </strong>
              · Carta de correção:
              {{ homolog.cartaCorrecaoReal ? 'Focus' : 'somente demonstração' }} · E-mail DANFE/XML:
              {{ homolog.emailDanfeReal ? 'Focus' : 'somente demonstração' }}
            </p>
            <p v-if="homolog.p3Faltando.length" class="text-xs">
              Confirme com o contador em Parâmetros → Dados fiscais:
              <span class="text-texto">{{
                homolog.p3Faltando.map(rotuloParametroFiscal).join(', ')
              }}</span>
            </p>
            <p class="text-xs">
              A emissão em produção depende da integração configurada e dos dados fiscais validados
              pelo contador. Homologação é um ambiente de testes da Sefaz, diferente da demonstração
              local.
            </p>
          </div>

          <ul class="list-disc space-y-1 pl-5 text-texto-secundario">
            <li>
              Solicite ao administrador a configuração da integração e a confirmação do ambiente de
              emissão.
            </li>
            <li>Cadastre CNPJ/IE da empresa e endereço fiscal em Empresa.</li>
            <li>Cadastre CPF/CNPJ no cliente. NCM pode vir da NF-e de entrada.</li>
            <li>
              Emita pelo pedido no detalhe do negócio ou acesse Fiscal → Pendentes de emissão.
            </li>
          </ul>
          <a
            href="https://focusnfe.com.br/doc/"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1.5 text-sm font-medium text-carvao underline-offset-2 hover:underline"
          >
            Documentação Focus NFe
            <ExternalLink class="size-3.5" />
          </a>
        </template>
      </CardContent>
    </Card>
  </div>
</template>
