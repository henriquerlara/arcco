import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import {
  ConclusaoEntrega,
  FaseKanbanPedido,
  ModeloPagamentoPedido,
  NaturezaPessoa,
  OrigemNegocio,
  PerfilUsuario,
  PrioridadeOportunidade,
  StatusPedido,
  TipoAtividade,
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
import { OportunidadesService } from '../oportunidades/oportunidades.service';
import { OrcamentosService } from '../orcamentos/orcamentos.service';
import { PedidosService } from '../pedidos/pedidos.service';
import { AppError } from '../../common/erros/erros';
import { AtividadesService } from './atividades.service';
const ATIVO =
  process.env.TESTE_ENTREGA === '1' ||
  process.env.TESTE_KANBAN === '1' ||
  process.env.TESTE_CONV === '1';
const operacional = new PrismaClient();
const platform = new PlatformClient();
const sufixo = randomUUID().slice(0, 8);
const empresas: string[] = [];
describe.skipIf(!ATIVO)('Agenda e entregas', () => {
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
  const atividades = new AtividadesService(operacional as never, eventos, permissoes);
  let empresaPrincipalId = '';
  let empresaSecundariaId = '';
  let usuarioId = '';
  let clienteId = '';
  let parceiroId = '';
  let ator = { id: '', perfil: PerfilUsuario.PROPRIETARIO };
  beforeAll(async () => {
    const comercial = await platform.empresa.create({
      data: {
        nome: `ENT20 ${sufixo}`,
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
        nome: `ENT20P ${sufixo}`,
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
        email: `ent20-${sufixo}@teste.local`,
        senhaHash: 'x',
        perfil: PerfilUsuario.PROPRIETARIO,
        concessoes: { create: { empresaId: empresaPrincipalId, chave: 'ABA_NEGOCIOS' } },
      },
    });
    usuarioId = user.id;
    ator = { id: usuarioId, perfil: PerfilUsuario.PROPRIETARIO };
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
    }
    const cli = await contatos.criar(empresaPrincipalId, {
      nome: `Cliente ${sufixo}`,
      telefone: '11988880001',
      natureza: NaturezaPessoa.PF,
      tipo: TipoContato.OUTRO,
      cep: '01310100',
      logradouro: 'Av Paulista',
      numero: '1000',
      bairro: 'Bela Vista',
      cidade: 'São Paulo',
      uf: 'SP',
      dadosPersonalizados: {},
    });
    clienteId = cli.id as string;
    const par = await contatos.criar(empresaPrincipalId, {
      nome: `Parceiro ${sufixo}`,
      telefone: '11988880002',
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
      await operacional.atividade.deleteMany({ where: { empresaId } }).catch(() => undefined);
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
  async function pedidoBasico(opts?: { comObra?: boolean }) {
    const neg = await negocios.criar(
      empresaPrincipalId,
      {
        contatoId: clienteId,
        origemNegocio: OrigemNegocio.VIA_PARCEIRO,
        parceiroId,
        responsavelId: usuarioId,
        prioridade: PrioridadeOportunidade.MEDIA,
        titulo: `Obra ent ${sufixo}`,
        ...(opts?.comObra
          ? {
              obraCep: '04567000',
              obraLogradouro: 'Rua da Obra',
              obraNumero: '50',
              obraBairro: 'Brooklin',
              obraCidade: 'São Paulo',
              obraUf: 'SP',
            }
          : {}),
      },
      { usuarioId },
    );
    const orc = await orcamentos.criar(empresaPrincipalId, usuarioId, {
      oportunidadeId: neg.id,
      itens: [
        { nome: 'Perfil LED', quantidade: 2, precoUnitario: 80, unidade: 'un', precoManual: true },
      ],
    });
    const ped = await pedidos.converter(
      empresaPrincipalId,
      { orcamentoId: orc.id, modeloPagamento: ModeloPagamentoPedido.PIX_AVISTA },
      ator,
    );
    await pedidos.moverKanban(
      empresaPrincipalId,
      ped.id,
      { faseKanban: FaseKanbanPedido.PRONTO_ENTREGA },
      ator,
    );
    return { neg, orc, ped };
  }
  it('1+2: cinco tipos comercial e vínculos', async () => {
    const { neg, ped } = await pedidoBasico();
    for (const tipo of [
      TipoAtividade.VISITA,
      TipoAtividade.REUNIAO,
      TipoAtividade.FOLLOW_UP,
      TipoAtividade.TAREFA,
    ]) {
      const a = await atividades.criar(empresaPrincipalId, usuarioId, {
        tipo,
        titulo: `${tipo} ${sufixo}`,
        vencimento: new Date(),
        oportunidadeId: neg.id,
        contatoId: clienteId,
      });
      expect(a.tipo).toBe(tipo);
    }
    const ent = await atividades.criar(empresaPrincipalId, usuarioId, {
      tipo: TipoAtividade.ENTREGA,
      titulo: `Entrega ${sufixo}`,
      vencimento: new Date(),
      pedidoId: ped.id,
      contatoLocalNome: 'Porteiro',
      contatoLocalTelefone: '11999990000',
      entregaLogradouro: 'Rua X',
      entregaCidade: 'São Paulo',
      entregaUf: 'SP',
    });
    expect(ent.pedidoId).toBe(ped.id);
    await expect(
      atividades.criar(empresaSecundariaId, usuarioId, {
        tipo: TipoAtividade.ENTREGA,
        titulo: 'x',
        vencimento: new Date(),
        pedidoId: ped.id,
      }),
    ).rejects.toBeInstanceOf(AppError);
  });
  it('3+4+5+6+7: sugestão obra/cliente e itens', async () => {
    const comObra = await pedidoBasico({ comObra: true });
    const sObra = await atividades.sugerirEntrega(empresaPrincipalId, comObra.ped.id);
    expect(sObra.endereco.origem).toBe('OBRA');
    expect(sObra.endereco.logradouro).toBe('Rua da Obra');
    expect(sObra.contatoLocalTelefone).toBeTruthy();
    expect(sObra.itensConferencia.length).toBeGreaterThan(0);
    expect(sObra.itensConferencia[0]!.descricaoComercial).toBeTruthy();
    const semObra = await pedidoBasico({ comObra: false });
    const sCli = await atividades.sugerirEntrega(empresaPrincipalId, semObra.ped.id);
    expect(sCli.endereco.origem).toBe('CLIENTE');
    expect(sCli.endereco.logradouro).toBe('Av Paulista');
  });
  it('8+9+10+11+12+13+14: parciais, final, checklist, kanban, cancelado, estoque', async () => {
    const { ped } = await pedidoBasico();
    const movAntes = await operacional.movimentacaoEstoque.count({
      where: { empresaId: empresaPrincipalId },
    });
    const e1 = await atividades.criar(empresaPrincipalId, usuarioId, {
      tipo: TipoAtividade.ENTREGA,
      titulo: 'Parcial 1',
      vencimento: new Date(),
      pedidoId: ped.id,
    });
    const e2 = await atividades.criar(empresaPrincipalId, usuarioId, {
      tipo: TipoAtividade.ENTREGA,
      titulo: 'Parcial 2',
      vencimento: new Date(Date.now() + 86400000),
      pedidoId: ped.id,
    });
    await atividades.concluirEntrega(empresaPrincipalId, e1.id, { final: false }, usuarioId);
    let pedDb = await operacional.pedido.findFirstOrThrow({ where: { id: ped.id } });
    expect(pedDb.faseKanban).toBe(FaseKanbanPedido.PRONTO_ENTREGA);
    await atividades.concluirEntrega(empresaPrincipalId, e2.id, { final: false }, usuarioId);
    const e3 = await atividades.criar(empresaPrincipalId, usuarioId, {
      tipo: TipoAtividade.ENTREGA,
      titulo: 'Final',
      vencimento: new Date(),
      pedidoId: ped.id,
    });
    const fin = await atividades.concluirEntrega(
      empresaPrincipalId,
      e3.id,
      { final: true },
      usuarioId,
    );
    expect(fin.conclusaoEntrega).toBe(ConclusaoEntrega.FINAL);
    pedDb = await operacional.pedido.findFirstOrThrow({ where: { id: ped.id } });
    expect(pedDb.faseKanban).toBe(FaseKanbanPedido.ENTREGUE);
    // Finalizado só pelo kanban — entrega final permanece em Entregue
    expect(pedDb.status).toBe(StatusPedido.CONFIRMADO);
    const hist = await operacional.historicoFasePedido.count({
      where: { pedidoId: ped.id, origem: 'ENTREGA' },
    });
    expect(hist).toBe(1);
    const dup = await atividades.concluirEntrega(
      empresaPrincipalId,
      e3.id,
      { final: true },
      usuarioId,
    );
    expect(
      (
        dup as {
          idempotente?: boolean;
        }
      ).idempotente,
    ).toBe(true);
    expect(
      await operacional.historicoFasePedido.count({
        where: { pedidoId: ped.id, origem: 'ENTREGA' },
      }),
    ).toBe(1);
    const movDepois = await operacional.movimentacaoEstoque.count({
      where: { empresaId: empresaPrincipalId },
    });
    expect(movDepois).toBe(movAntes);
    const { ped: pedCanc } = await pedidoBasico();
    const eCanc = await atividades.criar(empresaPrincipalId, usuarioId, {
      tipo: TipoAtividade.ENTREGA,
      titulo: 'Nao deve concluir',
      vencimento: new Date(),
      pedidoId: pedCanc.id,
    });
    await pedidos.cancelar(
      empresaPrincipalId,
      pedCanc.id,
      { motivo: 'Cancelado teste entrega', confirmar: true },
      ator,
    );
    await expect(
      atividades.concluirEntrega(empresaPrincipalId, eCanc.id, { final: true }, usuarioId),
    ).rejects.toBeInstanceOf(AppError);
  }, 120000);
  it('15: legado e multiempresa', async () => {
    const lista = await atividades.listar(empresaSecundariaId, { pagina: 1, porPagina: 10 });
    expect(lista.dados).toBeDefined();
    await expect(
      atividades.sugerirEntrega(empresaSecundariaId, randomUUID()),
    ).rejects.toBeInstanceOf(AppError);
  });
});
