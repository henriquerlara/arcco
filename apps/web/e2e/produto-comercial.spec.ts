import { expect, test } from '@playwright/test';
import { urlDaApi } from './ambiente';

/** Smoke com a API comercial real; os demais e2e cobrem fluxos com fixtures. */
test('login demo entra no comercial e os destinos removidos retornam 404', async ({
  page,
  request,
}) => {
  const resposta = await request.get(`${urlDaApi()}/api/autenticacao/eu`);
  expect(resposta.status()).toBe(401);
  await page.goto('/entrar');
  await expect(
    page.getByRole('button', { name: 'Acessar minha operação', exact: true }),
  ).toBeVisible();
  await page
    .locator('#email')
    .fill(process.env.E2E_EMAIL ?? 'proprietario.iluminacao@demo.arcco.local');
  await page.locator('#senha').fill(process.env.E2E_SENHA ?? 'Arcco@123');
  await page.getByRole('button', { name: 'Acessar minha operação', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/dashboard$/, { timeout: 20_000 });
  await expect(page.getByRole('link', { name: 'Negócios', exact: true })).toBeVisible();
  await page.goto('/produto-removido/entrar');
  await expect(page.getByText('404', { exact: true })).toBeVisible();
  await expect(page.getByText('A página que você procura não existe ou foi movida.')).toBeVisible();
  for (const path of [
    '/api/produto-removido',
    '/api/produto-removido/inicio',
    '/api/produto-removido/registros',
  ]) {
    expect((await request.get(`${urlDaApi()}${path}`)).status()).toBe(404);
  }
});

test('destino removido também mostra página não encontrada sem sessão', async ({ page }) => {
  await page.goto('/produto-removido/entrar');
  await expect(page.getByText('404', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Acessar minha operação', exact: true }),
  ).toHaveCount(0);
});

test('empresa suspensa fica no login comercial com erro claro', async ({ page }) => {
  await page.route('**/api/autenticacao/eu', (route) =>
    route.fulfill({
      status: 401,
      json: { erro: { codigo: 'NAO_AUTENTICADO', mensagem: 'Sessão expirada' } },
    }),
  );
  await page.route('**/api/autenticacao/renovar', (route) =>
    route.fulfill({
      status: 401,
      json: { erro: { codigo: 'NAO_AUTENTICADO', mensagem: 'Sessão expirada' } },
    }),
  );
  await page.route('**/api/autenticacao/entrar', (route) =>
    route.fulfill({
      status: 403,
      json: {
        erro: {
          codigo: 'SEM_PERMISSAO',
          mensagem: 'Esta empresa está suspensa. Fale com o suporte ARCCO.',
        },
      },
    }),
  );
  await page.goto('/entrar');
  await page.locator('#email').fill('conta.legada@demo.test');
  await page.locator('#senha').fill('senha-de-teste');
  await page.getByRole('button', { name: 'Acessar minha operação', exact: true }).click();
  await expect(
    page.getByText('Esta empresa está suspensa. Fale com o suporte ARCCO.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/entrar$/);
});
