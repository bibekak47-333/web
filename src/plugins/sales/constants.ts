export const loggerCtx = 'SalesPlugin';

export const SALES_CHANNELS = ['POS', 'WEBSITE', 'FACEBOOK', 'INSTAGRAM', 'TIKTOK', 'WHATSAPP', 'OTHER'] as const;
export type SalesChannel = (typeof SALES_CHANNELS)[number];
