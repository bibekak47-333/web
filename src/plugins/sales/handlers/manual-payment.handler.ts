import { LanguageCode, PaymentMethodHandler } from '@vendure/core';

/**
 * Builds a payment handler for methods where the shop confirms the money has arrived
 * itself (cash in the shop, a bank deposit, or an eSewa / Khalti / Fonepay transfer to
 * the shop's wallet) rather than through a payment gateway callback.
 *
 * The cashier / admin passes the wallet or bank reference in `metadata.reference`; it is
 * stored as the payment's transactionId so it can be reconciled against the statement.
 * `metadata.reference` is required for non-cash methods.
 */
const makeManualHandler = (code: string, label: string, requiresReference: boolean) =>
    new PaymentMethodHandler({
        code,
        description: [{ languageCode: LanguageCode.en, value: label }],
        args: {},
        createPayment: async (ctx, order, amount, args, metadata) => {
            const reference = metadata?.reference ? String(metadata.reference).trim() : '';
            if (requiresReference && !reference) {
                return {
                    amount,
                    state: 'Declined' as const,
                    errorMessage: `A transaction reference is required for ${label}`,
                    metadata: { public: { method: label } },
                };
            }
            return {
                amount,
                state: 'Settled' as const,
                transactionId: reference || `${code}-${order.code}-${Date.now()}`,
                metadata: { public: { method: label }, reference },
            };
        },
        settlePayment: async () => ({ success: true }),
    });

export const cashPaymentHandler = makeManualHandler('cash-payment', 'Cash', false);
export const bankTransferPaymentHandler = makeManualHandler('bank-transfer-payment', 'Bank transfer', true);
export const esewaPaymentHandler = makeManualHandler('esewa-payment', 'eSewa', true);
export const khaltiPaymentHandler = makeManualHandler('khalti-payment', 'Khalti', true);
export const fonepayPaymentHandler = makeManualHandler('fonepay-payment', 'Fonepay QR', true);
/** Cash on delivery: recorded as Authorized now and settled when the courier remits (see NCM plugin). */
export const codPaymentHandler = new PaymentMethodHandler({
    code: 'cod-payment',
    description: [{ languageCode: LanguageCode.en, value: 'Cash on delivery' }],
    args: {},
    createPayment: async (ctx, order, amount, args, metadata) => ({
        amount,
        state: 'Authorized' as const,
        transactionId: `cod-${order.code}`,
        metadata: { public: { method: 'Cash on delivery' }, ...metadata },
    }),
    settlePayment: async () => ({ success: true }),
});

export const nepalPaymentHandlers = [
    cashPaymentHandler,
    bankTransferPaymentHandler,
    esewaPaymentHandler,
    khaltiPaymentHandler,
    fonepayPaymentHandler,
    codPaymentHandler,
];
