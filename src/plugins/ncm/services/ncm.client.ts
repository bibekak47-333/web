import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { loggerCtx } from '../constants';

export interface NcmCreateOrderPayload {
    name: string;
    phone: string;
    phone2?: string;
    /** Cash to collect from the customer, in whole NPR */
    cod_charge: string;
    address: string;
    /** Origin branch */
    fbranch: string;
    /** Destination branch */
    branch: string;
    package: string;
    vref_id: string;
    instruction?: string;
}

export interface NcmStatusEntry {
    orderid?: number | string;
    status: string;
    added_time?: string;
}

/**
 * Thin wrapper around the Nepal Can Move (NCM) REST API.
 *
 * Configure with env vars:
 *   NCM_API_TOKEN      API token from the NCM portal            (required)
 *   NCM_BASE_URL       defaults to https://portal.nepalcanmove.com/api/v1
 *                      (use https://demo.nepalcanmove.com/api/v1 for the sandbox)
 *   NCM_ORIGIN_BRANCH  the NCM branch parcels are handed in at  (e.g. TINKUNE)
 *
 * NOTE: endpoint paths and field names follow NCM's published v1 API; confirm them against
 * the docs for your account before going live, and adjust here only.
 */
@Injectable()
export class NcmClient {
    private rateCache = new Map<string, { price: number; expires: number }>();

    get enabled(): boolean {
        return !!process.env.NCM_API_TOKEN;
    }
    get originBranch(): string {
        return process.env.NCM_ORIGIN_BRANCH || 'TINKUNE';
    }
    private get baseUrl(): string {
        return (process.env.NCM_BASE_URL || 'https://portal.nepalcanmove.com/api/v1').replace(/\/$/, '');
    }

    private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
        if (!this.enabled) throw new Error('NCM_API_TOKEN is not configured');
        const res = await fetch(`${this.baseUrl}${path}`, {
            ...init,
            headers: {
                Authorization: `Token ${process.env.NCM_API_TOKEN}`,
                'Content-Type': 'application/json',
                ...(init.headers ?? {}),
            },
            signal: AbortSignal.timeout(10_000),
        });
        const text = await res.text();
        if (!res.ok) {
            Logger.error(`NCM ${init.method ?? 'GET'} ${path} -> ${res.status}: ${text.slice(0, 300)}`, loggerCtx);
            throw new Error(`NCM request failed (${res.status}): ${text.slice(0, 200)}`);
        }
        try {
            return JSON.parse(text) as T;
        } catch {
            throw new Error(`NCM returned a non-JSON response: ${text.slice(0, 200)}`);
        }
    }

    getBranches(): Promise<unknown> {
        return this.request('/branchlist');
    }

    /** Shipping charge in NPR minor units (paisa). Cached for an hour per route/weight. */
    async getShippingRate(params: {
        from: string;
        to: string;
        weightKg: number;
        type: string;
    }): Promise<number> {
        const weight = Math.max(1, Math.ceil(params.weightKg));
        const key = `${params.from}|${params.to}|${weight}|${params.type}`;
        const hit = this.rateCache.get(key);
        if (hit && hit.expires > Date.now()) return hit.price;

        const qs = new URLSearchParams({
            creation: params.from,
            destination: params.to,
            type: params.type,
            weight: String(weight),
        });
        const data = await this.request<{ charge?: number | string }>(`/shipping-rate?${qs}`);
        const rupees = Number(data?.charge);
        if (!Number.isFinite(rupees)) throw new Error('NCM did not return a shipping charge');
        const price = Math.round(rupees * 100);
        this.rateCache.set(key, { price, expires: Date.now() + 3_600_000 });
        return price;
    }

    async createOrder(payload: NcmCreateOrderPayload): Promise<{ orderid: number | string }> {
        const data = await this.request<{ orderid?: number | string; Message?: string }>('/order/create', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        if (data?.orderid == null) {
            throw new Error(`NCM did not create the order: ${data?.Message ?? JSON.stringify(data)}`);
        }
        return { orderid: data.orderid };
    }

    async getOrderStatus(orderId: string): Promise<NcmStatusEntry[]> {
        const data = await this.request<NcmStatusEntry[] | NcmStatusEntry>(
            `/order/status?id=${encodeURIComponent(orderId)}`,
        );
        return Array.isArray(data) ? data : data ? [data] : [];
    }
}
