export type SupplierType = 'LOCAL' | 'INDIA';
export type PurchaseOrigin = 'LOCAL' | 'INDIA_IMPORT';
export type PurchaseStatus = 'DRAFT' | 'RECEIVED' | 'CANCELLED';
export type PurchasePaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';

export interface CreateSupplierInput {
    name: string;
    type: SupplierType;
    code?: string;
    phone?: string;
    email?: string;
    address?: string;
    panNumber?: string;
    notes?: string;
    enabled?: boolean;
}
export interface UpdateSupplierInput extends Partial<CreateSupplierInput> {
    id: string;
}

export interface PurchaseLineInput {
    productVariantId: string;
    quantity: number;
    /** Unit cost in minor units of the bill currency (paisa for NPR, paise for INR). */
    unitCost: number;
}

export interface CreatePurchaseInput {
    supplierId: string;
    billNumber: string;
    billDate: Date;
    origin: PurchaseOrigin;
    /** 'NPR' (default) or 'INR' */
    currencyCode?: string;
    /** Rate converting 1 unit of bill currency to NPR (e.g. 1.6 for INR). Ignored for NPR. */
    exchangeRate?: number;
    /** NPR minor units */
    freightCost?: number;
    customsDuty?: number;
    otherCosts?: number;
    vatAmount?: number;
    notes?: string;
    lines: PurchaseLineInput[];
}
export interface UpdatePurchaseInput extends Partial<Omit<CreatePurchaseInput, 'lines'>> {
    id: string;
    lines?: PurchaseLineInput[];
}
export interface RecordPurchasePaymentInput {
    id: string;
    /** NPR minor units */
    amount: number;
}
