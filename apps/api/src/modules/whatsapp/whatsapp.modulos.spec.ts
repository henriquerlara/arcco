import { describe, expect, it, vi } from 'vitest';
import { WhatsAppService } from './whatsapp.service';

describe('WhatsApp desligado também impede inbound público de criar dados', () => {
  it('ignora webhook/poller antes de criar contato, conversa, mensagem ou acionar bot', async () => {
    const prisma = {
      conexaoWhatsApp: { findUnique: vi.fn(async () => ({ id: 'w', empresaId: 'a' })) },
    };
    const platform = {
      empresa: { findUnique: vi.fn(async () => ({ modulos: { whatsapp: false } })) },
    };
    const conversas = { resolverOuCriar: vi.fn() };
    const mensagens = { registrar: vi.fn() };
    const servico = new WhatsAppService(
      prisma as never,
      platform as never,
      conversas as never,
      mensagens as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      servico.processarMensagemRecebida({
        nomeInstancia: 'a',
        telefone: '11999999999',
        texto: 'Olá',
      }),
    ).resolves.toMatchObject({ ignorada: true, conversaId: null, respostasBot: 0 });
    expect(conversas.resolverOuCriar).not.toHaveBeenCalled();
    expect(mensagens.registrar).not.toHaveBeenCalled();
  });
});
