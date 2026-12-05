import { expect, test, type Page } from '@playwright/test';
import { urlDaApi } from './ambiente';

/** três sub-abas Fiscal (COMERCIAL). Requer API. */

const API_URL = urlDaApi();
const SENHA = process.env.E2E_SENHA ?? 'Arcco@123';
const EMAIL_PRINCIPAL = process.env.E2E_EMAIL_PRINCIPAL ?? 'proprietario.concreto@demo.arcco.local';
const EMAIL_SECUNDARIO = process.env.E2E_EMAIL ?? 'proprietario.iluminacao@demo.arcco.local';

async function apiDisponivel(): Promise<boolean> {
  try {
    const controlador = new AbortController();
    const timer = setTimeout(() => controlador.abort(), 8000);
    const resposta = await fetch(`${API_URL}/api/autenticacao/eu`, { signal: controlador.signal });
    clearTimeout(timer);
    return !!resposta;
  } catch {
    return false;
  }
}

async function entrar(page: Page, email: string): Promise<void> {
  await page.context().clearCookies();
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.locator('#senha').fill(SENHA);
  await page.getByRole('button', { name: 'Acessar minha operação' }).click();
  await page.waitForURL(/\/app\//, { timeout: 15_000 });
}

test.describe('Fiscal abas', () => {
  test.describe.configure({ mode: 'serial' });
  let pronto = false;

  test.beforeAll(async () => {
    pronto = await apiDisponivel();
    if (!pronto) return;
  });

  test.afterAll(async () => {
    if (!pronto) return;
  });

  test('três sub-abas em /app/fiscal', async ({ page }) => {
    test.skip(!pronto, 'API indisponível — SKIP Playwright ');
    await entrar(page, EMAIL_PRINCIPAL);
    await page.goto('/app/fiscal');
    await expect(page.getByRole('heading', { name: 'Fiscal' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('tab', { name: 'Notas emitidas' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Notas de entrada' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Pendentes de emissão' })).toBeVisible();

    await page.getByRole('tab', { name: 'Notas de entrada' }).click();
    await expect(page).toHaveURL(/aba=entrada/);

    await page.getByRole('tab', { name: 'Pendentes de emissão' }).click();
    await expect(page).toHaveURL(/aba=pendentes/);
  });

  test('segunda empresa também oferece Fiscal quando o módulo está ligado', async ({ page }) => {
    test.skip(!pronto, 'API indisponível — SKIP Playwright ');
    await entrar(page, EMAIL_SECUNDARIO);
    await expect(page.getByRole('link', { name: 'Fiscal' })).toBeVisible();
  });
});
