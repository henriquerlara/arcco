import { describe, expect, it } from 'vitest';
import {
  MODULOS_EMPRESA,
  MODULO_PARA_PERMISSOES,
  MODULO_PARA_ROTAS,
  empresaTemModulo,
  normalizarModulosEmpresa,
  permissoesDoTeto,
  moduloDaRota,
  moduloDoItemNav,
} from './modulos-empresa.js';
import { itensNavegacaoComercial } from './navegacao-comercial.js';
import {
  PERMISSOES_COMERCIAIS,
  possuiPermissao,
  publicarResposta,
  resolverPermissoes,
} from './permissoes-comerciais.js';
describe('módulos da empresa: teto independente das concessões', () => {
  it('normaliza JSON incompleto ou inválido, ignora chaves desconhecidas e mantém core ligado', () => {
    const padrao = {
      core: true,
      agenda: true,
      clientes: true,
      parceiros: true,
      estoque: true,
      fiscal: false,
      whatsapp: false,
      config_avancada: true,
    };
    for (const valor of [undefined, null, [], 'tudo', {}])
      expect(normalizarModulosEmpresa(valor)).toEqual(padrao);
    expect(
      normalizarModulosEmpresa({ core: false, fiscal: true, estoque: 'false', inventado: true }),
    ).toEqual({ ...padrao, fiscal: true });
    expect(empresaTemModulo({ estoque: false }, 'estoque')).toBe(false);
  });
  it('mapeia todas as permissões e rotas conhecidas sem perder o orçamento avulso', () => {
    const todos = Object.fromEntries(MODULOS_EMPRESA.map((m) => [m, true]));
    expect([...permissoesDoTeto(todos)].sort()).toEqual([...PERMISSOES_COMERCIAIS].sort());
    for (const m of MODULOS_EMPRESA)
      for (const rota of MODULO_PARA_ROTAS[m]) expect(moduloDaRota(rota)).toBe(m);
    expect(moduloDoItemNav('fornecedores')).toBe('estoque');
    const semEstoque = permissoesDoTeto({ estoque: false });
    expect(semEstoque.has('AJUSTAR_ESTOQUE')).toBe(false);
    expect(semEstoque.has('VER_CUSTOS')).toBe(true);
    expect(semEstoque.has('ALTERAR_PRECO')).toBe(true);
  });
  it.each(['PROPRIETARIO', 'GESTOR', 'VENDEDOR', 'ATENDENTE'])(
    '%s sem concessões só recebe o teto',
    (perfil) => {
      const ctx = resolverPermissoes({
        perfil,
        concedidas: [],
        modulos: { fiscal: false, estoque: false, agenda: false, parceiros: false },
      });
      for (const chave of [
        'EMITIR_NF',
        'ABA_FISCAL',
        'AJUSTAR_ESTOQUE',
        'ABA_ESTOQUE',
        'ABA_AGENDA',
        'VER_COMISSOES',
      ] as const)
        expect(possuiPermissao(ctx, chave)).toBe(false);
      expect(possuiPermissao(ctx, 'CONVERTER_PEDIDO')).toBe(true);
      expect(possuiPermissao(ctx, 'ABA_NEGOCIOS')).toBe(true);
    },
  );
  it('ignora concessões órfãs sem convertê-las em acesso legado', () => {
    const entrada = { configuracoes: {}, perfil: 'VENDEDOR', concedidas: ['EMITIR_NF'] };
    const off = resolverPermissoes({ ...entrada, modulos: { fiscal: false } });
    expect(off.modo === 'comercial' && [...off.chaves]).toEqual([]);
    expect(possuiPermissao(off, 'CONVERTER_PEDIDO')).toBe(false);
    expect(
      possuiPermissao(resolverPermissoes({ ...entrada, modulos: { fiscal: true } }), 'EMITIR_NF'),
    ).toBe(true);
  });
  it('proprietário ignora concessões individuais, mas respeita todos os módulos off', () => {
    const modulos = Object.fromEntries(MODULOS_EMPRESA.map((m) => [m, false]));
    const ctx = resolverPermissoes({ perfil: 'PROPRIETARIO', concedidas: ['EMITIR_NF'], modulos });
    expect(ctx.modo === 'comercial' && [...ctx.chaves].sort()).toEqual(
      [...MODULO_PARA_PERMISSOES.core].sort(),
    );
  });
  it('menu combina módulo e permissão de aba; null legado também respeita módulos', () => {
    const base = {
      podeCatalogo: true,
      podeConfigurar: true,
      modulos: { fiscal: false, estoque: false, parceiros: false, agenda: false },
    };
    expect(itensNavegacaoComercial({ ...base, chavesComerciais: null }).map((i) => i.id)).toEqual([
      'dashboard',
      'pipeline',
      'clientes',
      'configuracoes',
    ]);
    expect(
      itensNavegacaoComercial({ ...base, chavesComerciais: ['ABA_NEGOCIOS'] }).map((i) => i.id),
    ).toEqual(['pipeline']);
  });
  it('dados de parceiros e notas desaparecem sem os módulos e o modelo do pedido permanece', () => {
    const ctx = resolverPermissoes({
      perfil: 'PROPRIETARIO',
      concedidas: [],
      modulos: { parceiros: false, fiscal: false },
    });
    expect(
      publicarResposta(ctx, {
        nome: 'Marina',
        ehParceiro: true,
        parceiros: [],
        notasFiscais: [],
        rtNegocio: 10,
        chavePix: 'segredo',
        modeloPagamento: 'PIX_AVISTA',
      }),
    ).toEqual({ nome: 'Marina', modeloPagamento: 'PIX_AVISTA' });
  });
  it('publicação da sessão preserva os booleanos off do mapa de módulos', () => {
    const modulos = normalizarModulosEmpresa({ parceiros: false, fiscal: false });
    const ctx = resolverPermissoes({ perfil: 'PROPRIETARIO', concedidas: [], modulos });
    expect(publicarResposta(ctx, { empresa: { modulos }, parceiros: [] })).toEqual({
      empresa: { modulos },
    });
    expect(
      publicarResposta(ctx, { dadosPersonalizados: { modulos: 'Especificação do cliente' } }),
    ).toEqual({ dadosPersonalizados: { modulos: 'Especificação do cliente' } });
  });
});
