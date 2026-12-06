import { describe, expect, it } from 'vitest';
import {
  cadastrarSchema,
  calcularMargemEfetiva,
  calcularPrecoSugerido,
  calcularPrecoUnitarioLinha,
  calcularTotalLinha,
  cnpjValido,
  cpfValido,
  criarContatoSchema,
  criarFornecedorSchema,
  configuracoesEmpresaPadrao,
  configuracoesPublicasEmpresa,
  StatusEstoqueComercial,
  statusEstoqueComercial,
  valorEstoqueTotal,
  valorMovimentacaoCusto,
  configuracoesEmpresaSchema,
  itensNavegacaoComercial,
  PermissaoComercial,
  PerfilUsuario,
  publicarResposta,
  redigirSegredos,
  resolverPermissoes,
  rotaComercialIndisponivel,
  SegmentoEmpresa,
} from './index.js';
describe('contratos', () => {
  it('configuração pública preserva preferências atuais e exclui chaves fora do contrato', () => {
    const configuracoes = configuracoesPublicasEmpresa({
      diasOrcamentoSemMovimentacao: 4,
      rtPadraoParceiro: 15,
      descontoMaximoPercentual: 12,
      cfopPadrao: '5102',
      chaveDescontinuada: 'valor antigo',
    });
    expect(configuracoes).toMatchObject({
      diasOrcamentoSemMovimentacao: 4,
      rtPadraoParceiro: 15,
      descontoMaximoPercentual: 12,
      cfopPadrao: '5102',
      onboardingConcluido: false,
    });
    expect(configuracoes).not.toHaveProperty('chaveDescontinuada');
  });
  it('fórmula 10.4 — exemplos Stella e arredondamento', () => {
    expect(
      calcularPrecoUnitarioLinha({
        custoBase: 120,
        ipiPercentual: 10,
        stPercentual: 30,
        margem: 1.6,
      }),
    ).toBe(274.56);
    expect(
      calcularPrecoUnitarioLinha({
        custoBase: 113.33,
        ipiPercentual: 10,
        stPercentual: 30,
        margem: 1.6,
      }),
    ).toBe(259.3);
    // Custo médio interno 4 casas (113,3333) ≠ exemplo com 2 casas (113,33).
    expect(
      calcularPrecoUnitarioLinha({
        custoBase: 113.3333,
        ipiPercentual: 10,
        stPercentual: 30,
        margem: 1.6,
      }),
    ).toBe(259.31);
    expect(calcularTotalLinha(2, 274.56)).toBe(549.12);
    expect(
      calcularMargemEfetiva({
        precoUnitario: 274.56,
        custoBase: 120,
        ipiPercentual: 10,
        stPercentual: 30,
      }),
    ).toBe(1.6);
    expect(calcularPrecoUnitarioLinha({ custoBase: null, margem: 1.6 })).toBeNull();
    expect(
      calcularMargemEfetiva({ precoUnitario: 10, custoBase: 0, ipiPercentual: 0, stPercentual: 0 }),
    ).toBeNull();
  });
  it('precoSugerido permanece visível sem VER_CUSTOS (§10.3)', () => {
    const ctx = resolverPermissoes({
      perfil: PerfilUsuario.VENDEDOR,
      concedidas: [PermissaoComercial.ABA_NEGOCIOS],
    });
    const pub = publicarResposta(ctx, {
      precoSugerido: 274.56,
      precoUnitario: 274.56,
      custoBase: 120,
      margem: 1.6,
      ipiPercentual: 10,
    });
    expect(pub.precoSugerido).toBe(274.56);
    expect(pub.precoUnitario).toBe(274.56);
    expect(pub.custoBase).toBeUndefined();
    expect(pub.margem).toBeUndefined();
    expect(pub.ipiPercentual).toBeUndefined();
  });
  it('status de estoque COMERCIAL e preco sugerido sem inventar margem', () => {
    expect(
      statusEstoqueComercial({ controlaEstoque: false, estoqueAtual: -5, estoqueMinimo: 1 }),
    ).toBe(StatusEstoqueComercial.A_COMPRAR);
    expect(
      statusEstoqueComercial({ controlaEstoque: true, estoqueAtual: -1, estoqueMinimo: 0 }),
    ).toBe(StatusEstoqueComercial.A_COMPRAR);
    expect(
      statusEstoqueComercial({ controlaEstoque: true, estoqueAtual: 0, estoqueMinimo: 0 }),
    ).toBe(StatusEstoqueComercial.BAIXO);
    expect(
      statusEstoqueComercial({ controlaEstoque: true, estoqueAtual: 10, estoqueMinimo: 2 }),
    ).toBe(StatusEstoqueComercial.OK);
    expect(
      calcularPrecoSugerido({
        ultimoPreco: 100,
        ipiPercentual: 10,
        aliquotaStPercentual: 18,
        margem: 1.6,
      }),
    ).toBe(207.68);
    expect(calcularPrecoSugerido({ ultimoPreco: 100, margem: null })).toBeNull();
    expect(calcularPrecoSugerido({ ultimoPreco: null, margem: 1.6 })).toBeNull();
    expect(valorEstoqueTotal(202, 50.495)).toBe(10199.99);
    expect(valorEstoqueTotal(0, 50)).toBe(0);
    expect(valorEstoqueTotal(-3, 50)).toBe(0);
    expect(valorEstoqueTotal(10, null)).toBeNull();
    expect(valorMovimentacaoCusto(2, 50.495)).toBe(100.99);
  });
  it('valida CPF/CNPJ no contato e exige ST% no fornecedor', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('11111111111')).toBe(false);
    expect(cnpjValido('11.222.333/0001-81')).toBe(true);
    expect(cnpjValido('11111111111111')).toBe(false);
    expect(
      criarContatoSchema.safeParse({
        nome: 'Cliente PF',
        telefone: '11999990000',
        natureza: 'PF',
        documento: '52998224725',
      }).success,
    ).toBe(true);
    expect(
      criarContatoSchema.safeParse({
        nome: 'Cliente sem telefone',
        natureza: 'PF',
      }).success,
    ).toBe(true);
    expect(
      criarContatoSchema.safeParse({
        nome: 'Cliente telefone curto',
        telefone: '123',
        natureza: 'PF',
      }).success,
    ).toBe(false);
    expect(
      criarContatoSchema.safeParse({
        nome: 'Cliente',
        telefone: '11999990000',
        documento: '11111111111',
      }).success,
    ).toBe(false);
    expect(
      criarFornecedorSchema.safeParse({
        nome: 'AA',
        cnpj: '11222333000181',
        aliquotaSt: 0,
      }).success,
    ).toBe(true);
    expect(
      criarFornecedorSchema.safeParse({
        nome: 'A',
        cnpj: '11222333000181',
      }).success,
    ).toBe(false);
    expect(
      criarFornecedorSchema.safeParse({
        nome: 'A',
        cnpj: '11111111111111',
        aliquotaSt: 1,
      }).success,
    ).toBe(false);
  });
  it('valida cadastro mínimo', () => {
    const resultado = cadastrarSchema.safeParse({
      nomeEmpresa: 'Empresa Teste',
      segmento: SegmentoEmpresa.ILUMINACAO,
      nome: 'João Silva',
      email: 'joao@teste.com',
      senha: 'Senha@123',
    });
    expect(resultado.success).toBe(true);
  });
  it('rejeita e-mail inválido no cadastro', () => {
    const resultado = cadastrarSchema.safeParse({
      nomeEmpresa: 'Empresa Teste',
      segmento: SegmentoEmpresa.CONCRETO,
      nome: 'João Silva',
      email: 'invalido',
      senha: 'Senha@123',
    });
    expect(resultado.success).toBe(false);
  });
  it('gera configurações padrão válidas', () => {
    const config = configuracoesEmpresaPadrao();
    const resultado = configuracoesEmpresaSchema.safeParse(config);
    expect(resultado.success).toBe(true);
    expect(config.chatbot.ativo).toBe(true);
    expect(config.horarioAtendimento.segunda).toHaveLength(1);
  });
});
describe('navegação comercial', () => {
  const completo = { podeCatalogo: true, podeConfigurar: true, modulos: { fiscal: true } };
  it('menu padrão oferece a operação comercial', () => {
    const rotulos = itensNavegacaoComercial({
      ...completo,
    }).map((item) => item.rotulo);
    expect(rotulos).toEqual([
      'Visão geral',
      'Negócios',
      'Agenda',
      'Clientes',
      'Parceiros',
      'Estoque',
      'Fornecedores',
      'Fiscal',
      'Configurações',
    ]);
  });
  it('destinos do menu seguem a arquitetura comercial', () => {
    const itens = itensNavegacaoComercial(completo);
    expect(itens.map((item) => item.rotulo)).toEqual([
      'Visão geral',
      'Negócios',
      'Agenda',
      'Clientes',
      'Parceiros',
      'Estoque',
      'Fornecedores',
      'Fiscal',
      'Configurações',
    ]);
    expect(itens.map((item) => item.rota)).toEqual([
      '/app/dashboard',
      '/app/pipeline',
      '/app/agenda',
      '/app/clientes',
      '/app/parceiros',
      '/app/estoque',
      '/app/fornecedores',
      '/app/fiscal',
      '/app/configuracoes/empresa',
    ]);
    expect(itens.some((item) => item.rotulo === 'Parceiros')).toBe(true);
    expect(itens.some((item) => item.rotulo === 'Fiscal')).toBe(true);
  });
  it('URL direta de conversas, projetos, WhatsApp e automação fica fora do shell', () => {
    for (const nome of [
      'conversas',
      'obras',
      'obra-detalhe',
      'config-whatsapp',
      'config-chatbot',
    ]) {
      expect(rotaComercialIndisponivel(nome)).toBe(true);
      expect(rotaComercialIndisponivel(nome)).toBe(true);
      expect(rotaComercialIndisponivel(nome)).toBe(true);
    }
    expect(rotaComercialIndisponivel('dashboard')).toBe(false);
    expect(rotaComercialIndisponivel('produtos')).toBe(false);
    expect(rotaComercialIndisponivel('estoque')).toBe(false);
  });
  it('vendedor com catálogo vê estoque e não vê configuração; atendente não vê estoque', () => {
    const vendedor = itensNavegacaoComercial({
      modulos: { fiscal: true },
      podeCatalogo: true,
      podeConfigurar: false,
    }).map((item) => item.id);
    const atendente = itensNavegacaoComercial({
      podeCatalogo: false,
      podeConfigurar: false,
    }).map((item) => item.id);
    expect(vendedor).toContain('estoque');
    expect(vendedor).toContain('fornecedores');
    expect(vendedor).toContain('fiscal');
    expect(vendedor).not.toContain('produtos');
    expect(vendedor).not.toContain('configuracoes');
    expect(atendente).not.toContain('produtos');
    expect(atendente).not.toContain('estoque');
    expect(atendente).not.toContain('fornecedores');
    expect(atendente).not.toContain('fiscal');
  });
  it('com concessões sem VER_CUSTOS esconde custo; sem concessões permanece aberto', () => {
    const bloqueado = resolverPermissoes({
      perfil: PerfilUsuario.VENDEDOR,
      concedidas: [PermissaoComercial.ABA_NEGOCIOS],
    });
    const aberto = resolverPermissoes({
      perfil: PerfilUsuario.VENDEDOR,
      concedidas: [],
    });
    const produto = { precoVenda: 10, custoMedio: 4, margem: 20 };
    expect(publicarResposta(bloqueado, produto)).toEqual({ precoVenda: 10 });
    expect(publicarResposta(aberto, produto)).toEqual(produto);
    expect(aberto.modo).toBe('comercial');
    expect(
      bloqueado.modo === 'comercial' && bloqueado.chaves.has(PermissaoComercial.VER_CUSTOS),
    ).toBe(false);
  });
  it('tira senha, token e certificado do payload de auditoria', () => {
    const limpo = redigirSegredos({
      precoVenda: 10,
      senha: 'Arcco@123',
      senhaHash: 'hash',
      acesso: { token: 'segredo', nome: 'Maria' },
      certificado: { arquivo: 'a1.pfx' },
    });
    expect(limpo).toEqual({ precoVenda: 10, acesso: { nome: 'Maria' } });
    expect(JSON.stringify(limpo)).not.toContain('Arcco@123');
    expect(JSON.stringify(limpo)).not.toContain('segredo');
    expect(JSON.stringify(limpo)).not.toContain('a1.pfx');
  });
});
