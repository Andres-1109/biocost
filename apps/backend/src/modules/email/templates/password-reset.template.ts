export interface PasswordResetParams {
  name: string;
  resetUrl: string;
  expiresInMinutes: number;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Email copy is in Spanish: it is user-facing text for Colombian producers.
export function passwordResetTemplate({
  name,
  resetUrl,
  expiresInMinutes,
}: PasswordResetParams) {
  const safeName = escapeHtml(name);
  const safeUrl = escapeHtml(resetUrl);

  return {
    subject: 'Restablece tu contraseña de Biocost',
    text: [
      `Hola ${name},`,
      '',
      'Recibimos una solicitud para restablecer tu contraseña de Biocost.',
      `Abre este enlace (válido por ${expiresInMinutes} minutos y de un solo uso):`,
      resetUrl,
      '',
      'Si no fuiste tú, ignora este correo; tu contraseña no cambiará.',
    ].join('\n'),
    html: `<!doctype html>
<html lang="es">
  <body style="margin:0;background:#f8fafb;font-family:Arial,Helvetica,sans-serif;color:#2e2e2e">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 0">
      <tr><td align="center">
        <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #d6dadc;border-radius:10px;padding:32px">
          <tr><td>
            <h1 style="margin:0 0 16px;font-size:20px;color:#2b78ad">Restablece tu contraseña</h1>
            <p style="margin:0 0 12px">Hola ${safeName},</p>
            <p style="margin:0 0 24px">Recibimos una solicitud para restablecer tu contraseña de Biocost.</p>
            <p style="margin:0 0 24px">
              <a href="${safeUrl}" style="display:inline-block;background:#2b78ad;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">Restablecer contraseña</a>
            </p>
            <p style="margin:0 0 12px;font-size:13px;color:#5b6468">El enlace es válido por ${expiresInMinutes} minutos y solo puede usarse una vez.</p>
            <p style="margin:0;font-size:13px;color:#5b6468">Si no fuiste tú, ignora este correo; tu contraseña no cambiará.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
  };
}
