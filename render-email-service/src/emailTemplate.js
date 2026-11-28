function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBRL(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 'R$ 997,00';
  return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatBillingLabel(billingType, installmentCount) {
  if (billingType === 'PIX') return 'Pix à vista';
  if (billingType === 'BOLETO') return 'Boleto Bancário';
  if (billingType === 'CREDIT_CARD') {
    const count = Number.parseInt(String(installmentCount ?? 1), 10);
    return count > 1 ? `Cartão de Crédito (${count}x sem juros)` : 'Cartão de Crédito (à vista)';
  }
  return 'Pagamento Online';
}

/**
 * Builds subject, HTML and plain-text confirmation email for CaLL Online.
 */
export function buildPaymentConfirmationEmail({
  studentName,
  paymentId,
  externalReference,
  billingType,
  installmentCount,
  value,
  confirmedDate,
  invoiceUrl,
  firstAccessUrl,
  supportWhatsappUrl = 'https://wa.me/5584981090299',
}) {
  const firstName = String(studentName || 'Aluno(a)').trim().split(/\s+/)[0];
  const orderCode = externalReference || paymentId || 'CALL-ONLINE';
  const methodLabel = formatBillingLabel(billingType, installmentCount);
  const amountLabel = formatBRL(value);
  const dateLabel = confirmedDate || new Date().toLocaleDateString('pt-BR');

  const safeFirstName = escapeHtml(firstName);
  const safeStudentName = escapeHtml(studentName || 'Aluno(a)');
  const safeOrderCode = escapeHtml(orderCode);
  const safeMethod = escapeHtml(methodLabel);
  const safeAmount = escapeHtml(amountLabel);
  const safeDate = escapeHtml(dateLabel);
  const safeWhatsapp = escapeHtml(
    `${supportWhatsappUrl}?text=${encodeURIComponent(
      `Olá! Recebi a confirmação do meu pagamento (${orderCode}) e quero acessar a plataforma CaLL Online.`
    )}`
  );
  const safeInvoiceUrl = invoiceUrl ? escapeHtml(invoiceUrl) : '';
  const safeFirstAccessUrl = firstAccessUrl ? escapeHtml(firstAccessUrl) : '';

  const subject = `Matrícula confirmada no CaLL Online • Pedido ${orderCode}`;

  const text = [
    `Olá, ${firstName}!`,
    '',
    'Seu pagamento foi confirmado e sua matrícula no CaLL Online (Turma 2026/2027) está garantida!',
    '',
    `Aluno(a): ${studentName || 'Aluno(a)'}`,
    `Código da matrícula: ${orderCode}`,
    `Forma de pagamento: ${methodLabel}`,
    `Valor: ${amountLabel}`,
    `Data da confirmação: ${dateLabel}`,
    '',
    firstAccessUrl
      ? `Crie sua senha de acesso ao Portal do Aluno: ${firstAccessUrl}`
      : 'Acesse o Portal do Aluno com seu e-mail e senha: https://sistema-call.web.app/aluno',
    'Suporte pedagógico via WhatsApp:',
    `${supportWhatsappUrl}`,
    invoiceUrl ? `Comprovante Asaas: ${invoiceUrl}` : '',
    '',
    'Você conta com 7 dias de garantia incondicional.',
    'Bons estudos!',
    'Equipe CaLL - Centro de Aperfeiçoamento de Língua e Linguagem',
  ]
    .filter(Boolean)
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0; padding:0; background-color:#06090E; font-family:'Plus Jakarta Sans', Arial, sans-serif; color:#E2E8F0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#06090E; padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px; background-color:#0F1622; border:1px solid #1E293B; border-radius:16px; overflow:hidden;">
          <tr>
            <td style="padding:28px 32px; background:linear-gradient(135deg, #071A8C 0%, #0F1622 100%); border-bottom:1px solid #1E293B;">
              <span style="display:inline-block; background:#29D9C2; color:#052924; font-size:11px; font-weight:800; padding:4px 10px; border-radius:999px; letter-spacing:0.6px; text-transform:uppercase;">
                CaLL Online • Pagamento Confirmado
              </span>
              <h1 style="margin:14px 0 6px; font-size:24px; line-height:1.25; color:#FFFFFF;">
                Parabéns, ${safeFirstName}! Sua vaga está garantida.
              </h1>
              <p style="margin:0; font-size:14px; color:#CBD5E1;">
                Recebemos a confirmação da sua matrícula na plataforma CaLL Online (Redação + Linguagens).
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#06090E; border:1px solid #1E293B; border-radius:12px; padding:16px 20px;">
                <tr>
                  <td style="padding:6px 0; font-size:13px; color:#94A3B8;">Aluno(a)</td>
                  <td align="right" style="padding:6px 0; font-size:13px; font-weight:700; color:#FFFFFF;">${safeStudentName}</td>
                </tr>
                <tr>
                  <td style="padding:6px 0; font-size:13px; color:#94A3B8;">Código da matrícula</td>
                  <td align="right" style="padding:6px 0; font-size:13px; font-weight:700; color:#29D9C2;">${safeOrderCode}</td>
                </tr>
                <tr>
                  <td style="padding:6px 0; font-size:13px; color:#94A3B8;">Forma de pagamento</td>
                  <td align="right" style="padding:6px 0; font-size:13px; font-weight:600; color:#FFFFFF;">${safeMethod}</td>
                </tr>
                <tr>
                  <td style="padding:6px 0; font-size:13px; color:#94A3B8;">Valor</td>
                  <td align="right" style="padding:6px 0; font-size:14px; font-weight:800; color:#10B981;">${safeAmount}</td>
                </tr>
                <tr>
                  <td style="padding:6px 0; font-size:13px; color:#94A3B8;">Confirmação</td>
                  <td align="right" style="padding:6px 0; font-size:13px; color:#E2E8F0;">${safeDate}</td>
                </tr>
              </table>

              <p style="margin:22px 0 18px; font-size:14px; line-height:1.6; color:#CBD5E1;">
                Nosso time já está pronto para liberar seu acesso completo às aulas, laboratório de temas, Lock In e correções com áudio em até 72h.
              </p>

              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto;">
                <tr>
                  ${
                    safeFirstAccessUrl
                      ? `<td style="border-radius:10px; background-color:#29D9C2;">
                           <a href="${safeFirstAccessUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block; padding:13px 22px; font-size:14px; font-weight:800; color:#052924; text-decoration:none;">
                             Criar senha e acessar portal
                           </a>
                         </td>
                         <td style="width:10px;"></td>`
                      : ''
                  }
                  <td style="border-radius:10px; background-color:#10B981;">
                    <a href="${safeWhatsapp}" target="_blank" rel="noopener noreferrer" style="display:inline-block; padding:13px 24px; font-size:14px; font-weight:800; color:#022B14; text-decoration:none;">
                      Falar no WhatsApp
                    </a>
                  </td>
                  ${
                    safeInvoiceUrl
                      ? `<td style="width:10px;"></td>
                         <td style="border-radius:10px; border:1px solid #29D9C2;">
                           <a href="${safeInvoiceUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block; padding:12px 18px; font-size:13px; font-weight:700; color:#29D9C2; text-decoration:none;">
                             Ver comprovante
                           </a>
                         </td>`
                      : ''
                  }
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px; background-color:#0A0F17; border-top:1px solid #1E293B; font-size:12px; color:#64748B; text-align:center;">
              Você conta com 7 dias de garantia incondicional • CaLL Cursos Isolados • Natal/RN
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}
