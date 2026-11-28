export const CASH_PRICE = 997.0;
export const INSTALLMENT_TOTAL = 1198.8;
export const MAX_INSTALLMENTS = 12;

export const ALLOWED_BILLING_TYPES = new Set(['PIX', 'BOLETO', 'CREDIT_CARD']);

/**
 * Computes authoritative pricing for CaLL Online based on payment method and installments.
 * Prevents client-side price tampering.
 */
export function resolveOrderPricing({ billingType, installmentCount = 1 }) {
  if (!ALLOWED_BILLING_TYPES.has(billingType)) {
    throw new Error('Forma de pagamento inválida.');
  }

  if (billingType === 'PIX' || billingType === 'BOLETO') {
    return {
      billingType,
      installmentCount: 1,
      value: CASH_PRICE,
      totalValue: CASH_PRICE,
      installmentValue: CASH_PRICE,
      description: `CaLL Online • Acesso completo 12 meses (${billingType === 'PIX' ? 'Pix à vista' : 'Boleto à vista'})`,
    };
  }

  const parsedInstallments = Number.parseInt(String(installmentCount), 10);
  if (
    !Number.isInteger(parsedInstallments) ||
    parsedInstallments < 1 ||
    parsedInstallments > MAX_INSTALLMENTS
  ) {
    throw new Error(`Número de parcelas inválido. Escolha entre 1 e ${MAX_INSTALLMENTS}x.`);
  }

  if (parsedInstallments === 1) {
    return {
      billingType: 'CREDIT_CARD',
      installmentCount: 1,
      value: CASH_PRICE,
      totalValue: CASH_PRICE,
      installmentValue: CASH_PRICE,
      description: 'CaLL Online • Acesso completo 12 meses (Cartão à vista)',
    };
  }

  const installmentValue = Number((INSTALLMENT_TOTAL / parsedInstallments).toFixed(2));
  return {
    billingType: 'CREDIT_CARD',
    installmentCount: parsedInstallments,
    value: INSTALLMENT_TOTAL,
    totalValue: INSTALLMENT_TOTAL,
    installmentValue,
    description: `CaLL Online • Acesso completo 12 meses (${parsedInstallments}x sem juros)`,
  };
}

/**
 * Returns display options for the frontend installment selector.
 */
export function getInstallmentOptions() {
  const options = [
    {
      installments: 1,
      installmentValue: CASH_PRICE,
      totalValue: CASH_PRICE,
      label: '1x de R$ 997,00 (à vista)',
    },
  ];

  for (let i = 2; i <= MAX_INSTALLMENTS; i += 1) {
    const installmentValue = Number((INSTALLMENT_TOTAL / i).toFixed(2));
    const formatted = installmentValue.toFixed(2).replace('.', ',');
    options.push({
      installments: i,
      installmentValue,
      totalValue: INSTALLMENT_TOTAL,
      label: `${i}x de R$ ${formatted} sem juros`,
    });
  }

  return options;
}
