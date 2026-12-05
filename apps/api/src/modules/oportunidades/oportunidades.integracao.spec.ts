import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import {
  ChaveEtapaSistema,
  NaturezaPessoa,
  OrigemNegocio,
  PerfilUsuario,
  PrioridadeOportunidade,
  TipoContato,
  TipoParceiro,
} from '@arcco/contratos';
import { PrismaClient as PlatformClient } from '../../database/generated/platform';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { CamposPersonalizadosService } from '../campos-personalizados/campos-personalizados.service';
import { ContatosService } from '../contatos/contatos.service';
import { EventosService } from '../eventos/eventos.service';
import { PermissoesService } from '../permissoes/permissoes.service';
import { ProdutosService } from '../produtos/produtos.service';
import { OportunidadesService } from './oportunidades.service';
const ATIVO = process.env.TESTE_NEGOCIO === '1' || process.env.TESTE_PRODUTO === '1';
const operacional = new PrismaClient();
const platform = new PlatformClient();
const sufixo = randomUUID().slice(0, 8);
const empresas: string[] = [];
describe.skipIf(!ATIVO)('no banco', () => {
  const auditoria = new AuditoriaService(platform as never);
  const permissoes = new PermissoesService(platform as never, auditoria);
  const campos = new CamposPersonalizadosService(operacional as never);
  const contatos = new ContatosService(operacional as never, platform as never, campos, permissoes);
  const eventos = new EventosService(operacional as never);
  const produtos = {/* não usado nestes testes */} as unknown as ProdutosService;
  const negocios = new OportunidadesService(
    operacional as never,
    platform as never,
    campos,
    eventos,
    produtos,
    permissoes,
    contatos,
  );
  let empresaPrincipalId = '';
  let empresaSecundariaId = '';
  let usuarioId = '';
  let clienteId = '';
  let parceiroId = '';
  beforeAll(async () => {
    const comercial = await platform.empresa.create({
      data: {
        nome: `NEG11 ${sufixo}`,
        segmento: 'OUTRO',
        configuracoes: { onboardingConcluido: true },
        modulos: {
          core: true,
          agenda: true,
          clientes: true,
          parceiros: true,
          estoque: true,
          fiscal: true,
          whatsapp: true,
          config_avancada: true,
        },
      },
    });
    const padrao = await platform.empresa.create({
      data: {
        nome: `NEG11P ${sufixo}`,
        segmento: 'OUTRO',
        configuracoes: { onboardingConcluido: true },
        modulos: {
          core: true,
          agenda: true,
          clientes: true,
          parceiros: true,
          estoque: true,
          fiscal: true,
          whatsapp: true,
          config_avancada: true,
        },
      },
    });
    empresas.push(comercial.id, padrao.id);
    empresaPrincipalId = comercial.id;
    empresaSecundariaId = padrao.id;
    const user = await platform.usuario.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: `User ${sufixo}`,
        email: `neg11-${sufixo}@teste.local`,
        senhaHash: 'x',
        perfil: PerfilUsuario.PROPRIETARIO,
        concessoes: { create: { empresaId: empresaPrincipalId, chave: 'ABA_NEGOCIOS' } },
      },
    });
    usuarioId = user.id;
    for (const empresaId of [empresaPrincipalId, empresaSecundariaId]) {
      const existe = await operacional.etapaFunil.findFirst({
        where: { empresaId, chaveSistema: ChaveEtapaSistema.NOVO_CONTATO },
      });
      if (!existe) {
        await operacional.etapaFunil.create({
          data: {
            empresaId,
            nome: 'Novo contato',
            ordem: 1,
            tipo: 'ABERTA',
            chaveSistema: ChaveEtapaSistema.NOVO_CONTATO,
            ativo: true,
          },
        });
      }
    }
    const cliente = await contatos.criar(empresaPrincipalId, {
      nome: `Cliente ${sufixo}`,
      telefone: '11970001001',
      natureza: NaturezaPessoa.PF,
      tipo: TipoContato.OUTRO,
      dadosPersonalizados: {},
      cidade: 'Campinas',
      logradouro: 'Rua Cliente',
      numero: '10',
    });
    clienteId = cliente.id as string;
    const parceiro = await contatos.criar(empresaPrincipalId, {
      nome: `Parceiro ${sufixo}`,
      telefone: '11970001002',
      natureza: NaturezaPessoa.PJ,
      tipo: TipoContato.EMPRESA,
      ehParceiro: true,
      tipoParceiro: TipoParceiro.ARQUITETO_DESIGNER,
      rtPadrao: 10,
      dadosPersonalizados: {},
    });
    parceiroId = parceiro.id as string;
  }, 120000);
  // Cleanup multi-tabela no mesmo Postgres compartilhado; 10s (hookTimeout padrão) estoura sob carga.
  afterAll(async () => {
    for (const empresaId of empresas) {
      await operacional.arquivo.deleteMany({ where: { empresaId } });
      await operacional.historicoEtapaOportunidade.deleteMany({ where: { empresaId } });
      await operacional.eventoOportunidade.deleteMany({ where: { empresaId } });
      await operacional.oportunidade.deleteMany({ where: { empresaId } });
      await operacional.contato.deleteMany({ where: { empresaId } });
      await operacional.etapaFunil.deleteMany({ where: { empresaId } });
      await platform.usuario.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await platform.empresa.delete({ where: { id: empresaId } }).catch(() => undefined);
    }
    await operacional.$disconnect();
    await platform.$disconnect();
  }, 120000);
  it('cria NEG direto e via parceiro; etapa Novo contato; endereço separado', async () => {
    const direto = await negocios.criar(
      empresaPrincipalId,
      {
        contatoId: clienteId,
        titulo: `Cliente ${sufixo} — Projeto`,
        origemNegocio: OrigemNegocio.CLIENTE_DIRETO,
        responsavelId: usuarioId,
        prioridade: PrioridadeOportunidade.MEDIA,
        obraCidade: 'Santos',
        obraLogradouro: 'Av Obra',
        dadosPersonalizados: {},
      },
      { usuarioId },
    );
    expect(direto.codigo).toMatch(/^NEG-\d{4}$/);
    expect(direto.etapa?.chaveSistema ?? direto.etapaId).toBeTruthy();
    const detalhe = await negocios.obter(empresaPrincipalId, direto.id as string);
    expect(detalhe.etapa?.chaveSistema).toBe(ChaveEtapaSistema.NOVO_CONTATO);
    expect(detalhe.obraCidade).toBe('Santos');
    expect(detalhe.contato?.cidade).toBe('Campinas');
    const via = await negocios.criar(
      empresaPrincipalId,
      {
        contatoId: clienteId,
        titulo: `Via ${sufixo}`,
        origemNegocio: OrigemNegocio.VIA_PARCEIRO,
        parceiroId,
        responsavelId: usuarioId,
        prioridade: PrioridadeOportunidade.MEDIA,
        dadosPersonalizados: {},
      },
      { usuarioId },
    );
    expect(via.parceiroId).toBe(parceiroId);
    expect(via.rtNegocio).toBe(10);
    await contatos.atualizar(empresaPrincipalId, parceiroId, { rtPadrao: 15 });
    const intacto = await negocios.obter(empresaPrincipalId, via.id as string);
    expect(intacto.rtNegocio).toBe(10);
  });
  it('concorrência gera códigos NEG distintos em todas as empresas', async () => {
    const [a, b] = await Promise.all([
      negocios.criar(
        empresaPrincipalId,
        {
          contatoId: clienteId,
          titulo: `Conc A ${sufixo}`,
          origemNegocio: OrigemNegocio.CLIENTE_DIRETO,
          responsavelId: usuarioId,
          prioridade: PrioridadeOportunidade.MEDIA,
          dadosPersonalizados: {},
        },
        { usuarioId },
      ),
      negocios.criar(
        empresaPrincipalId,
        {
          contatoId: clienteId,
          titulo: `Conc B ${sufixo}`,
          origemNegocio: OrigemNegocio.CLIENTE_DIRETO,
          responsavelId: usuarioId,
          prioridade: PrioridadeOportunidade.MEDIA,
          dadosPersonalizados: {},
        },
        { usuarioId },
      ),
    ]);
    expect(a.codigo).not.toBe(b.codigo);
    expect(a.codigo).toMatch(/^NEG-/);
    expect(b.codigo).toMatch(/^NEG-/);
    const userPadrao = await platform.usuario.create({
      data: {
        empresaId: empresaSecundariaId,
        nome: `Pad ${sufixo}`,
        email: `neg11p-${sufixo}@teste.local`,
        senhaHash: 'x',
        perfil: PerfilUsuario.PROPRIETARIO,
        concessoes: { create: { empresaId: empresaSecundariaId, chave: 'ABA_NEGOCIOS' } },
      },
    });
    const contatoPadrao = await contatos.criar(empresaSecundariaId, {
      nome: `Outra empresa ${sufixo}`,
      natureza: NaturezaPessoa.PF,
      telefone: '11970001999',
      tipo: TipoContato.OUTRO,
      dadosPersonalizados: {},
    });
    const op = await negocios.criar(
      empresaSecundariaId,
      {
        contatoId: contatoPadrao.id as string,
        origemNegocio: OrigemNegocio.CLIENTE_DIRETO,
        responsavelId: userPadrao.id,
        titulo: 'Outra empresa — Projeto',
        prioridade: PrioridadeOportunidade.MEDIA,
        dadosPersonalizados: {},
      },
      { usuarioId: userPadrao.id },
    );
    expect(op.codigo).toMatch(/^NEG-/);
    expect(op.titulo).toBe('Outra empresa — Projeto');
  });
});
