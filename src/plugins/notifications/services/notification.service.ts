import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { loggerCtx } from '../constants';

export type NotificationChannel = 'sms' | 'whatsapp';

/** Reduces any Nepali number format to the 10-digit local form (9812345678). */
export function toLocalNumber(raw: string): string {
    const digits = (raw || '').replace(/\D/g, '');
    return digits.startsWith('977') && digits.length === 13 ? digits.slice(3) : digits;
}
/** E.164 without the plus, as most WhatsApp gateways expect (9779812345678). */
export function toInternational(raw: string): string {
    const local = toLocalNumber(raw);
    return local.length === 10 ? `977${local}` : local;
}

/**
 * Sends customer / owner messages. Providers are chosen by env var so no code change is
 * needed to switch:
 *
 *   NOTIFY_SMS_PROVIDER      'sparrow' | 'webhook' | 'none' (default: none -> messages are logged)
 *   SPARROW_SMS_TOKEN / SPARROW_SMS_FROM   Sparrow SMS credentials
 *   NOTIFY_WEBHOOK_URL / NOTIFY_WEBHOOK_TOKEN
 *                            Generic gateway. Receives POST {channel, to, text}. Point it at
 *                            your WhatsApp Business / Twilio / n8n endpoint.
 *   NOTIFY_WHATSAPP_ENABLED  'true' to also send via the webhook as channel 'whatsapp'
 *   NOTIFY_OWNER_PHONE       owner's number for new-order and low-stock alerts
 *   NOTIFY_LOW_STOCK_THRESHOLD  default 3
 */
@Injectable()
export class NotificationService {
    get ownerPhone(): string | undefined {
        return process.env.NOTIFY_OWNER_PHONE || undefined;
    }
    get lowStockThreshold(): number {
        return Number(process.env.NOTIFY_LOW_STOCK_THRESHOLD ?? 3);
    }

    /** Best-effort: never throws, so a gateway outage can't break order processing. */
    async send(to: string | undefined | null, text: string): Promise<void> {
        if (!to) return;
        const tasks: Promise<void>[] = [];
        const provider = process.env.NOTIFY_SMS_PROVIDER || 'none';

        if (provider === 'sparrow') tasks.push(this.sendSparrow(to, text));
        else if (provider === 'webhook') tasks.push(this.sendWebhook('sms', to, text));
        else Logger.info(`[SMS disabled] to ${to}: ${text}`, loggerCtx);

        if (process.env.NOTIFY_WHATSAPP_ENABLED === 'true' && process.env.NOTIFY_WEBHOOK_URL) {
            tasks.push(this.sendWebhook('whatsapp', to, text));
        }
        await Promise.allSettled(tasks);
    }

    private async sendSparrow(to: string, text: string) {
        try {
            const res = await fetch('https://api.sparrowsms.com/v2/sms/', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    token: process.env.SPARROW_SMS_TOKEN ?? '',
                    from: process.env.SPARROW_SMS_FROM ?? '',
                    to: toLocalNumber(to),
                    text,
                }),
                signal: AbortSignal.timeout(8_000),
            });
            if (!res.ok) Logger.error(`Sparrow SMS failed (${res.status}): ${(await res.text()).slice(0, 200)}`, loggerCtx);
        } catch (err) {
            Logger.error(`Sparrow SMS error: ${err instanceof Error ? err.message : err}`, loggerCtx);
        }
    }

    private async sendWebhook(channel: NotificationChannel, to: string, text: string) {
        const url = process.env.NOTIFY_WEBHOOK_URL;
        if (!url) return;
        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(process.env.NOTIFY_WEBHOOK_TOKEN
                        ? { Authorization: `Bearer ${process.env.NOTIFY_WEBHOOK_TOKEN}` }
                        : {}),
                },
                body: JSON.stringify({ channel, to: toInternational(to), text }),
                signal: AbortSignal.timeout(8_000),
            });
            if (!res.ok) Logger.error(`Webhook ${channel} failed (${res.status})`, loggerCtx);
        } catch (err) {
            Logger.error(`Webhook ${channel} error: ${err instanceof Error ? err.message : err}`, loggerCtx);
        }
    }
}
