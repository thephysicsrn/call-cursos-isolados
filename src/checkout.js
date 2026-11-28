import './checkout.css';

const DEFAULT_CLOUD_FUNCTION_URL = 'https://us-central1-sistema-call.cloudfunctions.net/api';
const isFirebaseHosting =
  typeof window !== 'undefined' &&
  /(web\.app|firebaseapp\.com)$/i.test(window.location.hostname);
const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  (isFirebaseHosting ? '/api' : DEFAULT_CLOUD_FUNCTION_URL)
).replace(/\/+$/, '');
const CASH_PRICE = 997.0;
const INSTALLMENT_TOTAL = 1198.8;
const WHATSAPP_NUMBER = '5584981090299';

function formatBRL(value) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function onlyDigits(val) {
  return String(val ?? '').replace(/\D/g, '');
}

function maskCpfCnpj(val) {
  const d = onlyDigits(val).slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

function maskPhone(val) {
  const d = onlyDigits(val).slice(0, 11);
  if (d.length <= 10) {
    return d.replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
  }
  return d.replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
}

function maskCep(val) {
  const d = onlyDigits(val).slice(0, 8);
  return d.replace(/^(\d{5})(\d)/, '$1-$2');
}

function maskCardNumber(val) {
  const d = onlyDigits(val).slice(0, 19);
  return d.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function maskExpiry(val) {
  const d = onlyDigits(val).slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)}/${d.slice(2)}`;
}

function detectCardBrand(number) {
  const d = onlyDigits(number);
  if (!d) return '';
  if (/^4/.test(d)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard';
  if (/^3[47]/.test(d)) return 'Amex';
  if (/^(636368|438935|504175|451416|636297|5067|4576|4011|509)/.test(d)) return 'Elo';
  if (/^(606282|3841)/.test(d)) return 'Hipercard';
  return 'Cartão';
}

function isValidCpf(val) {
  const d = onlyDigits(val);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (len) => {
    let s = 0;
    for (let i = 0; i < len; i += 1) s += Number(d[i]) * (len + 1 - i);
    const m = (s * 10) % 11;
    return m === 10 ? 0 : m;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

function isValidCnpj(val) {
  const d = onlyDigits(val);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (weights) => {
    let s = 0;
    for (let i = 0; i < weights.length; i += 1) s += Number(d[i]) * weights[i];
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return (
    calc([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) &&
    calc([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13])
  );
}

function buildInstallmentOptionsHtml() {
  const opts = [`<option value="1">1x de ${formatBRL(CASH_PRICE)} (à vista)</option>`];
  for (let i = 2; i <= 12; i += 1) {
    const val = Number((INSTALLMENT_TOTAL / i).toFixed(2));
    const selected = i === 12 ? ' selected' : '';
    opts.push(`<option value="${i}"${selected}>${i}x de ${formatBRL(val)} sem juros</option>`);
  }
  return opts.join('');
}

function createModalMarkup() {
  return `
    <div class="co-checkout-backdrop" id="co-checkout-backdrop" role="dialog" aria-modal="true" aria-labelledby="co-checkout-title">
      <div class="co-checkout-modal">
        <div class="co-checkout-header">
          <div>
            <div class="co-checkout-brand">
              <img src="/assets/logo-call-hd.png" alt="CaLL Online" />
              <span class="co-checkout-secure-tag">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                </svg>
                Pagamento Seguro Asaas
              </span>
            </div>
            <h3 class="co-checkout-title" id="co-checkout-title">Matrícula CaLL Online</h3>
            <p class="co-checkout-subtitle">Turma 2026/2027 • 12 meses de acesso + 7 dias de garantia</p>
          </div>
          <button type="button" class="co-checkout-close" id="co-checkout-close" aria-label="Fechar checkout">&times;</button>
        </div>

        <div class="co-order-summary">
          <div>
            <div class="co-order-summary-name">CaLL Online • Redação + Linguagens</div>
            <div class="co-order-summary-meta">Correções com áudio em 72h, Lock In e +120 propostas</div>
          </div>
          <div class="co-order-summary-price">
            <div class="co-order-summary-value" id="co-summary-value">12x de R$ 99,90</div>
            <div class="co-order-summary-note" id="co-summary-note">sem juros no cartão</div>
          </div>
        </div>

        <div id="co-checkout-form-view">
          <div class="co-method-tabs" role="tablist">
            <button type="button" class="co-method-tab active" data-method="PIX">
              <span class="co-method-tab-title">Pix</span>
              <span class="co-method-tab-sub">R$ 997,00 • Imediato</span>
            </button>
            <button type="button" class="co-method-tab" data-method="CREDIT_CARD">
              <span class="co-method-tab-title">Cartão de Crédito</span>
              <span class="co-method-tab-sub">Até 12x de R$ 99,90</span>
            </button>
            <button type="button" class="co-method-tab" data-method="BOLETO">
              <span class="co-method-tab-title">Boleto</span>
              <span class="co-method-tab-sub">R$ 997,00 à vista</span>
            </button>
          </div>

          <form id="co-checkout-form" novalidate>
            <div class="co-form-section-title">Dados do aluno</div>
            <div class="co-form-grid">
              <div class="co-field full">
                <label for="co-name">Nome completo</label>
                <input id="co-name" name="name" type="text" autocomplete="name" placeholder="Ex.: Maria Clara Silva" required />
              </div>
              <div class="co-field">
                <label for="co-email">E-mail para acesso</label>
                <input id="co-email" name="email" type="email" autocomplete="email" placeholder="voce@email.com" required />
              </div>
              <div class="co-field">
                <label for="co-phone">WhatsApp com DDD</label>
                <input id="co-phone" name="mobilePhone" type="tel" autocomplete="tel" placeholder="(84) 99999-9999" required />
              </div>
              <div class="co-field full">
                <label for="co-cpf">CPF (ou CNPJ)</label>
                <input id="co-cpf" name="cpfCnpj" type="text" inputmode="numeric" placeholder="000.000.000-00" required />
              </div>
            </div>

            <div id="co-card-fields" style="display:none;">
              <div class="co-form-section-title">Dados do cartão e cobrança</div>
              <div class="co-form-grid">
                <div class="co-field full">
                  <label for="co-installments">Parcelamento</label>
                  <select id="co-installments" name="installmentCount">
                    ${buildInstallmentOptionsHtml()}
                  </select>
                </div>
                <div class="co-field full">
                  <label for="co-card-number">
                    <span>Número do cartão</span>
                    <span class="co-card-brand-pill" id="co-card-brand" style="display:none;"></span>
                  </label>
                  <input id="co-card-number" type="text" inputmode="numeric" autocomplete="cc-number" placeholder="0000 0000 0000 0000" />
                </div>
                <div class="co-field full">
                  <label for="co-card-holder">Nome impresso no cartão</label>
                  <input id="co-card-holder" type="text" autocomplete="cc-name" placeholder="COMO ESTÁ NO CARTÃO" />
                </div>
                <div class="co-field">
                  <label for="co-card-expiry">Validade (MM/AA)</label>
                  <input id="co-card-expiry" type="text" inputmode="numeric" autocomplete="cc-exp" placeholder="MM/AA" />
                </div>
                <div class="co-field">
                  <label for="co-card-cvv">CVV</label>
                  <input id="co-card-cvv" type="password" inputmode="numeric" autocomplete="cc-csc" maxlength="4" placeholder="123" />
                </div>
                <div class="co-field">
                  <label for="co-cep">CEP da fatura</label>
                  <input id="co-cep" type="text" inputmode="numeric" autocomplete="postal-code" placeholder="59000-000" />
                  <span class="co-field-hint" id="co-cep-hint"></span>
                </div>
                <div class="co-field">
                  <label for="co-address-number">Número</label>
                  <input id="co-address-number" type="text" placeholder="Ex.: 2274" />
                </div>
                <div class="co-field full">
                  <label for="co-address-comp">Complemento (opcional)</label>
                  <input id="co-address-comp" type="text" placeholder="Apto, bloco, sala..." />
                </div>
              </div>
            </div>

            <div class="co-error-banner" id="co-error-banner" role="alert"></div>

            <button type="submit" class="co-submit-btn" id="co-submit-btn">
              <span class="co-spinner" id="co-submit-spinner" style="display:none;"></span>
              <span id="co-submit-label">Gerar QR Code Pix • R$ 997,00</span>
            </button>
          </form>

          <p class="co-checkout-footer-note">
            Ambiente criptografado • Garantia incondicional de 7 dias •
            <a href="https://wa.me/${WHATSAPP_NUMBER}?text=Ol%C3%A1!%20Tenho%20uma%20d%C3%BAvida%20sobre%20a%20matr%C3%ADcula%20no%20CaLL%20Online." target="_blank" rel="noopener noreferrer">Precisa de ajuda?</a>
          </p>
        </div>

        <div id="co-checkout-result-view" class="co-result-panel" style="display:none;"></div>
      </div>
    </div>
  `;
}

export function initCheckout() {
  const triggers = document.querySelectorAll('[data-open-checkout]');
  if (triggers.length === 0) return;

  if (!document.getElementById('co-checkout-backdrop')) {
    document.body.insertAdjacentHTML('beforeend', createModalMarkup());
  }

  const backdrop = document.getElementById('co-checkout-backdrop');
  const closeBtn = document.getElementById('co-checkout-close');
  const formView = document.getElementById('co-checkout-form-view');
  const resultView = document.getElementById('co-checkout-result-view');
  const form = document.getElementById('co-checkout-form');
  const methodTabs = backdrop.querySelectorAll('.co-method-tab');
  const cardFields = document.getElementById('co-card-fields');
  const installmentsSelect = document.getElementById('co-installments');
  const summaryValue = document.getElementById('co-summary-value');
  const summaryNote = document.getElementById('co-summary-note');
  const submitBtn = document.getElementById('co-submit-btn');
  const submitSpinner = document.getElementById('co-submit-spinner');
  const submitLabel = document.getElementById('co-submit-label');
  const errorBanner = document.getElementById('co-error-banner');

  const nameInput = document.getElementById('co-name');
  const emailInput = document.getElementById('co-email');
  const phoneInput = document.getElementById('co-phone');
  const cpfInput = document.getElementById('co-cpf');
  const cardNumberInput = document.getElementById('co-card-number');
  const cardBrandPill = document.getElementById('co-card-brand');
  const cardHolderInput = document.getElementById('co-card-holder');
  const cardExpiryInput = document.getElementById('co-card-expiry');
  const cardCvvInput = document.getElementById('co-card-cvv');
  const cepInput = document.getElementById('co-cep');
  const cepHint = document.getElementById('co-cep-hint');
  const addressNumInput = document.getElementById('co-address-number');
  const addressCompInput = document.getElementById('co-address-comp');

  let selectedMethod = 'PIX';
  let isSubmitting = false;
  let pollTimer = null;

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function showError(msg) {
    errorBanner.textContent = msg;
    errorBanner.classList.add('visible');
  }

  function clearError() {
    errorBanner.textContent = '';
    errorBanner.classList.remove('visible');
  }

  function updateSummaryAndCta() {
    if (selectedMethod === 'PIX') {
      summaryValue.textContent = formatBRL(CASH_PRICE);
      summaryNote.textContent = 'à vista no Pix (aprovação imediata)';
      submitLabel.textContent = `Gerar QR Code Pix • ${formatBRL(CASH_PRICE)}`;
      cardFields.style.display = 'none';
    } else if (selectedMethod === 'BOLETO') {
      summaryValue.textContent = formatBRL(CASH_PRICE);
      summaryNote.textContent = 'à vista no Boleto Bancário';
      submitLabel.textContent = `Gerar Boleto Bancário • ${formatBRL(CASH_PRICE)}`;
      cardFields.style.display = 'none';
    } else {
      const count = Number.parseInt(installmentsSelect.value, 10) || 12;
      if (count === 1) {
        summaryValue.textContent = `1x de ${formatBRL(CASH_PRICE)}`;
        summaryNote.textContent = 'à vista no cartão de crédito';
        submitLabel.textContent = `Pagar ${formatBRL(CASH_PRICE)} no Cartão`;
      } else {
        const perMonth = Number((INSTALLMENT_TOTAL / count).toFixed(2));
        summaryValue.textContent = `${count}x de ${formatBRL(perMonth)}`;
        summaryNote.textContent = `sem juros (total ${formatBRL(INSTALLMENT_TOTAL)})`;
        submitLabel.textContent = `Pagar ${count}x de ${formatBRL(perMonth)}`;
      }
      cardFields.style.display = 'block';
    }
  }

  function resetToForm() {
    stopPolling();
    clearError();
    resultView.style.display = 'none';
    resultView.innerHTML = '';
    formView.style.display = 'block';
    updateSummaryAndCta();
  }

  function openModal() {
    resetToForm();
    backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    if (isSubmitting) return;
    stopPolling();
    backdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  triggers.forEach((btn) => btn.addEventListener('click', openModal));
  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && backdrop.classList.contains('open')) closeModal();
  });

  methodTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      if (isSubmitting) return;
      selectedMethod = tab.getAttribute('data-method');
      methodTabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      clearError();
      updateSummaryAndCta();
    });
  });

  installmentsSelect.addEventListener('change', updateSummaryAndCta);

  cpfInput.addEventListener('input', () => {
    cpfInput.value = maskCpfCnpj(cpfInput.value);
  });
  phoneInput.addEventListener('input', () => {
    phoneInput.value = maskPhone(phoneInput.value);
  });
  cardNumberInput.addEventListener('input', () => {
    cardNumberInput.value = maskCardNumber(cardNumberInput.value);
    const brand = detectCardBrand(cardNumberInput.value);
    if (brand) {
      cardBrandPill.textContent = brand;
      cardBrandPill.style.display = 'inline-block';
    } else {
      cardBrandPill.style.display = 'none';
    }
  });
  cardExpiryInput.addEventListener('input', () => {
    cardExpiryInput.value = maskExpiry(cardExpiryInput.value);
  });
  cardCvvInput.addEventListener('input', () => {
    cardCvvInput.value = onlyDigits(cardCvvInput.value).slice(0, 4);
  });
  cepInput.addEventListener('input', async () => {
    cepInput.value = maskCep(cepInput.value);
    const digits = onlyDigits(cepInput.value);
    if (digits.length === 8) {
      cepHint.textContent = 'Buscando endereço...';
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        const addr = await res.json();
        if (!addr.erro) {
          cepHint.textContent = `${addr.logradouro ? addr.logradouro + ', ' : ''}${addr.localidade}/${addr.uf}`;
        } else {
          cepHint.textContent = 'CEP não encontrado. Confira os dígitos.';
        }
      } catch {
        cepHint.textContent = '';
      }
    } else {
      cepHint.textContent = '';
    }
  });

  function renderSuccessView({ payment, studentName }) {
    stopPolling();
    const isConfirmed = Boolean(payment?.paid);
    const waText = encodeURIComponent(
      `Olá! Acabei de concluir minha matrícula no CaLL Online!\nNome: ${studentName}\nPedido: ${payment.externalReference || payment.id}`
    );
    const receiptBtn = payment.invoiceUrl
      ? `<a href="${payment.invoiceUrl}" target="_blank" rel="noopener noreferrer" class="co-btn-secondary">Ver comprovante</a>`
      : '';

    formView.style.display = 'none';
    resultView.style.display = 'block';
    resultView.innerHTML = `
      <div class="co-success-icon">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      </div>
      <h4 style="font-family:var(--font-heading); font-size:1.35rem; font-weight:800; color:#FFFFFF; margin-bottom:6px;">
        ${isConfirmed ? 'Matrícula confirmada!' : 'Pedido recebido!'}
      </h4>
      <p style="font-size:0.9rem; color:#CBD5E1; max-width:460px; margin:0 auto 12px;">
        ${
          isConfirmed
            ? 'Pagamento aprovado com sucesso. Bem-vindo(a) ao <strong>CaLL Online</strong>! Sua conta já foi criada com o e-mail da compra — acesse o Portal do Aluno e clique em <strong>Primeiro acesso</strong> para definir sua senha.'
            : 'Seu pagamento com cartão está em processamento pelo Asaas. Assim que for aprovado, seu acesso ao <strong>CaLL Online</strong> será liberado no Portal do Aluno.'
        }
      </p>
      <div style="font-size:0.8rem; color:#94A3B8; margin-bottom:14px;">
        Código da matrícula: <strong style="color:#29D9C2;">${payment.externalReference || payment.id}</strong>
      </div>
      <div class="co-result-actions">
        <a href="/aluno.html" class="co-submit-btn" style="text-decoration:none; width:auto; padding:12px 20px;">
          Acessar Portal do Aluno
        </a>
        <a href="https://wa.me/${WHATSAPP_NUMBER}?text=${waText}" target="_blank" rel="noopener noreferrer" class="co-btn-secondary">
          Suporte via WhatsApp
        </a>
        ${receiptBtn}
      </div>
    `;
  }

  async function checkPaymentStatus(paymentId, studentName) {
    try {
      const res = await fetch(`${API_BASE}/payments/${encodeURIComponent(paymentId)}/status`);
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.payment?.paid) {
        renderSuccessView({ payment: data.payment, studentName });
      }
      return data?.payment ?? null;
    } catch {
      return null;
    }
  }

  function renderPixView({ payment, pix, studentName }) {
    formView.style.display = 'none';
    resultView.style.display = 'block';
    const qrSrc = pix?.encodedImage ? `data:image/png;base64,${pix.encodedImage}` : '';

    resultView.innerHTML = `
      <h4 style="font-family:var(--font-heading); font-size:1.2rem; font-weight:800; color:#FFFFFF;">
        Pague com Pix para liberar seu acesso
      </h4>
      <p style="font-size:0.86rem; color:#94A3B8; margin-top:4px;">
        Escaneie o QR Code no app do seu banco ou use o Pix Copia e Cola abaixo.
      </p>
      <div class="co-status-pill" id="co-pix-status-pill">
        <span class="co-spinner" style="width:14px; height:14px; border-width:2px;"></span>
        <span>Aguardando pagamento (${formatBRL(CASH_PRICE)})...</span>
      </div>
      ${qrSrc ? `<div class="co-pix-qr-wrap"><img src="${qrSrc}" alt="QR Code Pix CaLL Online" /></div>` : ''}
      <div class="co-copy-box">
        <input id="co-pix-code" type="text" readonly value="${pix?.payload || ''}" />
        <button type="button" class="co-btn-secondary" id="co-copy-pix-btn">Copiar Pix</button>
      </div>
      <div class="co-result-actions">
        <button type="button" class="co-btn-secondary" id="co-verify-pix-btn">Já paguei, verificar agora</button>
        <button type="button" class="co-btn-secondary" id="co-change-method-btn">Trocar forma de pagamento</button>
      </div>
    `;

    const copyBtn = document.getElementById('co-copy-pix-btn');
    const pixCodeInput = document.getElementById('co-pix-code');
    copyBtn?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pixCodeInput.value);
        copyBtn.textContent = 'Copiado!';
        setTimeout(() => {
          copyBtn.textContent = 'Copiar Pix';
        }, 2500);
      } catch {
        pixCodeInput.select();
      }
    });

    document.getElementById('co-verify-pix-btn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.textContent = 'Verificando...';
      await checkPaymentStatus(payment.id, studentName);
      if (btn.isConnected) btn.textContent = 'Já paguei, verificar agora';
    });

    document.getElementById('co-change-method-btn')?.addEventListener('click', resetToForm);

    let checks = 0;
    pollTimer = setInterval(async () => {
      checks += 1;
      if (checks > 120) {
        stopPolling();
        return;
      }
      await checkPaymentStatus(payment.id, studentName);
    }, 5000);
  }

  function renderBoletoView({ payment, boleto, studentName }) {
    formView.style.display = 'none';
    resultView.style.display = 'block';
    const slipUrl = boleto?.bankSlipUrl || boleto?.invoiceUrl || payment.invoiceUrl;
    const waText = encodeURIComponent(
      `Olá! Gerei o boleto da minha matrícula no CaLL Online.\nNome: ${studentName}\nPedido: ${payment.externalReference || payment.id}`
    );

    resultView.innerHTML = `
      <h4 style="font-family:var(--font-heading); font-size:1.25rem; font-weight:800; color:#FFFFFF;">
        Boleto gerado com sucesso!
      </h4>
      <p style="font-size:0.86rem; color:#94A3B8; margin:6px auto 14px; max-width:460px;">
        Valor: <strong style="color:#FFFFFF;">${formatBRL(CASH_PRICE)}</strong> • Vencimento: <strong style="color:#FFFFFF;">${boleto?.dueDate || ''}</strong>. A compensação ocorre em até 1–2 dias úteis após o pagamento.
      </p>
      ${
        boleto?.identificationField
          ? `
        <div class="co-copy-box">
          <input id="co-boleto-code" type="text" readonly value="${boleto.identificationField}" />
          <button type="button" class="co-btn-secondary" id="co-copy-boleto-btn">Copiar linha digitável</button>
        </div>`
          : ''
      }
      <div class="co-result-actions">
        ${
          slipUrl
            ? `<a href="${slipUrl}" target="_blank" rel="noopener noreferrer" class="co-submit-btn" style="text-decoration:none; width:auto; padding:12px 22px;">Abrir / Baixar Boleto PDF</a>`
            : ''
        }
        <a href="https://wa.me/${WHATSAPP_NUMBER}?text=${waText}" target="_blank" rel="noopener noreferrer" class="co-btn-secondary">Enviar comprovante no WhatsApp</a>
        <button type="button" class="co-btn-secondary" id="co-change-method-btn">Voltar</button>
      </div>
    `;

    const copyBtn = document.getElementById('co-copy-boleto-btn');
    const codeInput = document.getElementById('co-boleto-code');
    copyBtn?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(codeInput.value);
        copyBtn.textContent = 'Copiado!';
        setTimeout(() => {
          copyBtn.textContent = 'Copiar linha digitável';
        }, 2500);
      } catch {
        codeInput.select();
      }
    });

    document.getElementById('co-change-method-btn')?.addEventListener('click', resetToForm);
  }

  function validateFormLocally() {
    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const phone = onlyDigits(phoneInput.value);
    const cpf = onlyDigits(cpfInput.value);

    if (name.length < 3 || !name.includes(' ')) return 'Informe seu nome completo.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'Informe um e-mail válido.';
    if (phone.length < 10 || phone.length > 11) return 'Informe um WhatsApp válido com DDD.';
    if (!(cpf.length === 11 ? isValidCpf(cpf) : cpf.length === 14 && isValidCnpj(cpf))) {
      return 'Informe um CPF ou CNPJ válido.';
    }

    if (selectedMethod === 'CREDIT_CARD') {
      const cardNum = onlyDigits(cardNumberInput.value);
      const holder = cardHolderInput.value.trim();
      const expDigits = onlyDigits(cardExpiryInput.value);
      const cvv = onlyDigits(cardCvvInput.value);
      const cep = onlyDigits(cepInput.value);
      const addrNum = addressNumInput.value.trim();

      if (cardNum.length < 13 || cardNum.length > 19) return 'Número do cartão inválido.';
      if (holder.length < 3) return 'Informe o nome impresso no cartão.';
      if (expDigits.length !== 4) return 'Informe a validade do cartão no formato MM/AA.';
      if (cvv.length < 3 || cvv.length > 4) return 'Informe o CVV do cartão (3 ou 4 dígitos).';
      if (cep.length !== 8) return 'Informe um CEP válido com 8 dígitos.';
      if (!addrNum) return 'Informe o número do endereço de cobrança.';
    }

    return null;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearError();

    const validationError = validateFormLocally();
    if (validationError) {
      showError(validationError);
      return;
    }

    const payload = {
      billingType: selectedMethod,
      customer: {
        name: nameInput.value.trim(),
        email: emailInput.value.trim(),
        cpfCnpj: onlyDigits(cpfInput.value),
        mobilePhone: onlyDigits(phoneInput.value),
      },
    };

    if (selectedMethod === 'CREDIT_CARD') {
      const expDigits = onlyDigits(cardExpiryInput.value);
      payload.installmentCount = Number.parseInt(installmentsSelect.value, 10) || 12;
      payload.creditCard = {
        holderName: cardHolderInput.value.trim(),
        number: onlyDigits(cardNumberInput.value),
        expiryMonth: expDigits.slice(0, 2),
        expiryYear: `20${expDigits.slice(2, 4)}`,
        ccv: onlyDigits(cardCvvInput.value),
      };
      payload.creditCardHolderInfo = {
        postalCode: onlyDigits(cepInput.value),
        addressNumber: addressNumInput.value.trim(),
        addressComplement: addressCompInput.value.trim(),
      };
    }

    isSubmitting = true;
    submitBtn.disabled = true;
    const prevLabel = submitLabel.textContent;
    if (submitSpinner) submitSpinner.style.display = 'inline-block';
    submitLabel.textContent = 'Processando pagamento...';

    try {
      const res = await fetch(`${API_BASE}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível concluir o pagamento. Verifique os dados e tente novamente.');
      }

      if (selectedMethod === 'PIX') {
        renderPixView({ payment: data.payment, pix: data.pix, studentName: payload.customer.name });
      } else if (selectedMethod === 'BOLETO') {
        renderBoletoView({ payment: data.payment, boleto: data.boleto, studentName: payload.customer.name });
      } else {
        renderSuccessView({ payment: data.payment, studentName: payload.customer.name });
      }
    } catch (err) {
      showError(err?.message || 'Erro de conexão com o servidor de pagamento.');
    } finally {
      isSubmitting = false;
      submitBtn.disabled = false;
      if (submitSpinner) submitSpinner.style.display = 'none';
      submitLabel.textContent = prevLabel;
    }
  });

  updateSummaryAndCta();
}
