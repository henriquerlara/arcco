import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import {
  ChaveEtapaSistema,
  FaseKanbanPedido,
  ModeloPagamentoPedido,
  NaturezaPessoa,
  OrigemNegocio,
  PerfilUsuario,
  PrioridadeOportunidade,
  StatusOrcamento,
  StatusPedido,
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
import { OrcamentosService } from '../orcamentos/orcamentos.service';
import { PedidosService } from '../pedidos/pedidos.service';
import { AppError } from '../../common/erros/erros';
import { OportunidadesService } from './oportunidades.service';
const ATIVO =
  process.env.TESTE_KANBAN === '1' ||
  process.env.TESTE_CONV === '1' ||
  process.env.TESTE_PEDIDO === '1';
const operacional = new PrismaClient();
const platform = new PlatformClient();
const sufixo = randomUUID().slice(0, 8);
const empresas: string[] = [];
describe.skipIf(!ATIVO)('Kanban', () => {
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
  const pedidos = new PedidosService(operacional as never, permissoes, produtos, auditoria);
  let empresaPrincipalId = '';
  let empresaSecundariaId = '';
  let usuarioId = '';
  let clienteId = '';
  let parceiroId = '';
  let ator = { id: '', perfil: PerfilUsuario.PROPRIETARIO };
  beforeAll(async () => {
    const comercial = await platform.empresa.create({
      data: {
        nome: `KAN19 ${sufixo}`,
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
        nome: `KAN19P ${sufixo}`,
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
        email: `kan19-${sufixo}@teste.local`,
        senhaHash: 'x',
        perfil: PerfilUsuario.PROPRIETARIO,
        concessoes: { create: { empresaId: empresaPrincipalId, chave: 'ABA_NEGOCIOS' } },
      },
    });
    usuarioId = user.id;
    ator = { id: usuarioId, perfil: PerfilUsuario.PROPRIETARIO };
    for (const empresaId of [empresaPrincipalId, empresaSecundariaId]) {
      const etapas = [
        { nome: 'Novo contato', ordem: 1, tipo: 'ABERTA', chave: ChaveEtapaSistema.NOVO_CONTATO },
        { nome: 'Qualificação', ordem: 2, tipo: 'ABERTA', chave: ChaveEtapaSistema.QUALIFICACAO },
        { nome: 'Negociação', ordem: 3, tipo: 'ABERTA', chave: ChaveEtapaSistema.NEGOCIACAO },
        { nome: 'Fechado', ordem: 4, tipo: 'GANHA', chave: ChaveEtapaSistema.FECHADO },
        { nome: 'Perdido', ordem: 5, tipo: 'PERDIDA', chave: ChaveEtapaSistema.PERDIDO },
      ];
      for (const e of etapas) {
        const existe = await operacional.etapaFunil.findFirst({
          where: { empresaId, chaveSistema: e.chave },
        });
        if (!existe) {
          await operacional.etapaFunil.create({
            data: {
              empresaId,
              nome: e.nome,
              ordem: e.ordem,
              tipo: e.tipo as never,
              chaveSistema: e.chave,
              ativo: true,
            },
          });
        }
      }
    }
    const cli = await contatos.criar(empresaPrincipalId, {
      nome: `Cliente ${sufixo}`,
      telefone: '11999990001',
      natureza: NaturezaPessoa.PF,
      tipo: TipoContato.OUTRO,
      dadosPersonalizados: {},
    });
    clienteId = cli.id as string;
    const par = await contatos.criar(empresaPrincipalId, {
      nome: `Parceiro ${sufixo}`,
      telefone: '11999990002',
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
      await operacional.historicoFasePedido
        .deleteMany({ where: { empresaId } })
        .catch(() => undefined);
      await operacional.checklistItemPedido
        .deleteMany({ where: { empresaId } })
        .catch(() => undefined);
      await operacional.pagamentoPedido.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.comissaoPedido.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.itemSeparacaoPedido
        .deleteMany({ where: { pedido: { empresaId } } })
        .catch(() => undefined);
      await operacional.itemCompraPedido
        .deleteMany({ where: { pedido: { empresaId } } })
        .catch(() => undefined);
      await operacional.itemPedido
        .deleteMany({ where: { pedido: { empresaId } } })
        .catch(() => undefined);
      await operacional.pedido.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.itemOrcamento
        .deleteMany({ where: { orcamento: { empresaId } } })
        .catch(() => undefined);
      await operacional.orcamento.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.historicoEtapaOportunidade
        .deleteMany({ where: { empresaId } })
        .catch(() => undefined);
      await operacional.eventoOportunidade
        .deleteMany({ where: { empresaId } })
        .catch(() => undefined);
      await operacional.oportunidade.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.produto.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.contato.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.etapaFunil.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await operacional.movimentacaoEstoque
        .deleteMany({ where: { empresaId } })
        .catch(() => undefined);
      await platform.usuario.deleteMany({ where: { empresaId } }).catch(() => undefined);
      await platform.empresa.delete({ where: { id: empresaId } }).catch(() => undefined);
    }
    await operacional.$disconnect();
    await platform.$disconnect();
  }, 60000);
  async function criarNegocio() {
    return negocios.criar(
      empresaPrincipalId,
      {
        contatoId: clienteId,
        origemNegocio: OrigemNegocio.VIA_PARCEIRO,
        parceiroId,
        responsavelId: usuarioId,
        prioridade: PrioridadeOportunidade.MEDIA,
        titulo: `Obra ${sufixo}`,
      },
      { usuarioId },
    );
  }
  it('colunas iguais para todas as empresas', async () => {
    const principal = await negocios.kanban(empresaPrincipalId);
    expect(principal).toMatchObject({ modo: 'comercial' });
    expect(
      (
        principal as {
          preVenda: unknown[];
        }
      ).preVenda.map((c: { chave: string }) => c.chave),
    ).toEqual([
      ChaveEtapaSistema.NOVO_CONTATO,
      ChaveEtapaSistema.ORCAMENTO_EM_ABERTO,
      ChaveEtapaSistema.PERDIDO,
    ]);
    expect(
      (
        principal as {
          posVenda: unknown[];
        }
      ).posVenda.map((c: { chave: string }) => c.chave),
    ).toEqual([
      ChaveEtapaSistema.PEDIDO_CONFIRMADO,
      ChaveEtapaSistema.EM_SEPARACAO,
      ChaveEtapaSistema.PRONTO_ENTREGA,
      ChaveEtapaSistema.ENTREGUE,
      ChaveEtapaSistema.PEDIDO_FINALIZADO,
    ]);
    const legado = await negocios.kanban(empresaSecundariaId);
    expect(legado.modo).toBe('comercial');
    expect(legado.preVenda.map((c) => c.chave)).toEqual(principal.preVenda.map((c) => c.chave));
    expect(legado.posVenda.map((c) => c.chave)).toEqual(principal.posVenda.map((c) => c.chave));
  });
  it('2+3+4+5+6+7+8+9+10+11+12+13+15: fluxo kanban', async () => {
    const neg = await criarNegocio();
    let board = (await negocios.kanban(empresaPrincipalId)) as {
      preVenda: Array<{
        chave: string;
        cards: Array<{
          id: string;
        }>;
      }>;
      posVenda: Array<{
        chave: string;
        cards: Array<{
          id: string;
          numero?: string;
        }>;
      }>;
      etapasPre: Record<string, string>;
    };
    expect(
      board.preVenda
        .find((c) => c.chave === ChaveEtapaSistema.NOVO_CONTATO)
        ?.cards.some((c) => c.id === neg.id),
    ).toBe(true);
    const orc = await orcamentos.criar(empresaPrincipalId, usuarioId, {
      oportunidadeId: neg.id,
      itens: [{ nome: 'Item', quantidade: 1, precoUnitario: 100, unidade: 'un' }],
    });
    board = (await negocios.kanban(empresaPrincipalId)) as typeof board;
    expect(
      board.preVenda
        .find((c) => c.chave === ChaveEtapaSistema.ORCAMENTO_EM_ABERTO)
        ?.cards.some((c) => c.id === neg.id),
    ).toBe(true);
    const orc2 = await orcamentos.criar(empresaPrincipalId, usuarioId, {
      oportunidadeId: neg.id,
      itens: [{ nome: 'Item2', quantidade: 1, precoUnitario: 50, unidade: 'un' }],
    });
    const ped = await pedidos.converter(
      empresaPrincipalId,
      {
        orcamentoId: orc.id,
        modeloPagamento: ModeloPagamentoPedido.PIX_AVISTA,
        orcamentosSubstituirIds: [],
      },
      ator,
    );
    expect(ped.faseKanban).toBe(FaseKanbanPedido.PEDIDO_CONFIRMADO);
    board = (await negocios.kanban(empresaPrincipalId)) as typeof board;
    expect(
      board.preVenda
        .find((c) => c.chave === ChaveEtapaSistema.ORCAMENTO_EM_ABERTO)
        ?.cards.some((c) => c.id === neg.id),
    ).toBe(true);
    expect(
      board.posVenda
        .find((c) => c.chave === ChaveEtapaSistema.PEDIDO_CONFIRMADO)
        ?.cards.some((c) => c.id === ped.id),
    ).toBe(true);
    await operacional.orcamento.update({
      where: { id: orc2.id },
      data: { status: StatusOrcamento.RECUSADO, vigente: false },
    });
    board = (await negocios.kanban(empresaPrincipalId)) as typeof board;
    expect(
      board.preVenda
        .find((c) => c.chave === ChaveEtapaSistema.ORCAMENTO_EM_ABERTO)
        ?.cards.some((c) => c.id === neg.id),
    ).toBe(false);
    expect(
      board.preVenda
        .find((c) => c.chave === ChaveEtapaSistema.NOVO_CONTATO)
        ?.cards.some((c) => c.id === neg.id),
    ).toBe(false);
    const mov = await pedidos.moverKanban(
      empresaPrincipalId,
      ped.id,
      { faseKanban: FaseKanbanPedido.EM_SEPARACAO },
      ator,
    );
    expect(mov.faseKanban).toBe(FaseKanbanPedido.EM_SEPARACAO);
    const hist = await operacional.historicoFasePedido.findMany({
      where: { pedidoId: ped.id, empresaId: empresaPrincipalId },
      orderBy: { criadoEm: 'asc' },
    });
    expect(
      hist.some((h) => h.origem === 'MANUAL' && h.faseNova === FaseKanbanPedido.EM_SEPARACAO),
    ).toBe(true);
    expect(hist.some((h) => h.origem === 'CONVERSAO')).toBe(true);
    const movAntes = await operacional.movimentacaoEstoque.count({
      where: { empresaId: empresaPrincipalId },
    });
    // Avançar para Entregue sem entrega concluída → avisos
    let errAvisos: AppError | null = null;
    try {
      await pedidos.moverKanban(
        empresaPrincipalId,
        ped.id,
        { faseKanban: FaseKanbanPedido.ENTREGUE },
        ator,
      );
    } catch (e) {
      errAvisos = e as AppError;
    }
    expect(errAvisos?.codigo).toBe('AVISOS_KANBAN');
    expect(
      (
        errAvisos?.detalhes as {
          avisos: Array<{
            codigo: string;
          }>;
        }
      ).avisos.some((a) => a.codigo === 'ENTREGA_NAO_CONCLUIDA'),
    ).toBe(true);
    await pedidos.moverKanban(
      empresaPrincipalId,
      ped.id,
      { faseKanban: FaseKanbanPedido.ENTREGUE, confirmarAvisos: true },
      ator,
    );
    const movDepois = await operacional.movimentacaoEstoque.count({
      where: { empresaId: empresaPrincipalId },
    });
    expect(movDepois).toBe(movAntes);
    // Retrocesso exige confirmação
    await expect(
      pedidos.moverKanban(
        empresaPrincipalId,
        ped.id,
        { faseKanban: FaseKanbanPedido.PRONTO_ENTREGA },
        ator,
      ),
    ).rejects.toBeInstanceOf(AppError);
    const retro = await pedidos.moverKanban(
      empresaPrincipalId,
      ped.id,
      { faseKanban: FaseKanbanPedido.PRONTO_ENTREGA, permitirRetrocesso: true },
      ator,
    );
    expect(retro.faseKanban).toBe(FaseKanbanPedido.PRONTO_ENTREGA);
    expect(retro.status).toBe(StatusPedido.CONFIRMADO);
    const histRetro = await operacional.historicoFasePedido.findMany({
      where: { pedidoId: ped.id, faseNova: FaseKanbanPedido.PRONTO_ENTREGA, origem: 'MANUAL' },
    });
    expect(histRetro.some((h) => h.motivo?.includes('Retrocesso'))).toBe(true);
    // Entrega em aberto no aviso (já estamos em Pronto após o retrocesso)
    const entregaAberta = await operacional.atividade.create({
      data: {
        empresaId: empresaPrincipalId,
        tipo: 'ENTREGA',
        titulo: 'Entrega teste aviso',
        vencimento: new Date(),
        pedidoId: ped.id,
        oportunidadeId: neg.id,
        responsavelId: usuarioId,
      },
    });
    let errAberto: AppError | null = null;
    try {
      await pedidos.moverKanban(
        empresaPrincipalId,
        ped.id,
        { faseKanban: FaseKanbanPedido.ENTREGUE },
        ator,
      );
    } catch (e) {
      errAberto = e as AppError;
    }
    expect(errAberto?.codigo).toBe('AVISOS_KANBAN');
    expect(
      (
        errAberto?.detalhes as {
          avisos: Array<{
            codigo: string;
            entregaAtividadeId?: string;
          }>;
        }
      ).avisos.some(
        (a) => a.codigo === 'ENTREGA_EM_ABERTO' && a.entregaAtividadeId === entregaAberta.id,
      ),
    ).toBe(true);
    await operacional.atividade.delete({ where: { id: entregaAberta.id } });
    await pedidos.moverKanban(
      empresaPrincipalId,
      ped.id,
      { faseKanban: FaseKanbanPedido.ENTREGUE, confirmarAvisos: true },
      ator,
    );
    // Finalizado via kanban — ainda exige confirmarAvisos sem entrega concluída
    let errFin: AppError | null = null;
    try {
      await pedidos.moverKanban(
        empresaPrincipalId,
        ped.id,
        { faseKanban: ChaveEtapaSistema.PEDIDO_FINALIZADO, marcarPago: true },
        ator,
      );
    } catch (e) {
      errFin = e as AppError;
    }
    expect(errFin?.codigo).toBe('AVISOS_KANBAN');
    const finalizado = await pedidos.moverKanban(
      empresaPrincipalId,
      ped.id,
      { faseKanban: ChaveEtapaSistema.PEDIDO_FINALIZADO, marcarPago: true, confirmarAvisos: true },
      ator,
    );
    expect(finalizado.status).toBe(StatusPedido.FINALIZADO);
    expect(finalizado.clientePagou).toBe(true);
    // Reabrir a partir de Finalizado
    const reaberto = await pedidos.moverKanban(
      empresaPrincipalId,
      ped.id,
      { faseKanban: FaseKanbanPedido.ENTREGUE, permitirRetrocesso: true },
      ator,
    );
    expect(reaberto.status).toBe(StatusPedido.CONFIRMADO);
    expect(reaberto.faseKanban).toBe(FaseKanbanPedido.ENTREGUE);
    await pedidos.moverKanban(
      empresaPrincipalId,
      ped.id,
      { faseKanban: ChaveEtapaSistema.PEDIDO_FINALIZADO, confirmarAvisos: true },
      ator,
    );
    const pedAtual = await operacional.pedido.findFirstOrThrow({ where: { id: ped.id } });
    expect(pedAtual.status).toBe(StatusPedido.FINALIZADO);
    board = (await negocios.kanban(empresaPrincipalId, { finalizadosDias: 30 })) as typeof board;
    expect(
      board.posVenda
        .find((c) => c.chave === ChaveEtapaSistema.PEDIDO_FINALIZADO)
        ?.cards.some((c) => c.id === ped.id),
    ).toBe(true);
    // Perdido com ORC aberto em outro negócio
    const neg2 = await criarNegocio();
    const orcP = await orcamentos.criar(empresaPrincipalId, usuarioId, {
      oportunidadeId: neg2.id,
      itens: [{ nome: 'X', quantidade: 1, precoUnitario: 10, unidade: 'un' }],
    });
    const etapaPerdido = board.etapasPre[ChaveEtapaSistema.PERDIDO];
    expect(etapaPerdido).toBeTruthy();
    await expect(
      negocios.mover(empresaPrincipalId, neg2.id, { etapaId: etapaPerdido! }, { usuarioId }),
    ).rejects.toBeInstanceOf(AppError);
    await negocios.mover(
      empresaPrincipalId,
      neg2.id,
      { etapaId: etapaPerdido!, codigoMotivoPerda: 'PRECO' },
      { usuarioId },
    );
    const orcApos = await operacional.orcamento.findFirstOrThrow({ where: { id: orcP.id } });
    expect(orcApos.status).toBe(StatusOrcamento.RECUSADO);
    const etapaNovo = board.etapasPre[ChaveEtapaSistema.NOVO_CONTATO]!;
    await negocios.mover(empresaPrincipalId, neg2.id, { etapaId: etapaNovo }, { usuarioId });
    const histOpp = await operacional.historicoEtapaOportunidade.findMany({
      where: { oportunidadeId: neg2.id },
    });
    expect(histOpp.length).toBeGreaterThanOrEqual(2);
    const buscaNeg = await negocios.buscarKanban(empresaPrincipalId, neg.codigo);
    expect(buscaNeg.oportunidadeId).toBe(neg.id);
    const buscaPed = await negocios.buscarKanban(empresaPrincipalId, ped.numero);
    expect(buscaPed.destaque).toMatchObject({ pedidoId: ped.id });
    const buscaOrc = await negocios.buscarKanban(empresaPrincipalId, orc.numero);
    expect(buscaOrc.tipo).toBe('ORCAMENTO');
    // cancelamento remove do funil ativo
    const neg3 = await criarNegocio();
    const orc3 = await orcamentos.criar(empresaPrincipalId, usuarioId, {
      oportunidadeId: neg3.id,
      itens: [{ nome: 'Y', quantidade: 1, precoUnitario: 20, unidade: 'un' }],
    });
    const ped3 = await pedidos.converter(
      empresaPrincipalId,
      { orcamentoId: orc3.id, modeloPagamento: ModeloPagamentoPedido.PIX_AVISTA },
      ator,
    );
    await pedidos.cancelar(
      empresaPrincipalId,
      ped3.id,
      { motivo: 'Cliente desistiu', confirmar: true },
      ator,
    );
    board = (await negocios.kanban(empresaPrincipalId)) as typeof board;
    const idsPos = board.posVenda.flatMap((c) => c.cards.map((x) => x.id));
    expect(idsPos).not.toContain(ped3.id);
  }, 120000);
  it('14: multiempresa — kanban não vaza', async () => {
    const boardPadrao = await negocios.kanban(empresaSecundariaId);
    expect(boardPadrao.modo).toBe('comercial');
    expect(boardPadrao.preVenda.every((c) => c.cards.length === 0)).toBe(true);
    const boardPrincipal = (await negocios.kanban(empresaPrincipalId)) as {
      modo: string;
    };
    expect(boardPrincipal.modo).toBe('comercial');
  });
});
