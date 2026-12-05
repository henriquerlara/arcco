import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import {
  NaturezaPessoa,
  OrigemNegocio,
  PerfilUsuario,
  PrioridadeOportunidade,
  StatusOrcamento,
  TipoAtividade,
  TipoContato,
  TipoParceiro,
  tituloFollowUpOrc,
} from '@arcco/contratos';
import { PrismaClient as PlatformClient } from '../../database/generated/platform';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { CamposPersonalizadosService } from '../campos-personalizados/campos-personalizados.service';
import { ContatosService } from '../contatos/contatos.service';
import { EventosService } from '../eventos/eventos.service';
import { PermissoesService } from '../permissoes/permissoes.service';
import { ProdutosService } from '../produtos/produtos.service';
import { OportunidadesService } from '../oportunidades/oportunidades.service';
import { OrcamentosService } from '../orcamentos/orcamentos.service';
import { AtividadesService } from './atividades.service';
import { FollowUpsService } from './follow-ups.service';
const ATIVO =
  process.env.TESTE_FOLLOWUP === '1' ||
  process.env.TESTE_ENTREGA === '1' ||
  process.env.TESTE_KANBAN === '1';
const operacional = new PrismaClient();
const platform = new PlatformClient();
const sufixo = randomUUID().slice(0, 8);
const empresas: string[] = [];
describe.skipIf(!ATIVO)('Follow-up e sininho', () => {
  const auditoria = new AuditoriaService(platform as never);
  const permissoes = new PermissoesService(platform as never, auditoria);
  const campos = new CamposPersonalizadosService(operacional as never);
  const contatos = new ContatosService(operacional as never, platform as never, campos, permissoes);
  const eventos = new EventosService(operacional as never);
  const produtos = new ProdutosService(operacional as never, auditoria, permissoes);
  const negocios = new OportunidadesService(
    operacional as never,
    platform as never,
    campos,
    eventos,
    produtos,
    permissoes,
    contatos,
  );
  const orcamentos = new OrcamentosService(
    operacional as never,
    platform as never,
    { enviar: async () => ({ id: 'arq' }) } as never,
    produtos,
    permissoes,
    {} as never,
  );
  const atividades = new AtividadesService(operacional as never, eventos, permissoes);
  const followUps = new FollowUpsService(operacional as never, platform as never, eventos);
  let empresaPrincipalId = '';
  let empresaSecundariaId = '';
  let usuarioId = '';
  let clienteId = '';
  let parceiroId = '';
  beforeAll(async () => {
    const comercial = await platform.empresa.create({
      data: {
        nome: `FU21 ${sufixo}`,
        segmento: 'OUTRO',
        configuracoes: {
          onboardingConcluido: true,
          diasOrcamentoSemMovimentacao: 7,
        },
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
        nome: `FU21P ${sufixo}`,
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
        email: `fu21-${sufixo}@teste.local`,
        senhaHash: 'x',
        perfil: PerfilUsuario.PROPRIETARIO,
        concessoes: { create: { empresaId: empresaPrincipalId, chave: 'ABA_NEGOCIOS' } },
      },
    });
    usuarioId = user.id;
    for (const empresaId of [empresaPrincipalId, empresaSecundariaId]) {
      const existe = await operacional.etapaFunil.findFirst({
        where: { empresaId, chaveSistema: 'NOVO_CONTATO' },
      });
      if (!existe) {
        await operacional.etapaFunil.create({
          data: {
            empresaId,
            nome: 'Novo contato',
            ordem: 1,
            tipo: 'ABERTA',
            chaveSistema: 'NOVO_CONTATO',
            ativo: true,
          },
        });
      }
      if (empresaId === empresaSecundariaId) {
        await operacional.etapaFunil
          .create({
            data: {
              empresaId,
              nome: 'Qualificação',
              ordem: 2,
              tipo: 'ABERTA',
              chaveSistema: 'QUALIFICACAO',
              ativo: true,
            },
          })
          .catch(() => undefined);
      }
    }
    const cli = await contatos.criar(empresaPrincipalId, {
      nome: `Cliente ${sufixo}`,
      telefone: '11977770001',
      natureza: NaturezaPessoa.PF,
      tipo: TipoContato.OUTRO,
      dadosPersonalizados: {},
    });
    clienteId = cli.id as string;
    const par = await contatos.criar(empresaPrincipalId, {
      nome: `Parceiro ${sufixo}`,
      telefone: '11977770002',
      natureza: NaturezaPessoa.PF,
      tipo: TipoContato.OUTRO,
      ehParceiro: true,
      tipoParceiro: TipoParceiro.ARQUITETO,
      rtPadrao: 10,
      dadosPersonalizados: {},
    });
    parceiroId = par.id as string;
  }, 60000);
  afterAll(async () => {
    for (const empresaId of empresas) {
      await operacional.atividade.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.eventoOportunidade
        .deleteMany({ where: { empresaId } })
        .catch(() => undefined);
      await operacional.historicoEtapaOportunidade
        .deleteMany({ where: { empresaId } })
        .catch(() => undefined);
      await operacional.itemOrcamento
        .deleteMany({ where: { orcamento: { empresaId } } })
        .catch(() => undefined);
      await operacional.orcamento.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.oportunidade.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.contato.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.etapaFunil.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await platform.usuario.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await platform.empresa.delete({ where: { id: empresaId } }).catch(() => undefined);
    }
    await operacional.$disconnect();
    await platform.$disconnect();
  }, 60000);
  async function negocioComOrcEnviado(diasAtras: number, relogio = new Date()) {
    const neg = await negocios.criar(
      empresaPrincipalId,
      {
        contatoId: clienteId,
        origemNegocio: OrigemNegocio.VIA_PARCEIRO,
        parceiroId,
        responsavelId: usuarioId,
        prioridade: PrioridadeOportunidade.MEDIA,
        titulo: `FU ${sufixo} ${diasAtras}`,
      },
      { usuarioId },
    );
    const orc = await orcamentos.criar(empresaPrincipalId, usuarioId, {
      oportunidadeId: neg.id,
      itens: [{ nome: 'Item', quantidade: 1, precoUnitario: 10, unidade: 'un', precoManual: true }],
    });
    await orcamentos.marcarEnviado(empresaPrincipalId, orc.id);
    const enviadoEm = new Date(relogio.getTime() - diasAtras * 86400000);
    await operacional.orcamento.update({
      where: { id: orc.id },
      data: { enviadoEm, status: StatusOrcamento.ENVIADO },
    });
    return { neg, orc };
  }
  it('1+2+3: antes/limite/após 7 dias e prazo config', async () => {
    const agora = new Date('2026-10-27T15:00:00.000Z');
    await negocioComOrcEnviado(6, agora);
    let r = await followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId, agora);
    const antes = await operacional.atividade.count({
      where: {
        empresaId: empresaPrincipalId,
        titulo: { startsWith: 'Follow-up ORC' },
        concluida: false,
      },
    });
    expect(antes).toBe(0);
    const { neg } = await negocioComOrcEnviado(7, agora);
    r = await followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId, agora);
    expect(r.criados).toBeGreaterThanOrEqual(1);
    expect(r.dias).toBe(7);
    const fu = await operacional.atividade.findFirst({
      where: {
        empresaId: empresaPrincipalId,
        oportunidadeId: neg.id,
        tipo: TipoAtividade.FOLLOW_UP,
        concluida: false,
      },
    });
    expect(fu?.titulo).toContain(tituloFollowUpOrc(neg.codigo).slice(0, 12));
    // Após o limite (8 dias)
    const { neg: n8 } = await negocioComOrcEnviado(8, agora);
    r = await followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId, agora);
    expect(
      await operacional.atividade.findFirst({
        where: { empresaId: empresaPrincipalId, oportunidadeId: n8.id, concluida: false },
      }),
    ).toBeTruthy();
    await platform.empresa.update({
      where: { id: empresaPrincipalId },
      data: {
        configuracoes: {
          onboardingConcluido: true,
          diasOrcamentoSemMovimentacao: 3,
        },
      },
    });
    const { neg: n3 } = await negocioComOrcEnviado(3, agora);
    r = await followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId, agora);
    expect(
      await operacional.atividade.findFirst({
        where: { empresaId: empresaPrincipalId, oportunidadeId: n3.id, concluida: false },
      }),
    ).toBeTruthy();
    await platform.empresa.update({
      where: { id: empresaPrincipalId },
      data: {
        configuracoes: {
          onboardingConcluido: true,
          diasOrcamentoSemMovimentacao: 7,
        },
      },
    });
  }, 90000);
  it('4+5: convertidos/recusados/perdidos e vários ORC sem duplicar', async () => {
    const { neg, orc } = await negocioComOrcEnviado(10);
    const orc2 = await orcamentos.criar(empresaPrincipalId, usuarioId, {
      oportunidadeId: neg.id,
      itens: [{ nome: 'B', quantidade: 1, precoUnitario: 5, unidade: 'un', precoManual: true }],
    });
    await orcamentos.marcarEnviado(empresaPrincipalId, orc2.id);
    await operacional.orcamento.update({
      where: { id: orc2.id },
      data: {
        status: StatusOrcamento.ENVIADO,
        enviadoEm: new Date(Date.now() - 10 * 86400000),
      },
    });
    const r1 = await followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId);
    const r2 = await followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId);
    expect(r2.criados).toBe(0);
    const pendentes = await operacional.atividade.count({
      where: {
        empresaId: empresaPrincipalId,
        oportunidadeId: neg.id,
        tipo: TipoAtividade.FOLLOW_UP,
        concluida: false,
      },
    });
    expect(pendentes).toBe(1);
    await operacional.orcamento.update({
      where: { id: orc.id },
      data: { status: StatusOrcamento.CONVERTIDO },
    });
    await operacional.orcamento.update({
      where: { id: orc2.id },
      data: { status: StatusOrcamento.RECUSADO },
    });
    // limpa pendente e não deve recriar (sem ENVIADO)
    await operacional.atividade.updateMany({
      where: { oportunidadeId: neg.id, concluida: false },
      data: { concluida: true, concluidaEm: new Date(), resultadoConclusao: 'limpo' },
    });
    const r3 = await followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId);
    expect(
      await operacional.atividade.count({
        where: {
          oportunidadeId: neg.id,
          concluida: false,
          titulo: { startsWith: 'Follow-up ORC' },
        },
      }),
    ).toBe(0);
    void r1;
    void r3;
    const { neg: perd } = await negocioComOrcEnviado(10);
    await operacional.oportunidade.update({
      where: { id: perd.id },
      data: { fechadaEm: new Date() },
    });
    await followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId);
    expect(
      await operacional.atividade.count({
        where: {
          oportunidadeId: perd.id,
          concluida: false,
          titulo: { startsWith: 'Follow-up ORC' },
        },
      }),
    ).toBe(0);
  }, 90000);
  it('6+7+8: concorrência, conclusão com resultado, sem recriação imediata', async () => {
    const { neg } = await negocioComOrcEnviado(8);
    const [a, b] = await Promise.all([
      followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId),
      followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId),
    ]);
    expect((a.criados ?? 0) + (b.criados ?? 0)).toBeLessThanOrEqual(1);
    const fu = await operacional.atividade.findFirstOrThrow({
      where: { oportunidadeId: neg.id, concluida: false, tipo: TipoAtividade.FOLLOW_UP },
    });
    const conc = await atividades.concluirFollowUp(
      empresaPrincipalId,
      fu.id,
      { resultado: 'Cliente pediu nova visita' },
      usuarioId,
    );
    expect(conc.resultadoConclusao).toBe('Cliente pediu nova visita');
    const dup = await atividades.concluirFollowUp(
      empresaPrincipalId,
      fu.id,
      { resultado: 'outro' },
      usuarioId,
    );
    expect(
      (
        dup as {
          idempotente?: boolean;
        }
      ).idempotente,
    ).toBe(true);
    expect(dup.resultadoConclusao).toBe('Cliente pediu nova visita');
    const ev = await operacional.eventoOportunidade.findFirst({
      where: {
        oportunidadeId: neg.id,
        descricao: 'Cliente pediu nova visita',
      },
    });
    expect(ev).toBeTruthy();
    const r = await followUps.garantirFollowUpsOrcamentoComercial(empresaPrincipalId);
    expect(r.criados).toBe(0);
  }, 90000);
  it('9+10+11: sininho e acompanhamento de orçamentos sem misturar empresas', async () => {
    const resumo = await atividades.resumoAgenda(empresaPrincipalId, {
      id: usuarioId,
      perfil: PerfilUsuario.PROPRIETARIO,
    });
    expect(resumo).toHaveProperty('doDia');
    expect(resumo).toHaveProperty('atrasadas');
    expect(resumo).toHaveProperty('itens');
    // Legado: cria negócio parado na segunda empresa
    const etapa = await operacional.etapaFunil.findFirstOrThrow({
      where: { empresaId: empresaSecundariaId, ativo: true },
    });
    const userPad = await platform.usuario.create({
      data: {
        empresaId: empresaSecundariaId,
        nome: `Pad ${sufixo}`,
        email: `fu21p-${sufixo}@teste.local`,
        senhaHash: 'x',
        perfil: PerfilUsuario.PROPRIETARIO,
        concessoes: { create: { empresaId: empresaSecundariaId, chave: 'ABA_NEGOCIOS' } },
      },
    });
    const cliPad = await operacional.contato.create({
      data: {
        empresaId: empresaSecundariaId,
        nome: 'Cli pad',
        telefone: '11966660001',
        telefoneNormalizado: `1196666${sufixo.slice(0, 4)}`,
        tipo: 'OUTRO',
      },
    });
    const oppPad = await operacional.oportunidade.create({
      data: {
        empresaId: empresaSecundariaId,
        codigo: `OP-${sufixo.slice(0, 4)}`,
        titulo: 'Parado',
        contatoId: cliPad.id,
        etapaId: etapa.id,
        responsavelId: userPad.id,
        atualizadoEm: new Date(Date.now() - 10 * 86400000),
      },
    });
    await operacional.orcamento.create({
      data: {
        empresaId: empresaSecundariaId,
        oportunidadeId: oppPad.id,
        numero: `ORC-FU-${sufixo}`,
        versao: 1,
        status: StatusOrcamento.ENVIADO,
        total: 10,
        subtotal: 10,
        enviadoEm: new Date(Date.now() - 10 * 86400000),
      },
    });
    // forçar atualizadoEm antigo (updatedAt)
    await operacional.$executeRaw`
      UPDATE oportunidades SET "atualizadoEm" = NOW() - INTERVAL '10 days' WHERE id = ${oppPad.id}::uuid
    `;
    await followUps.garantirParaEmpresa(empresaSecundariaId);
    const legado = await operacional.atividade.findFirst({
      where: {
        empresaId: empresaSecundariaId,
        oportunidadeId: oppPad.id,
        concluida: false,
      },
    });
    expect(legado).toBeTruthy();
    await followUps.garantirParaEmpresa(empresaPrincipalId);
    const legadoNaEco = await operacional.atividade.count({
      where: {
        empresaId: empresaPrincipalId,
        oportunidadeId: oppPad.id,
      },
    });
    expect(legadoNaEco).toBe(0);
  }, 90000);
});
