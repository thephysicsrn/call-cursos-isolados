import { ALLOWED_BILLING_TYPES, MAX_INSTALLMENTS } from './pricing.js';

export function onlyDigits(value) {
  return String(value ?? '').replace(/\D/g, '');
}

export function isValidCpf(value) {
  const digits = onlyDigits(value);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  const calcDigit = (len) => {
    let sum = 0;
    for (let i = 0; i < len; i += 1) {
      sum += Number(digits[i]) * (len + 1 - i);
    }
    const mod = (sum * 10) % 11;
    return mod === 10 ? 0 : mod;
  };

  return calcDigit(9) === Number(digits[9]) && calcDigit(10) === Number(digits[10]);
}

export function isValidCnpj(value) {
  const digits = onlyDigits(value);
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;

  const calcDigit = (base, weights) => {
    let sum = 0;
    for (let i = 0; i < weights.length; i += 1) {
      sum += Number(base[i]) * weights[i];
    }
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };

  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d1 = calcDigit(digits, w1);
  const d2 = calcDigit(digits, w2);
  return d1 === Number(digits[12]) && d2 === Number(digits[13]);
}

export function isValidCpfCnpj(value) {
  const digits = onlyDigits(value);
  if (digits.length === 11) return isValidCpf(digits);
  if (digits.length === 14) return isValidCnpj(digits);
  return false;
}

export function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value ?? '').trim());
}

export function isValidPhone(value) {
  const digits = onlyDigits(value);
  return digits.length === 10 || digits.length === 11;
}

export function isValidPostalCode(value) {
  return onlyDigits(value).length === 8;
}

export function isValidLuhn(value) {
  const digits = onlyDigits(value);
  if (digits.length < 13 || digits.length > 19) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function isValidCardExpiry(monthValue, yearValue) {
  const month = Number.parseInt(String(monthValue ?? ''), 10);
  let year = Number.parseInt(String(yearValue ?? ''), 10);
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(year)) return false;
  if (year < 100) year += 2000;

  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  if (year < currentYear || year > currentYear + 25) return false;
  if (year === currentYear && month < currentMonth) return false;
  return true;
}

/**
 * Validates and normalizes checkout request payload.
 */
export function validateCheckoutPayload(body) {
  const errors = [];
  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Corpo da requisição inválido.'] };
  }

  const billingType = String(body.billingType ?? '').trim().toUpperCase();
  if (!ALLOWED_BILLING_TYPES.has(billingType)) {
    errors.push('Selecione uma forma de pagamento válida (PIX, Boleto ou Cartão de Crédito).');
  }

  const customer = body.customer && typeof body.customer === 'object' ? body.customer : {};
  const name = String(customer.name ?? '').trim();
  const email = String(customer.email ?? '').trim().toLowerCase();
  const cpfCnpj = onlyDigits(customer.cpfCnpj);
  const mobilePhone = onlyDigits(customer.mobilePhone);

  if (name.length < 3 || !name.includes(' ')) {
    errors.push('Informe seu nome completo.');
  }
  if (!isValidEmail(email)) {
    errors.push('Informe um e-mail válido.');
  }
  if (!isValidCpfCnpj(cpfCnpj)) {
    errors.push('Informe um CPF ou CNPJ válido.');
  }
  if (!isValidPhone(mobilePhone)) {
    errors.push('Informe um WhatsApp/telefone válido com DDD.');
  }

  let installmentCount = 1;
  let creditCard = null;
  let creditCardHolderInfo = null;

  if (billingType === 'CREDIT_CARD') {
    installmentCount = Number.parseInt(String(body.installmentCount ?? 1), 10);
    if (!Number.isInteger(installmentCount) || installmentCount < 1 || installmentCount > MAX_INSTALLMENTS) {
      errors.push(`Parcelamento deve ser entre 1x e ${MAX_INSTALLMENTS}x.`);
    }

    const card = body.creditCard && typeof body.creditCard === 'object' ? body.creditCard : {};
    const holder =
      body.creditCardHolderInfo && typeof body.creditCardHolderInfo === 'object'
        ? body.creditCardHolderInfo
        : {};

    const holderName = String(card.holderName ?? '').trim();
    const cardNumber = onlyDigits(card.number);
    const expiryMonth = onlyDigits(card.expiryMonth).padStart(2, '0');
    let expiryYear = onlyDigits(card.expiryYear);
    if (expiryYear.length === 2) expiryYear = `20${expiryYear}`;
    const ccv = onlyDigits(card.ccv);

    if (holderName.length < 3) {
      errors.push('Informe o nome impresso no cartão.');
    }
    if (!isValidLuhn(cardNumber)) {
      errors.push('Número do cartão de crédito inválido.');
    }
    if (!isValidCardExpiry(expiryMonth, expiryYear)) {
      errors.push('Validade do cartão inválida ou vencida.');
    }
    if (ccv.length < 3 || ccv.length > 4) {
      errors.push('Código de segurança (CVV) inválido.');
    }

    const postalCode = onlyDigits(holder.postalCode || customer.postalCode);
    const addressNumber = String(holder.addressNumber || customer.addressNumber || '').trim();
    const addressComplement = String(
      holder.addressComplement || customer.addressComplement || ''
    ).trim();
    const holderCpf = onlyDigits(holder.cpfCnpj || cpfCnpj);
    const holderEmail = String(holder.email || email).trim().toLowerCase();
    const holderPhone = onlyDigits(holder.phone || mobilePhone);
    const holderFullName = String(holder.name || name).trim();

    if (!isValidPostalCode(postalCode)) {
      errors.push('Informe um CEP válido (8 dígitos) para cobrança do cartão.');
    }
    if (!addressNumber) {
      errors.push('Informe o número do endereço para cobrança do cartão.');
    }
    if (!isValidCpfCnpj(holderCpf)) {
      errors.push('CPF/CNPJ do titular do cartão inválido.');
    }

    creditCard = {
      holderName,
      number: cardNumber,
      expiryMonth,
      expiryYear,
      ccv,
    };
    creditCardHolderInfo = {
      name: holderFullName,
      email: holderEmail,
      cpfCnpj: holderCpf,
      postalCode,
      addressNumber,
      ...(addressComplement ? { addressComplement } : {}),
      phone: holderPhone,
      mobilePhone: holderPhone,
    };
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      billingType,
      installmentCount,
      customer: {
        name,
        email,
        cpfCnpj,
        mobilePhone,
        ...(onlyDigits(customer.postalCode) ? { postalCode: onlyDigits(customer.postalCode) } : {}),
        ...(String(customer.addressNumber ?? '').trim()
          ? { addressNumber: String(customer.addressNumber).trim() }
          : {}),
      },
      creditCard,
      creditCardHolderInfo,
    },
  };
}
