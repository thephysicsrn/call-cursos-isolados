export class AsaasError extends Error {
  constructor(message, statusCode = 500, details = null) {
    super(message);
    this.name = 'AsaasError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function formatDateYmd(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDueDateYmd(billingType) {
  const now = new Date();
  // Shift to BRT (-03:00) so late-night checkouts use the local calendar day
  const brt = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  if (billingType === 'BOLETO') {
    brt.setUTCDate(brt.getUTCDate() + 3);
  }
  return formatDateYmd(brt);
}

/**
 * Creates a lightweight Asaas REST API v3 client.
 */
export function createAsaasClient({
  apiKey,
  baseUrl = 'https://api.asaas.com/v3',
  fetchImpl = globalThis.fetch,
}) {
  if (!apiKey) {
    throw new AsaasError('Chave da API do Asaas não configurada no servidor.', 500);
  }

  const normalizedBaseUrl = baseUrl.replace(/\/+$/, '');

  async function request(path, { method = 'GET', body } = {}) {
    const url = `${normalizedBaseUrl}${path}`;
    const headers = {
      access_token: apiKey,
      Accept: 'application/json',
      'User-Agent': 'CallOnlinePlatform/1.0',
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    let response;
    try {
      response = await fetchImpl(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(25000),
      });
    } catch (err) {
      throw new AsaasError(
        'Não foi possível conectar ao gateway de pagamento. Tente novamente em instantes.',
        502,
        { cause: err?.message }
      );
    }

    const text = await response.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }

    if (!response.ok) {
      const apiMessage =
        json?.errors?.[0]?.description ||
        json?.message ||
        `Erro ao processar pagamento no Asaas (HTTP ${response.status}).`;
      const mappedStatus = response.status >= 400 && response.status < 500 ? 400 : 502;
      throw new AsaasError(apiMessage, mappedStatus, json?.errors ?? null);
    }

    return json ?? {};
  }

  async function findOrCreateCustomer(customerData) {
    const query = encodeURIComponent(customerData.cpfCnpj);
    const existing = await request(`/customers?cpfCnpj=${query}&limit=1`);
    if (Array.isArray(existing?.data) && existing.data.length > 0) {
      return existing.data[0];
    }

    return request('/customers', {
      method: 'POST',
      body: {
        name: customerData.name,
        email: customerData.email,
        cpfCnpj: customerData.cpfCnpj,
        mobilePhone: customerData.mobilePhone,
        ...(customerData.postalCode ? { postalCode: customerData.postalCode } : {}),
        ...(customerData.addressNumber ? { addressNumber: customerData.addressNumber } : {}),
        notificationDisabled: false,
      },
    });
  }

  async function createPayment(paymentPayload) {
    return request('/payments', {
      method: 'POST',
      body: paymentPayload,
    });
  }

  async function getPixQrCode(paymentId) {
    return request(`/payments/${encodeURIComponent(paymentId)}/pixQrCode`);
  }

  async function getBoletoIdentificationField(paymentId) {
    return request(`/payments/${encodeURIComponent(paymentId)}/identificationField`);
  }

  async function getPayment(paymentId) {
    return request(`/payments/${encodeURIComponent(paymentId)}`);
  }

  async function getCustomer(customerId) {
    return request(`/customers/${encodeURIComponent(customerId)}`);
  }

  return {
    findOrCreateCustomer,
    createPayment,
    getPixQrCode,
    getBoletoIdentificationField,
    getPayment,
    getCustomer,
  };
}
