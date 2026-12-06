import { expect, test, type Page } from '@playwright/test';
/** Regressões de UX com API interceptada: não acessa dados reais nem emite documentos. */
async function preparar(
  page: Page,
  opcoes: {
    simulacao?: boolean;
    comissoes?: boolean;
    dadosFiscaisCompletos?: boolean;
    notaSimulada?: boolean;
    perfil?: string;
    modulos?: Record<string, boolean>;
  } = {},
) {
  const simulacao = opcoes.simulacao ?? true;
  const usuario = { id: 'vendedor', nome: 'Helena', perfil: opcoes.perfil ?? 'PROPRIETARIO' };
  const empresa = {
    id: 'demo',
    nome: 'Loja',
    segmento: 'ILUMINACAO',
    onboardingConcluido: true,
    modulos: {
      core: true,
      agenda: true,
      clientes: true,
      parceiros: true,
      estoque: true,
      fiscal: true,
      whatsapp: false,
      config_avancada: true,
      ...opcoes.modulos,
    },
  };
  const etapa = {
    id: 'aberto',
    nome: 'Orçamento em aberto',
    chaveSistema: 'ORCAMENTO_EM_ABERTO',
    tipo: 'ABERTA',
    ativo: true,
  };
  const item = {
    id: 'item',
    itemPedidoId: 'item',
    nome: 'Spot',
    nomeFiscalPadrao: 'Spot',
    produtoId: 'spot',
    quantidade: 1,
    quantidadeVendida: 1,
    quantidadeDisponivel: 1,
    precoUnitario: 100,
    totalLinha: 100,
    unidade: 'un',
    ncm: '94051000',
    origemFiscal: '0',
    avulso: false,
  };
  const orcamento = {
    id: 'orc',
    numero: 'ORC-0001',
    status: 'RASCUNHO',
    versao: 1,
    total: 100,
    subtotal: 100,
    itens: [item],
    criadoEm: '2026-11-08T12:00:00Z',
    descontoValor: 0,
  };
  const negocio = {
    id: 'neg',
    codigo: 'NEG-0001',
    titulo: 'Marina — Apartamento',
    prioridade: 'MEDIA',
    etapa,
    orcamentos: [orcamento],
    descricao: 'Iluminação da sala',
    obra: { id: 'obra-legada', nome: 'Projeto legado' },
    eventos: [],
    historicoEtapas: [],
  };
  const pedido = {
    id: 'ped',
    numero: 'PED-0001',
    total: 100,
    valorRecebido: 0,
    comissao: { status: 'A_PAGAR', valorComissao: 10 },
    status: 'CONFIRMADO',
    checklist: [
      {
        id: 'pag',
        tipo: 'PAGAMENTO_RECEBIDO',
        rotulo: 'Pagamento recebido',
        aplicavel: true,
        automatico: false,
        concluido: false,
        ordem: 0,
      },
    ],
  };
  const campos = [
    {
      id: 'existente',
      entidade: 'CONTATO',
      chave: 'prazo_desejado',
      rotulo: 'Prazo desejado',
      tipo: 'TEXTO',
      obrigatorio: false,
    },
  ];
  const escritas: Array<{
    caminho: string;
    corpo: Record<string, unknown>;
  }> = [];
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const caminho = new URL(req.url()).pathname.replace(/^\/api/, '');
    let dados: unknown = [];
    if (caminho === '/pedidos') {
      await route.fulfill({
        json: {
          dados: [pedido],
          paginacao: { pagina: 1, porPagina: 20, total: 1, totalPaginas: 1 },
        },
      });
      return;
    }
    if (req.method() !== 'GET' && req.method() !== 'OPTIONS') {
      escritas.push({ caminho, corpo: req.postDataJSON() as Record<string, unknown> });
    }
    if (caminho === '/autenticacao/eu')
      dados = {
        usuario,
        empresa,
        permissoesComerciais:
          opcoes.comissoes === false
            ? ['ABA_NEGOCIOS', 'ABA_FISCAL', 'EMITIR_NF', 'CONVERTER_PEDIDO']
            : null,
      };
    else if (caminho === '/empresa') dados = empresa;
    else if (caminho === '/dashboard/metricas')
      dados = {
        modo: 'comercial',
        indicadores: {
          faturamento: 100,
          vendasConcluidas: 1,
          taxaConversaoNegocio: 1,
          orcamentosAbertos: { quantidade: 1, valor: 100 },
          ticketMedio: 100,
        },
        alertas: [],
        parceiros: [
          {
            parceiroId: 'par',
            nome: 'Projeto Luz',
            tipoParceiro: 'ARQUITETO_DESIGNER',
            quantidadePedidos: 1,
            valorVendido: 100,
          },
        ],
        funil: [],
      };
    else if (caminho === '/produtos/estoque/movimentacoes')
      dados = [
        {
          id: 'mov',
          produtoId: 'spot',
          produto: { nome: 'Spot' },
          tipo: 'ENTRADA',
          quantidade: 1,
          saldoApos: 1,
          criadoEm: '2026-11-08T12:00:00Z',
        },
      ];
    else if (caminho === '/empresa/parametros-comerciais')
      dados = {
        diasOrcamentoSemMovimentacao: 7,
        diasChecklistPendente: 7,
        rtPadraoParceiro: 10,
        percentualBaseRtVenda: 100,
        baseRtComissao: 'TOTAL_PEDIDO',
        modelosPagamentoHabilitados: ['PIX_AVISTA'],
        motivosPerda: [{ codigo: 'PRECO', rotulo: 'Preço', exigeDescricao: false }],
        fiscal: {},
        certificado: {
          tokenFocusConfigurado: !simulacao,
          pendenciaP3: 'P3/',
          armazenamentoSegredo: 'FOCUS_NFE_TOKEN no .env',
        },
      };
    else if (caminho === '/integrations/focus-nfe/status')
      dados = {
        modo: simulacao ? 'mock' : 'focus',
        configurado: !simulacao,
        ambiente: 'homologacao',
        mensagem: 'FOCUS_NFE_TOKEN no .env',
      };
    else if (caminho === '/fiscal/status-homologacao')
      dados = {
        modo: simulacao ? 'mock' : 'focus',
        tokenConfigurado: !simulacao,
        p3Completo: false,
        p3Faltando: ['regimeTributario'],
        emissaoRealHabilitada: !simulacao,
        cartaCorrecaoReal: !simulacao,
        emailDanfeReal: !simulacao,
      };
    else if (caminho === '/fiscal/notas-emitidas')
      dados = [
        {
          id: 'nf',
          status: 'AUTORIZADA',
          simulacao: opcoes.notaSimulada ?? simulacao,
          numero: '1',
          serie: '1',
          pedidoNumero: pedido.numero,
          oportunidadeId: 'neg',
          clienteNome: 'Marina',
          valorTotal: 100,
          itens: [],
          eventos: [],
        },
      ];
    else if (caminho === '/notas-fiscais/nf/carta-correcao')
      dados = { mock: simulacao, evento: { numeroSequencia: 1 } };
    else if (caminho === '/notas-fiscais/nf/enviar-email')
      dados = { envioReal: !simulacao, mock: simulacao };
    else if (caminho === '/oportunidades/neg') dados = negocio;
    else if (caminho === '/funil/etapas')
      dados = [
        etapa,
        { id: 'perdido', nome: 'Perdido', tipo: 'PERDIDA', chaveSistema: 'PERDIDO', ativo: true },
      ];
    else if (caminho === '/orcamentos') dados = [orcamento];
    else if (caminho === '/pedidos/oportunidade/neg') dados = [pedido];
    else if (caminho === '/pedidos/ped/comissao/pagar') {
      dados = pedido;
    } else if (caminho === '/pedidos/ped/checklist/pag') {
      pedido.checklist[0]!.concluido = true;
      dados = pedido;
    } else if (caminho === '/pedidos/ped/nfe/preparar')
      dados = {
        numero: pedido.numero,
        statusPedido: pedido.status,
        emissaoRealHabilitada: !simulacao && opcoes.dadosFiscaisCompletos !== false,
        pendencias: simulacao
          ? [
              {
                codigo: 'CERTIFICADO_TOKEN',
                campo: 'FOCUS_NFE_TOKEN',
                mensagem: 'mock /P3',
                onde: '.env',
              },
            ]
          : opcoes.dadosFiscaisCompletos === false
            ? [
                {
                  codigo: 'P3_PARAMETROS',
                  campo: 'parametrosFiscais',
                  mensagem: 'Dados P3 pendentes',
                  onde: '',
                },
              ]
            : [],
        itens: [item],
        notas: [],
      };
    else if (caminho === '/pedidos/ped/emitir-nf')
      dados = {
        id: 'nf',
        status: 'AUTORIZADA',
        numero: '1',
        respostaFocus: simulacao ? { _mock: true } : {},
      };
    else if (caminho === '/pedidos/conversao/previsualizar/orc')
      dados = {
        orcamento,
        outrosOrcamentosAbertos: [{ id: 'orc2', numero: 'ORC-0002', total: 80, status: 'ENVIADO' }],
        comissao: null,
        avisosEstoqueNegativo: [],
      };
    else if (caminho === '/pedidos/converter') dados = pedido;
    else if (caminho.startsWith('/campos-personalizados')) {
      if (req.method() === 'POST') {
        const campo = { ...campos[0]!, ...req.postDataJSON(), id: 'novo' };
        campos.push(campo);
        dados = campo;
      } else if (req.method() === 'PATCH') dados = { ...campos[0], ...req.postDataJSON() };
      else dados = campos;
    }
    await route.fulfill({ json: { dados } });
  });
  return escritas;
}
test('detalhe remove destinos mortos e confirma tarefas sem operação financeira', async ({
  page,
}) => {
  const escritas = await preparar(page);
  await page.goto('/app/oportunidades/neg');
  await expect(page.getByText('Necessidade do cliente', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir conversa' })).toHaveCount(0);
  await expect(page.locator('a[href*="/app/obras"], a[href*="/app/conversas"]')).toHaveCount(0);
  await expect(page.getByText(/^Recebido /)).toHaveCount(0);
  await expect(page.getByText('Itens do orçamento', { exact: true })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Cliente pagou', exact: true }).check();
  await expect.poll(() => escritas.some((e) => e.caminho.endsWith('/checklist/pag'))).toBe(true);
  expect(escritas.some((e) => e.caminho.includes('/pagamentos/'))).toBe(false);
  await page.getByRole('button', { name: 'Marcar comissão como paga', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Marcar comissão como paga?' });
  await expect(dialog).toContainText('todas as comissões pendentes');
  expect(escritas.some((e) => e.caminho.endsWith('/comissao/pagar'))).toBe(false);
  await dialog.getByRole('button', { name: 'Confirmar pagamento externo' }).click();
  await expect.poll(() => escritas.some((e) => e.caminho.endsWith('/comissao/pagar'))).toBe(true);
  await expect(dialog).not.toBeVisible();
});
test('acesso sem comissão não oferece confirmação de comissão', async ({ page }) => {
  const escritas = await preparar(page, { comissoes: false });
  await page.goto('/app/oportunidades/neg');
  await expect(page.getByRole('heading', { name: 'Pedidos', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Marcar comissão como paga' })).toHaveCount(0);
  expect(escritas).toHaveLength(0);
});
test('core permite orçamento avulso sem consultar módulos desligados', async ({ page }) => {
  const acessos: string[] = [];
  await preparar(page, {
    modulos: {
      estoque: false,
      parceiros: false,
      fiscal: false,
      agenda: false,
      config_avancada: false,
    },
  });
  page.on('request', (req) => {
    if (req.url().includes('/api/')) acessos.push(new URL(req.url()).pathname);
  });
  await page.goto('/app/oportunidades/neg');
  await page.getByRole('button', { name: 'Novo orçamento', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Item avulso', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Item novo', exact: true })).toHaveCount(0);
  await expect(dialog.getByText('Produto / busca', { exact: true })).toHaveCount(0);
  expect(
    acessos.some((p) =>
      /\/api\/(produtos|fornecedores|funil|campos-personalizados|atividades|fiscal|integrations\/focus-nfe)/.test(
        p,
      ),
    ),
  ).toBe(false);
});
for (const simulacao of [true, false]) {
  test(`NF-e mantém envio do pedido e identifica ${simulacao ? 'simulação' : 'emissão integrada'}`, async ({
    page,
  }) => {
    const escritas = await preparar(page, { simulacao });
    await page.goto('/app/oportunidades/neg');
    await page.getByRole('button', { name: 'Emitir NF-e' }).click();
    const dialog = page.getByRole('dialog', {
      name: simulacao ? 'Simular NF-e do pedido' : 'Emitir NF-e do pedido',
    });
    await expect(dialog).toBeVisible();
    if (simulacao) {
      await expect(dialog).toContainText('Não emite documento na Sefaz');
      await expect(dialog).not.toContainText('FOCUS_NFE_TOKEN');
    }
    await dialog
      .getByRole('button', { name: simulacao ? /^Simular NF-e/ : /^Enviar NF-e/ })
      .click();
    await expect
      .poll(() => escritas.find((e) => e.caminho.endsWith('/emitir-nf'))?.corpo)
      .toEqual({ itens: [{ itemPedidoId: 'item', quantidade: 1, descricao: 'Spot' }] });
  });
}
test('integração configurada com dados fiscais incompletos não oferece simulação nem envio', async ({
  page,
}) => {
  const escritas = await preparar(page, { simulacao: false, dadosFiscaisCompletos: false });
  await page.goto('/app/oportunidades/neg');
  await page.getByRole('button', { name: 'Emitir NF-e' }).click();
  const dialog = page.getByRole('dialog', { name: 'Emitir NF-e do pedido' });
  await expect(dialog).toContainText('Complete os dados fiscais com o contador');
  await expect(dialog.getByRole('button', { name: /^Enviar NF-e/ })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: /^Simular NF-e/ })).toHaveCount(0);
  expect(escritas.some((e) => e.caminho.endsWith('/emitir-nf'))).toBe(false);
});
test('conversão mantém o modelo e envia o contrato de pagamento existente', async ({ page }) => {
  const escritas = await preparar(page);
  await page.goto('/app/oportunidades/neg');
  await page.getByRole('button', { name: 'Converter em pedido' }).click();
  const dialog = page.getByRole('dialog', { name: 'Converter em pedido' });
  await dialog.getByRole('button', { name: 'Continuar' }).click();
  await expect(dialog).toContainText('Pix à vista');
  await dialog.getByRole('button', { name: 'Continuar' }).click();
  await expect(dialog).toContainText('Enviado');
  await expect(dialog).not.toContainText('ENVIADO');
  await dialog.getByRole('button', { name: 'Continuar' }).click();
  await dialog.getByRole('button', { name: 'Converter', exact: true }).click();
  await expect
    .poll(() => escritas.find((e) => e.caminho === '/pedidos/converter')?.corpo)
    .toEqual({ orcamentoId: 'orc', modeloPagamento: 'PIX_AVISTA', orcamentosSubstituirIds: [] });
});
test('campos geram chave sem colisão e preservam identificador e dados legados ao editar', async ({
  page,
}) => {
  const escritas = await preparar(page);
  await page.goto('/app/configuracoes/campos');
  await expect(page.getByRole('tab', { name: 'Projetos' })).toHaveCount(0);
  await expect(page.getByText('Chatbot', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Novo campo', exact: true }).first().click();
  let dialog = page.getByRole('dialog', { name: 'Novo campo' });
  await expect(dialog.getByText('Chave (interna)')).toHaveCount(0);
  await dialog.getByRole('textbox').first().fill('Prazo desejado');
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect.poll(() => escritas[0]?.corpo.chave).toBe('prazo_desejado_2');
  await expect(dialog).not.toBeVisible();
  await page.getByRole('button', { name: 'Editar Prazo desejado', exact: true }).first().click();
  dialog = page.getByRole('dialog', { name: 'Editar campo' });
  await dialog.getByRole('textbox').first().fill('Data desejada');
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect
    .poll(() => escritas[1]?.corpo)
    .toMatchObject({
      chave: 'prazo_desejado',
      rotulo: 'Data desejada',
    });
});
test('dashboard e configurações usam linguagem comercial e fornecedor tem destino canônico', async ({
  page,
}) => {
  await preparar(page);
  await page.goto('/app/dashboard');
  await expect(page.getByText('Valor em pedidos', { exact: true })).toBeVisible();
  await expect(page.getByText('Pedidos gerados', { exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Arquiteto/Designer', exact: true })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('ARQUITETO_DESIGNER');
  await page.goto('/app/pipeline?vista=lista&lista=pedidos');
  await expect(page.getByRole('cell', { name: 'Confirmado', exact: true })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('CONFIRMADO');
  await page.goto('/app/estoque?aba=movimentacoes');
  await expect(page.getByRole('cell', { name: 'Entrada', exact: true })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('ENTRADA');
  await page.goto('/app/estoque?aba=fornecedores');
  await expect(page.getByRole('button', { name: 'Novo fornecedor' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Ir para Fornecedores' }).click();
  await expect(page).toHaveURL(/\/app\/fornecedores$/);
  await expect(page.getByRole('heading', { name: 'Fornecedores', exact: true })).toBeVisible();
  await page.goto('/app/configuracoes/categorias');
  await expect(page).toHaveURL(/\/app\/configuracoes\/empresa$/);
  await expect(page.getByRole('link', { name: 'Categorias', exact: true })).toHaveCount(0);
  await page.goto('/app/configuracoes/parametros');
  await expect(page.getByText('Pix à vista', { exact: true })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(
    /TOTAL_PEDIDO|PIX_AVISTA|PRECO|FOCUS_NFE_TOKEN|\.env/,
  );
  await page.goto('/app/configuracoes/fiscal');
  await expect(page.getByText('Demonstração — sem emissão real')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/FOCUS_NFE_TOKEN|\.env|regimeTributario/);
});
test('consulta fiscal sem permissão de importação não mostra a chave interna', async ({ page }) => {
  await preparar(page, { comissoes: false });
  await page.goto('/app/fiscal?aba=entrada');
  await expect(
    page.getByText(
      'Seu acesso permite consultar notas já conferidas, mas não importar novas notas.',
    ),
  ).toBeVisible();
  await expect(page.locator('main')).not.toContainText('IMPORTAR_XML');
});
for (const simulacao of [true, false]) {
  for (const notaSimulada of [true, false]) {
    test(`eventos fiscais: integração ${simulacao ? 'demonstrativa' : 'real'} e nota ${notaSimulada ? 'demonstrativa' : 'real'}`, async ({
      page,
    }) => {
      const escritas = await preparar(page, { simulacao, notaSimulada, perfil: 'VENDEDOR' });
      await page.goto('/app/fiscal');
      await page.getByRole('button', { name: 'Detalhes', exact: true }).click();
      const eventos = page.getByTestId('acoes-nfe-eventos');
      if (notaSimulada && !simulacao) {
        await expect(eventos).toContainText('indisponíveis com a integração real ativa');
        await expect(eventos.getByTestId('btn-email')).toHaveCount(0);
        await expect(eventos.getByTestId('btn-cce')).toHaveCount(0);
        expect(escritas).toHaveLength(0);
        return;
      }
      await expect(eventos.getByTestId('btn-email')).toHaveText(
        simulacao ? 'Simular e-mail' : 'Enviar e-mail',
      );
      await eventos.getByTestId('btn-email').click();
      await eventos.getByPlaceholder('cliente@empresa.com').fill('cliente@exemplo.com');
      await eventos
        .getByRole('button', {
          name: simulacao ? 'Simular e-mail de DANFE/XML' : 'Enviar DANFE/XML',
          exact: true,
        })
        .click();
      await expect
        .poll(() => escritas.find((e) => e.caminho.endsWith('/enviar-email'))?.corpo)
        .toEqual({ emails: ['cliente@exemplo.com'] });
      await eventos.getByTestId('btn-cce').click();
      await eventos.getByRole('textbox').fill('Correção demonstrativa da descrição complementar.');
      await eventos.getByRole('checkbox').check();
      await eventos
        .getByRole('button', { name: simulacao ? 'Simular CC-e' : 'Enviar CC-e', exact: true })
        .click();
      await expect
        .poll(() => escritas.find((e) => e.caminho.endsWith('/carta-correcao'))?.corpo)
        .toEqual({ correcao: 'Correção demonstrativa da descrição complementar.' });
    });
  }
}
test('eventos fiscais ficam indisponíveis se o estado da integração não puder ser consultado', async ({
  page,
}) => {
  const escritas = await preparar(page);
  await page.route('**/api/fiscal/status-homologacao', (route) =>
    route.fulfill({ status: 503, json: { mensagem: 'Indisponível' } }),
  );
  await page.goto('/app/fiscal');
  await page.getByRole('button', { name: 'Detalhes', exact: true }).click();
  const eventos = page.getByTestId('acoes-nfe-eventos');
  await expect(eventos).toContainText('Não foi possível confirmar o estado da integração fiscal.');
  await expect(eventos.getByTestId('btn-email')).toHaveCount(0);
  await expect(eventos.getByTestId('btn-cce')).toHaveCount(0);
  expect(escritas).toHaveLength(0);
});
