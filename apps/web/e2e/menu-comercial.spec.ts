import { expect, test, type Browser, type Page } from '@playwright/test';
import { urlDaApi } from './ambiente';

/**
 * Produto comercial unificado — menu único para todas as empresas.
 * Requer API + Vite e as duas demos (a segunda é criada com SEED_SO_CONCRETO=1).
 */
const EMAIL = process.env.E2E_EMAIL ?? 'proprietario.iluminacao@demo.arcco.local';
const EMAIL_ALT = process.env.E2E_EMAIL_COMERCIAL ?? 'proprietario.concreto@demo.arcco.local';
const SENHA = process.env.E2E_SENHA ?? 'Arcco@123';

let navegadorPronto = false;

async function apiViva(): Promise<boolean> {
  try {
    const r = await fetch(`${urlDaApi()}/api/autenticacao/eu`);
    return r.ok || r.status === 401;
  } catch {
    return false;
  }
}

async function entrar(page: Page, email: string) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.locator('#senha').fill(SENHA);
  await page.getByRole('button', { name: 'Acessar minha operação', exact: true }).click();
  await expect(page).toHaveURL(/\/app\//, { timeout: 20_000 });
}

function item(page: Page, nome: string) {
  return page.getByRole('link', { name: nome, exact: true });
}

test.describe('menu comercial unificado', () => {
  test.beforeAll(async () => {
    navegadorPronto = await apiViva();
  });

  test.beforeEach(async () => {
    test.skip(!navegadorPronto, 'API indisponível — menu unificado não executado.');
  });

  test('todas as empresas veem o menu único (sem Conversas/Pessoas/Projetos)', async ({ page }) => {
    await entrar(page, EMAIL);
    for (const nome of [
      'Visão geral',
      'Negócios',
      'Agenda',
      'Clientes',
      'Parceiros',
      'Estoque',
      'Fornecedores',
      'Configurações',
    ]) {
      await expect(item(page, nome)).toBeVisible();
    }
    for (const nome of ['Conversas', 'Pessoas', 'Projetos']) {
      await expect(item(page, nome)).toHaveCount(0);
    }
  });

  test('rotas legadas redirecionam; clientes e parceiros abrem', async ({ page }) => {
    await entrar(page, EMAIL);
    for (const rota of [
      '/app/conversas',
      '/app/obras',
      '/app/configuracoes/whatsapp',
      '/app/configuracoes/chatbot',
    ]) {
      await page.goto(rota);
      await expect(page).toHaveURL(/\/app\/dashboard/);
    }
    await page.goto('/app/contatos');
    await expect(page).toHaveURL(/\/app\/clientes$/);
    await page.goto('/app/clientes');
    await expect(page.getByRole('heading', { name: 'Clientes' })).toBeVisible();
    await page.goto('/app/parceiros');
    await expect(page.getByRole('heading', { name: 'Parceiros' })).toBeVisible();
    await page.goto('/app/fornecedores');
    await expect(page).toHaveURL(/\/app\/fornecedores/);
    await page.goto('/app/fiscal');
    await expect(page).toHaveURL(/\/app\/dashboard/);
    await expect(item(page, 'Fiscal')).toHaveCount(0);
  });

  test('estoque mostra consultas e o acesso aos fornecedores', async ({ page }) => {
    await entrar(page, EMAIL);
    await page.goto('/app/estoque');
    await expect(page.getByRole('button', { name: 'Produtos e saldo' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Movimentações' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Fornecedores' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lista de compra' })).toBeVisible();
    await page.getByRole('button', { name: 'Fornecedores', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Ir para Fornecedores' })).toBeVisible();
  });

  test('menu é o mesmo em empresas diferentes', async ({ browser }) => {
    const a = await sessao(browser, EMAIL);
    const b = await sessao(browser, EMAIL_ALT);
    await expect(item(a, 'Clientes')).toBeVisible();
    await expect(item(b, 'Clientes')).toBeVisible();
    await expect(item(a, 'Conversas')).toHaveCount(0);
    await expect(item(b, 'Conversas')).toHaveCount(0);
    await a.context().close();
    await b.context().close();
  });
});

async function sessao(browser: Browser, email: string): Promise<Page> {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await entrar(page, email);
  return page;
}
