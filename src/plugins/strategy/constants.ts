/**
 * @module strategy/constants
 * @description Shared constants and configuration types for the BlobStorageStrategy.
 * These are used by the strategy class and the factory function to configure
 * Azure Blob Storage as the asset storage backend for Vendure.
 */

/**
 * Configuration required to connect to an Azure Blob Storage account.
 *
 * @interface BlobStorageConfig
 * @property {string} connectionString - Azure Storage account connection string.
 *   Found in the Azure Portal under "Access keys" for the storage account.
 *   Example: `DefaultEndpointsProtocol=https;AccountName=myaccount;AccountKey=...;EndpointSuffix=core.windows.net`
 * @property {string} containerName - Name of the blob container where assets will be stored.
 *   Will be created automatically if it does not exist during initialisation.
 * @property {Record<string, unknown>} [nativeBlobStorageConfiguration] - Optional Azure SDK
 *   configuration options passed directly to `BlobServiceClient.fromConnectionString()`.
 *
 * @example
 * ```typescript
 * const config: BlobStorageConfig = {
 *     connectionString: process.env.AZURE_STORAGE_CONNECTION_STRING!,
 *     containerName: 'vendure-assets',
 * };
 * ```
 */
export interface BlobStorageConfig {
    connectionString: string;
    containerName: string;
    nativeBlobStorageConfiguration?: Record<string, unknown>;
}

/**
 * Logger context string used by the Vendure `Logger` to tag all messages
 * originating from the BlobStorageStrategy.
 *
 * @constant
 * @type {string}
 * @default 'BlobStorageStrategy'
 */
export const blobLoggerCtx = 'BlobStorageStrategy';
