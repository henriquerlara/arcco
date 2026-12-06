import { expect, test, type Page } from '@playwright/test';
import { GRUPOS_PERMISSAO_UI, normalizarModulosEmpresa, permissoesDoTeto } from '@arcco/contratos';
/** A segurança HTTP real é exercitada no teste Nest; aqui verificamos as portas da UI. */
async function comercial(
  page: Page,
  opcoes: {
    modulos?: Record<string, boolean>;
    chaves?: string[];
    perfil?: string;
  } = {},
) {
  const modulos = normalizarModulosEmpresa(opcoes.modulos);
  const teto = permissoesDoTeto(modulos);
  const pedidos: string[] = [];
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, '');
    pedidos.push(path);
    let dados: unknown = [];
    if (path === '/autenticacao/eu')
      dados = {
        usuario: { id: 'gestor', nome: 'Helena', perfil: opcoes.perfil ?? 'PROPRIETARIO' },
        empresa: {
          id: 'a',
          nome: 'Loja A',
          segmento: 'ILUMINACAO',
          onboardingConcluido: true,
          modulos,
        },
        permissoesComerciais: opcoes.chaves ?? null,
      };
    else if (path === '/dashboard/metricas')
      dados = { modo: 'comercial', indicadores: {}, alertas: [], parceiros: [], funil: [] };
    else if (path === '/atividades/resumo-agenda')
      dados = { atrasadas: [], hoje: [], totalAtrasadas: 0, totalHoje: 0 };
    else if (path === '/empresa') dados = { nome: 'Loja A', configuracoes: {} };
    else if (path === '/usuarios')
      dados = [
        {
          id: 'vend',
          nome: 'Rafael',
          email: 'rafael@loja.test',
          perfil: 'VENDEDOR',
          ativo: true,
          permissoesConcedidas: ['ABA_NEGOCIOS'],
        },
      ];
    else if (path === '/permissoes/catalogo')
      dados = {
        chaves: [...teto],
        grupos: GRUPOS_PERMISSAO_UI.map((g) => ({
          ...g,
          chaves: g.chaves.filter((c) => teto.has(c)),
        })).filter((g) => g.chaves.length),
      };
    else if (path === '/permissoes/usuarios/vend')
      dados = { concedidas: ['ABA_NEGOCIOS'], efetivas: ['ABA_NEGOCIOS'] };
    else if (path === '/permissoes/conjuntos') dados = [];
    await route.fulfill({ json: { dados } });
  });
  return pedidos;
}
test('proprietário vê só módulos ligados, e URL direta não carrega telas desligadas', async ({
  page,
}) => {
  const pedidos = await comercial(page, {
    modulos: {
      fiscal: false,
      estoque: false,
      parceiros: false,
      agenda: false,
      config_avancada: false,
    },
  });
  await page.goto('/app/dashboard');
  for (const nome of ['Visão geral', 'Negócios', 'Clientes', 'Configurações'])
    await expect(page.getByRole('link', { name: nome, exact: true })).toBeVisible();
  for (const nome of ['Fiscal', 'Estoque', 'Fornecedores', 'Parceiros', 'Agenda'])
    await expect(page.getByRole('link', { name: nome, exact: true })).toHaveCount(0);
  for (const path of [
    'fiscal',
    'produtos',
    'estoque',
    'fornecedores',
    'parceiros',
    'agenda',
    'conversas',
    'configuracoes/fiscal',
    'configuracoes/funil',
    'configuracoes/campos',
  ]) {
    await page.goto(`/app/${path}`);
    await expect(page).toHaveURL(/\/app\/dashboard$/);
  }
  await page.goto('/app/configuracoes/empresa');
  await expect(page.getByRole('link', { name: 'Equipe', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Nota fiscal', exact: true })).toHaveCount(0);
  await expect(page.getByText('Avançado', { exact: true })).toHaveCount(0);
  expect(
    pedidos.some((p) =>
      /^\/(fiscal|produtos|fornecedores|atividades|funil|campos-personalizados)/.test(p),
    ),
  ).toBe(false);
});
test('módulo ligado também exige a permissão da aba do funcionário', async ({ page }) => {
  await comercial(page, {
    perfil: 'VENDEDOR',
    modulos: { fiscal: true },
    chaves: ['ABA_NEGOCIOS'],
  });
  await page.goto('/app/dashboard');
  await expect(page.getByRole('link', { name: 'Negócios', exact: true })).toBeVisible();
  for (const nome of ['Clientes', 'Estoque', 'Fiscal'])
    await expect(page.getByRole('link', { name: nome, exact: true })).toHaveCount(0);
  await page.goto('/app/produtos');
  await expect(page).toHaveURL(/\/app\/dashboard$/);
  await page.goto('/app/estoque');
  await expect(page).toHaveURL(/\/app\/dashboard$/);
});
test('gestor distribui permissões sem grupos de módulos desligados nem switches da plataforma', async ({
  page,
}) => {
  await comercial(page, {
    perfil: 'GESTOR',
    modulos: { fiscal: false, estoque: false, parceiros: false },
  });
  await page.goto('/app/configuracoes/equipe');
  await page.getByRole('button', { name: 'Permissões', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Acessar Negócios', { exact: true })).toBeVisible();
  for (const texto of [
    'Emitir NF-e e enviar documentos por e-mail',
    'Ajustar estoque',
    'Consultar e confirmar comissões',
  ])
    await expect(dialog.getByText(texto, { exact: true })).toHaveCount(0);
  await expect(dialog).not.toContainText(/EMITIR_NF|VER_COMISSOES|ABA_NEGOCIOS/);
  await expect(page.getByRole('switch')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /plataforma/i })).toHaveCount(0);
});
test('console autentica à parte e salva módulos com core fixo', async ({ page }) => {
  let autenticado = false;
  const acessos: string[] = [];
  const escritas: unknown[] = [];
  const modulos = normalizarModulosEmpresa();
  const empresa = {
    id: 'a',
    nome: 'Loja A',
    nomeFantasia: null,
    segmento: 'OUTRO',
    ativa: true,
    limiteUsuarios: null,
    usuariosAtivos: 1,
    usuariosTotal: 1,
    onboardingConcluido: true,
    modulos,
    usuarios: [],
  };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/api/, '');
    acessos.push(path);
    if (path === '/plataforma/sessao' && !autenticado) {
      await route.fulfill({
        status: 401,
        json: { erro: { codigo: 'NAO_AUTENTICADO', mensagem: 'Entre na plataforma' } },
      });
      return;
    }
    let dados: unknown = {};
    if (path === '/plataforma/entrar') {
      expect(req.postDataJSON()).toEqual({ email: 'operador@arcco.test', senha: 'senha-de-teste' });
      autenticado = true;
      dados = { email: 'operador@arcco.test' };
    } else if (path === '/plataforma/empresas') dados = [empresa];
    else if (path === '/plataforma/empresas/a') dados = empresa;
    else if (path.endsWith('/modulos')) {
      escritas.push(req.postDataJSON());
      dados = { ...empresa, modulos: req.postDataJSON().modulos };
    } else if (path === '/plataforma/sair') autenticado = false;
    await route.fulfill({ json: { dados } });
  });
  await page.goto('/plataforma');
  await expect(page.getByRole('heading', { name: 'Acesso do operador ARCCO' })).toBeVisible();
  await page.getByLabel('E-mail do operador').fill('operador@arcco.test');
  await page.getByLabel('Senha do operador').fill('senha-de-teste');
  await page.getByRole('button', { name: 'Acessar plataforma' }).click();
  await page.getByRole('button', { name: 'Abrir', exact: true }).click();
  await expect(page.getByRole('switch')).toHaveCount(7);
  await expect(page.getByText('Negócios, orçamentos e pedidos: sempre ligados.')).toBeVisible();
  await page.getByRole('switch', { name: 'Fiscal / NF-e', exact: true }).check();
  await page
    .getByRole('switch', { name: 'Produtos, estoque e fornecedores', exact: true })
    .uncheck();
  await page.getByRole('button', { name: 'Salvar módulos' }).click();
  await expect(page.getByRole('status')).toHaveText('Módulos atualizados.');
  expect(escritas).toEqual([{ modulos: { ...modulos, fiscal: true, estoque: false, core: true } }]);
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Acesso do operador ARCCO' })).toBeVisible();
  expect(acessos.every((p) => p.startsWith('/plataforma/'))).toBe(true);
});
