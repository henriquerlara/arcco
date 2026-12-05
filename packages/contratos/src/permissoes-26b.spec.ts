import { describe, expect, it } from 'vitest';
import { PerfilUsuario } from './enums/index.js';
import { itensNavegacaoComercial } from './navegacao-comercial.js';
import {
  escopoAgendaEfetivo,
  normalizarChavesPermissao,
  PermissaoComercial,
  resolverPermissoes,
  veTodosNegocios,
} from './permissoes-comerciais.js';
describe('resolver e escopos', () => {
  const cfg = {};
  it('administrador recebe catálogo completo inclusive abas e escopos', () => {
    const ctx = resolverPermissoes({
      perfil: PerfilUsuario.PROPRIETARIO,
      concedidas: [],
    });
    expect(ctx.modo).toBe('comercial');
    if (ctx.modo !== 'comercial') return;
    expect(ctx.chaves.has(PermissaoComercial.ABA_VISAO_GERAL)).toBe(true);
    expect(ctx.chaves.has(PermissaoComercial.ESCOPO_AGENDA_TODAS)).toBe(true);
    expect(escopoAgendaEfetivo(ctx)).toBe('TODAS');
    expect(veTodosNegocios(ctx)).toBe(true);
  });
  it('GESTOR sem concessão fica aberto (legado); com concessão restrita aplica RBAC', () => {
    const sem = resolverPermissoes({
      perfil: PerfilUsuario.GESTOR,
      concedidas: [],
    });
    expect(sem.modo).toBe('comercial');
    expect(escopoAgendaEfetivo(sem)).toBe('TODAS');
    expect(veTodosNegocios(sem)).toBe(true);
    const com = resolverPermissoes({
      perfil: PerfilUsuario.GESTOR,
      concedidas: [PermissaoComercial.ABA_NEGOCIOS],
    });
    expect(com.modo).toBe('comercial');
    if (com.modo !== 'comercial') return;
    expect(com.chaves.has(PermissaoComercial.VER_CUSTOS)).toBe(false);
    expect(escopoAgendaEfetivo(com)).toBe('PROPRIAS');
    expect(veTodosNegocios(com)).toBe(false);
  });
  it('escopo agenda: ENTREGAS e TODAS', () => {
    const entregas = resolverPermissoes({
      perfil: PerfilUsuario.VENDEDOR,
      concedidas: [PermissaoComercial.ESCOPO_AGENDA_ENTREGAS],
    });
    expect(escopoAgendaEfetivo(entregas)).toBe('ENTREGAS');
    const todas = resolverPermissoes({
      perfil: PerfilUsuario.VENDEDOR,
      concedidas: [PermissaoComercial.ESCOPO_AGENDA_TODAS],
    });
    expect(escopoAgendaEfetivo(todas)).toBe('TODAS');
  });
  it('normaliza escopos de agenda mutuamente exclusivos', () => {
    const n = normalizarChavesPermissao([
      PermissaoComercial.ESCOPO_AGENDA_TODAS,
      PermissaoComercial.ESCOPO_AGENDA_PROPRIAS,
      PermissaoComercial.VER_CUSTOS,
    ]);
    expect(n).toContain(PermissaoComercial.ESCOPO_AGENDA_TODAS);
    expect(n).not.toContain(PermissaoComercial.ESCOPO_AGENDA_PROPRIAS);
    expect(n).toContain(PermissaoComercial.VER_CUSTOS);
  });
  it('menu COMERCIAL filtra por ABA_*', () => {
    const todos = itensNavegacaoComercial({
      podeCatalogo: true,
      podeConfigurar: true,
      chavesComerciais: [PermissaoComercial.ABA_VISAO_GERAL, PermissaoComercial.ABA_NEGOCIOS],
    });
    expect(todos.map((i) => i.id)).toEqual(['dashboard', 'pipeline']);
  });
  it('sem filtro de aba (chaves null) devolve menu completo', () => {
    const itens = itensNavegacaoComercial({
      podeCatalogo: true,
      podeConfigurar: true,
      chavesComerciais: null,
    });
    expect(itens.some((i) => i.id === 'clientes')).toBe(true);
    expect(itens.some((i) => i.id === 'conversas')).toBe(false);
  });
});
