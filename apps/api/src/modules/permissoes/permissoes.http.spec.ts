import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import { PerfilUsuario, PermissaoComercial } from '@arcco/contratos';
import { PrismaClient as PlatformClient } from '../../database/generated/platform';
/**
 * Requisições HTTP contra a API já em execução.
 * Só roda com TESTE_HTTP=1 para não derrubar a suíte quando o servidor está parado.
 * Cria empresas e usuários descartáveis. Não altera as contas de demonstração.
 */
const ATIVO = process.env.TESTE_HTTP === '1';
const API = process.env.TESTE_HTTP_URL ?? 'http://127.0.0.1:3001';
const SENHA = 'Arcco@123';
const platform = new PlatformClient();
const operacional = new PrismaClient();
const sufixo = randomUUID().slice(0, 8);
const empresas: string[] = [];
interface Sessao {
  cookie: string;
  corpo: {
    permissoesComerciais: string[] | null;
    usuario: {
      id: string;
      perfil: string;
    };
    empresa: {
      id: string;
    };
  };
}
async function entrar(email: string): Promise<Sessao> {
  const resposta = await fetch(`${API}/api/autenticacao/entrar`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, senha: SENHA }),
  });
  const corpo = (await resposta.json()) as Sessao['corpo'];
  expect(resposta.status, JSON.stringify(corpo)).toBe(201);
  const cookies = resposta.headers
    .getSetCookie()
    .map((item) => item.split(';')[0])
    .join('; ');
  return { cookie: cookies, corpo };
}
async function chamar(sessao: Sessao, caminho: string, init: RequestInit = {}) {
  const resposta = await fetch(`${API}${caminho}`, {
    ...init,
    headers: {
      cookie: sessao.cookie,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });
  const texto = await resposta.text();
  let json: unknown = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    json = texto;
  }
  return { status: resposta.status, json, texto };
}
async function criarEmpresa(nome: string) {
  const empresa = await platform.empresa.create({
    data: {
      nome,
      segmento: 'OUTRO',
      configuracoes: { onboardingConcluido: true },
    },
  });
  empresas.push(empresa.id);
  return empresa;
}
async function criarUsuario(empresaId: string, perfil: string, papel: string, restrito = true) {
  const email = `teste26a.${papel}.${sufixo}@teste.arcco.local`;
  const senhaHash = await argon2.hash(SENHA, { type: argon2.argon2id });
  return platform.usuario.create({
    data: {
      empresaId,
      nome: papel,
      email,
      senhaHash,
      perfil: perfil as never,
      ...(restrito
        ? {
            concessoes: {
              create: [
                PermissaoComercial.ABA_NEGOCIOS,
                PermissaoComercial.ABA_ESTOQUE,
                PermissaoComercial.VER_NEGOCIOS_TODOS,
              ].map((chave) => ({ empresaId, chave })),
            },
          }
        : {}),
    },
  });
}
describe.skipIf(!ATIVO)('por HTTP', () => {
  let empresaPrincipalId = '';
  let empresaSecundariaId = '';
  let dono: Sessao;
  let gestor: Sessao;
  let vendedor: Sessao;
  let atendente: Sessao;
  let concedido: Sessao;
  let vendedorPadrao: Sessao;
  let produtoAlheio = '';
  afterAll(async () => {
    for (const empresaId of empresas) {
      await operacional.movimentacaoEstoque.deleteMany({ where: { empresaId } });
      await operacional.orcamento.deleteMany({ where: { empresaId } });
      await operacional.oportunidade.deleteMany({ where: { empresaId } });
      await operacional.contato.deleteMany({ where: { empresaId } });
      await operacional.etapaFunil.deleteMany({ where: { empresaId } });
      await operacional.produto.deleteMany({ where: { empresaId } });
      await platform.empresa.delete({ where: { id: empresaId } }).catch(() => undefined);
    }
    await platform.$disconnect();
    await operacional.$disconnect();
  });
  it('prepara duas empresas descartáveis e as sessões', async () => {
    const comercial = await criarEmpresa(`teste26A ${sufixo}`);
    const padrao = await criarEmpresa(`PADRAO26A ${sufixo}`);
    empresaPrincipalId = comercial.id;
    empresaSecundariaId = padrao.id;
    const etapa = await operacional.etapaFunil.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Novo contato',
        chaveSistema: 'NOVO_CONTATO',
        ordem: 1,
        tipo: 'ABERTA',
      },
    });
    const contato = await operacional.contato.create({
      data: {
        empresaId: empresaPrincipalId,
        nome: 'Cliente teste',
        telefone: '11999990000',
        telefoneNormalizado: `55${sufixo}90000`,
      },
    });
    await operacional.oportunidade.create({
      data: {
        empresaId: empresaPrincipalId,
        codigo: `NEG-${sufixo}`,
        titulo: 'Negócio teste',
        contatoId: contato.id,
        etapaId: etapa.id,
        valorEstimado: 1500,
      },
    });
    const uDono = await criarUsuario(empresaPrincipalId, PerfilUsuario.PROPRIETARIO, 'dono');
    const uGestor = await criarUsuario(empresaPrincipalId, PerfilUsuario.GESTOR, 'gestor');
    const uVendedor = await criarUsuario(empresaPrincipalId, PerfilUsuario.VENDEDOR, 'vendedor');
    const uAtendente = await criarUsuario(empresaPrincipalId, PerfilUsuario.ATENDENTE, 'atendente');
    const uConcedido = await criarUsuario(empresaPrincipalId, PerfilUsuario.VENDEDOR, 'concedido');
    const uPadrao = await criarUsuario(
      empresaSecundariaId,
      PerfilUsuario.VENDEDOR,
      'padrao',
      false,
    );
    await platform.concessaoPermissao.create({
      data: {
        empresaId: empresaPrincipalId,
        usuarioId: uConcedido.id,
        chave: PermissaoComercial.VER_CUSTOS,
      },
    });
    dono = await entrar(uDono.email);
    gestor = await entrar(uGestor.email);
    vendedor = await entrar(uVendedor.email);
    atendente = await entrar(uAtendente.email);
    concedido = await entrar(uConcedido.email);
    vendedorPadrao = await entrar(uPadrao.email);
    const criado = await chamar(dono, '/api/produtos', {
      method: 'POST',
      body: JSON.stringify({ nome: `Spot ${sufixo}`, precoVenda: 89.9 }),
    });
    expect(criado.status).toBe(201);
    produtoAlheio = (
      criado.json as {
        id: string;
      }
    ).id;
  });
  it('a sessão traz só as permissões calculadas no servidor', () => {
    expect(dono.corpo.permissoesComerciais).toEqual(
      expect.arrayContaining([PermissaoComercial.VER_CUSTOS, PermissaoComercial.VER_FATURAMENTO]),
    );
    for (const sessao of [gestor, vendedor, atendente]) {
      expect(sessao.corpo.permissoesComerciais).toContain(PermissaoComercial.ABA_ESTOQUE);
      expect(sessao.corpo.permissoesComerciais).not.toContain(PermissaoComercial.VER_CUSTOS);
    }
    expect(concedido.corpo.permissoesComerciais).toContain(PermissaoComercial.VER_CUSTOS);
    expect(concedido.corpo.permissoesComerciais).not.toContain(PermissaoComercial.VER_FATURAMENTO);
    expect(vendedorPadrao.corpo.permissoesComerciais).toContain(PermissaoComercial.VER_CUSTOS);
    expect(dono.corpo.empresa.id).toBe(empresaPrincipalId);
    expect(vendedorPadrao.corpo.empresa.id).toBe(empresaSecundariaId);
  });
  it('a mesma visão geral aplica as permissões da equipe em qualquer empresa', async () => {
    const painelDono = await chamar(dono, '/api/dashboard/metricas');
    expect(painelDono.status).toBe(200);
    expect(painelDono.json).toMatchObject({ modo: 'comercial', indicadores: { faturamento: 0 } });
    for (const sessao of [gestor, vendedor, atendente, concedido]) {
      const painel = await chamar(sessao, '/api/dashboard/metricas');
      expect(painel.status).toBe(200);
      expect(painel.json).not.toHaveProperty('indicadores');
    }
    const outra = await chamar(vendedorPadrao, '/api/dashboard/metricas');
    expect(outra.status).toBe(200);
    expect(outra.json).toMatchObject({ modo: 'comercial', indicadores: { faturamento: 0 } });
  });
  it('preço de venda permanece e custo exige permissão', async () => {
    const lista = await chamar(vendedor, '/api/produtos');
    expect(lista.status).toBe(200);
    const itens = lista.json as Array<{
      nome: string;
      precoVenda: number;
      custoMedio?: number;
    }>;
    const spot = itens.find((item) => item.nome === `Spot ${sufixo}`);
    expect(spot?.precoVenda).toBe(89.9);
    expect(spot).not.toHaveProperty('custoMedio');
    const recusa = await chamar(vendedor, '/api/produtos', {
      method: 'POST',
      body: JSON.stringify({ nome: 'Item com custo', precoVenda: 10, custoMedio: 999.91 }),
    });
    expect(recusa.status).toBe(403);
    expect(recusa.json).toEqual({
      erro: { codigo: 'SEM_PERMISSAO', mensagem: 'Voce nao tem permissao para esta acao' },
    });
    expect(recusa.texto).not.toContain('999.91');
    expect(recusa.texto).not.toContain('stack');
    const legado = await chamar(vendedorPadrao, '/api/produtos', {
      method: 'POST',
      body: JSON.stringify({ nome: `Legado ${sufixo}`, precoVenda: 15, custoMedio: 4 }),
    });
    expect(legado.status).toBe(201);
    expect(legado.json).toMatchObject({ precoVenda: 15 });
    expect(legado.json).toHaveProperty('custoMedio');
  });
  it('ordenar ou filtrar por campo financeiro exige permissão', async () => {
    const recusa = await chamar(atendente, '/api/produtos?orderBy=custoMedio');
    expect(recusa.status).toBe(403);
    expect(
      (
        recusa.json as {
          erro: {
            codigo: string;
          };
        }
      ).erro.codigo,
    ).toBe('SEM_PERMISSAO');
    const filtro = await chamar(gestor, '/api/produtos?margem=10');
    expect(filtro.status).toBe(403);
    const legado = await chamar(vendedorPadrao, '/api/produtos?orderBy=custoMedio');
    expect(legado.status).toBe(200);
    expect(Array.isArray(legado.json)).toBe(true);
  });
  it('anexo usa caminho único e permite baixar a URL resolvida pelo identificador público', async () => {
    const texto = 'Anexo preservado após a mudança de armazenamento.';
    const form = new FormData();
    form.append('arquivo', new Blob([texto], { type: 'text/plain' }), 'teste-modelagem.txt');
    const envio = await fetch(`${API}/api/arquivos/upload`, {
      method: 'POST',
      headers: { cookie: dono.cookie },
      body: form,
    });
    expect(envio.status).toBe(201);
    const arquivo = (await envio.json()) as { id: string; caminho: string };
    try {
      expect(arquivo.caminho).toBeTruthy();
      expect(arquivo).not.toHaveProperty('nomeArmazenamento');
      expect(arquivo).not.toHaveProperty('url');
      const consulta = await chamar(dono, `/api/arquivos/${arquivo.id}/url`);
      expect(consulta.status).toBe(200);
      const url = (consulta.json as { url: string }).url;
      expect(url).toContain(`/api/arquivos/${arquivo.id}/conteudo`);
      const conteudo = await fetch(url, { headers: { cookie: dono.cookie } });
      expect(conteudo.status).toBe(200);
      expect(await conteudo.text()).toBe(texto);
    } finally {
      await chamar(dono, `/api/arquivos/${arquivo.id}`, { method: 'DELETE' });
    }
  });
  it('identificador malformado recebe erro de entrada antes de chegar ao UUID do banco', async () => {
    const res = await chamar(dono, '/api/produtos/identificador-invalido');
    expect(res.status).toBe(422);
    expect(res.json).toMatchObject({ erro: { codigo: 'IDENTIFICADOR_INVALIDO' } });
    expect(res.texto).not.toContain('Prisma');
  });
  it('usuário de outra empresa não lê o produto nem o painel alheio', async () => {
    const leitura = await chamar(vendedorPadrao, `/api/produtos/${produtoAlheio}`);
    expect(leitura.status).toBe(404);
    expect(leitura.texto).not.toContain(`Spot ${sufixo}`);
    expect(leitura.texto).not.toContain('1500');
  });
  it('orçamento aninhado no negócio conserva o preço e não ganha campo de custo', async () => {
    const negocios = await chamar(dono, '/api/oportunidades');
    expect(negocios.status).toBe(200);
    const lista = negocios.json as {
      dados: Array<{
        id: string;
      }>;
    };
    const id = lista.dados[0]?.id;
    expect(id).toBeTruthy();
    const criado = await chamar(dono, '/api/orcamentos', {
      method: 'POST',
      body: JSON.stringify({
        oportunidadeId: id,
        itens: [{ nome: 'Linha', quantidade: 2, precoUnitario: 40, desconto: 0 }],
      }),
    });
    expect(criado.status).toBe(201);
    const orcamento = criado.json as {
      itens: Array<{
        precoUnitario: number;
        totalLinha: number;
      }>;
    };
    expect(orcamento.itens[0]?.precoUnitario).toBe(40);
    expect(orcamento.itens[0]?.totalLinha).toBe(80);
    const detalhe = await chamar(vendedor, `/api/oportunidades/${id}`);
    expect(detalhe.status).toBe(200);
    const texto = detalhe.texto;
    expect(texto).toContain('40');
    expect(texto).not.toContain('custoMedio');
    expect(texto).not.toContain('margem');
  });
});
