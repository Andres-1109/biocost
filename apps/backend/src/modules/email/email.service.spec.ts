import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';
import { EmailService } from './email.service.js';

const sendMock = vi.fn();

vi.mock('resend', () => ({
  Resend: vi.fn(function () {
    return { emails: { send: sendMock } };
  }),
}));

const makeService = (env: Record<string, string>) =>
  new EmailService(
    new ConfigService({
      EMAIL_FROM: 'Biocost <no-reply@biocost.test>',
      ...env,
    }),
  );

describe('EmailService', () => {
  beforeEach(() => sendMock.mockReset());

  it('sends through Resend and returns the message id', async () => {
    sendMock.mockResolvedValue({ data: { id: 'msg_1' }, error: null });
    const service = makeService({ RESEND_API_KEY: 're_test' });

    await expect(
      service.send({ to: 'a@b.co', subject: 'Hi', html: '<p>Hi</p>' }),
    ).resolves.toBe('msg_1');
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Biocost <no-reply@biocost.test>',
        to: 'a@b.co',
      }),
    );
  });

  it('maps provider errors to 503, never 500', async () => {
    sendMock.mockResolvedValue({
      data: null,
      error: { name: 'validation_error', message: 'bad from' },
    });
    const service = makeService({ RESEND_API_KEY: 're_test' });

    await expect(
      service.send({ to: 'a@b.co', subject: 'Hi', html: 'x' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('builds the password reset email with an escaped name and the link', async () => {
    sendMock.mockResolvedValue({ data: { id: 'msg_2' }, error: null });
    const service = makeService({ RESEND_API_KEY: 're_test' });

    await service.sendPasswordResetEmail('a@b.co', {
      name: '<script>x</script>',
      resetUrl: 'https://app.test/reset?token=abc',
      expiresInMinutes: 30,
    });

    const payload = sendMock.mock.calls[0][0];
    expect(payload.subject).toContain('contraseña');
    expect(payload.html).toContain('https://app.test/reset?token=abc');
    expect(payload.html).not.toContain('<script>');
    expect(payload.text).toContain('30 minutos');
  });

  it('logs instead of sending when no API key is configured', async () => {
    const service = makeService({});
    await expect(
      service.send({ to: 'a@b.co', subject: 'Hi', html: 'x' }),
    ).resolves.toBe('dev-not-sent');
    expect(sendMock).not.toHaveBeenCalled();
  });
});
