/**
 * @module strategy/blob-storage.strategy
 * @description Azure Blob Storage implementation of Vendure's {@link AssetStorageStrategy}.
 *
 * This module provides a complete asset storage backend that uses Azure Blob Storage
 * for persisting and retrieving asset files (images, documents, etc.) instead of the
 * local file system.
 *
 * ## Architecture
 *
 * ```
 * Vendure AssetServerPlugin
 *         |
 *         |  storageStrategyFactory
 *         v
 * configureBlobStorage(config)
 *         |
 *         v
 * BlobStorageStrategy
 *         |
 *         |  @azure/storage-blob SDK
 *         v
 * Azure Blob Storage Container
 * ```
 *
 * ## Integration
 *
 * Wired into Vendure via `AssetServerPlugin` in `vendure-config.ts`:
 *
 * ```typescript
 * AssetServerPlugin.init({
 *     route: 'assets',
 *     assetUploadDir: path.join(__dirname, '../static/assets'),
 *     namingStrategy: new DefaultAssetNamingStrategy(),
 *     storageStrategyFactory: configureBlobStorage({
 *         connectionString: process.env.AZURE_STORAGE_CONNECTION_STRING!,
 *         containerName: process.env.AZURE_STORAGE_CONTAINER_NAME!,
 *     }),
 *     assetUrlPrefix: process.env.AZURE_STORAGE_URL_PREFIX,
 * }),
 * ```
 *
 * ## Environment Variables
 *
 * | Variable | Description |
 * |---|---|
 * | `AZURE_STORAGE_CONNECTION_STRING` | Azure Storage account connection string |
 * | `AZURE_STORAGE_CONTAINER_NAME` | Target blob container name |
 * | `AZURE_STORAGE_URL_PREFIX` | Public URL prefix for accessing blobs |
 * | `ASSET_ENV` | Set to anything other than `local` to enable blob storage |
 */
import { AssetStorageStrategy, Logger } from '@vendure/core';
import { Request } from 'express';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import * as AzureBlob from '@azure/storage-blob';

import { BlobStorageConfig, blobLoggerCtx } from './constants';

/**
 * Resolves the URL prefix function used to construct publicly accessible asset URLs.
 *
 * Three resolution modes are supported:
 * - **undefined / null** — Constructs a prefix from the incoming request's protocol and host
 *   (respects `x-forwarded-proto` header for reverse-proxy setups).
 * - **string** — Returns a static prefix, e.g. `https://myaccount.blob.core.windows.net/container/`.
 * - **function** — Delegates to the provided custom function `(request, identifier) => string`.
 *
 * @param {string|Function|undefined} assetUrlPrefix - The configured prefix value.
 * @param {string} route - The AssetServerPlugin route (default: `"assets"`).
 * @returns {(request: Request, identifier?: string) => string} A function that resolves
 *   the URL prefix for a given request.
 * @throws {Error} If `assetUrlPrefix` is of an unexpected type.
 *
 * @example
 * ```typescript
 * // Dynamic prefix from request
 * const fn = getAssetUrlPrefixFn(undefined, 'assets');
 * fn(req); // "https://myshop.com/assets/"
 *
 * // Static prefix
 * const fn = getAssetUrlPrefixFn('https://mystorage.blob.core.windows.net/assets/', 'assets');
 * fn(req); // "https://mystorage.blob.core.windows.net/assets/"
 * ```
 */
function getAssetUrlPrefixFn(
    assetUrlPrefix: string | ((...args: any[]) => string) | undefined,
    route: string,
) {
    if (assetUrlPrefix == null) {
        return (request: Request) => {
            const protocol = request.headers['x-forwarded-proto'] ?? request.protocol;
            return `${Array.isArray(protocol) ? protocol[0] : protocol}://${request.get('host') ?? 'could-not-determine-host'}/${route}/`;
        };
    }
    if (typeof assetUrlPrefix === 'string') {
        return () => assetUrlPrefix;
    }
    if (typeof assetUrlPrefix === 'function') {
        return (request: Request, identifier: string) => assetUrlPrefix(request, identifier);
    }
    throw new Error(`The assetUrlPrefix option was of an unexpected type: ${JSON.stringify(assetUrlPrefix)}`);
}

/**
 * Factory function that creates a `BlobStorageStrategy` for Vendure's `AssetServerPlugin`.
 *
 * This is passed as the `storageStrategyFactory` option to `AssetServerPlugin.init()`.
 * Vendure calls the returned async function with its internal options, which include
 * `assetUrlPrefix` and `route`.
 *
 * The factory:
 * 1. Resolves the URL prefix function for generating public asset URLs.
 * 2. Creates a `toAbsoluteUrl` helper that prefixes identifiers, avoiding double-prefixing.
 * 3. Instantiates and initialises {@link BlobStorageStrategy}.
 *
 * @param {BlobStorageConfig} blobConfig - Azure Blob Storage connection configuration.
 * @returns {(options: any) => Promise<BlobStorageStrategy>} A function that Vendure calls
 *   during bootstrap to obtain the fully initialised strategy instance.
 *
 * @example
 * ```typescript
 * AssetServerPlugin.init({
 *     storageStrategyFactory: configureBlobStorage({
 *         connectionString: process.env.AZURE_STORAGE_CONNECTION_STRING!,
 *         containerName: process.env.AZURE_STORAGE_CONTAINER_NAME!,
 *     }),
 *     assetUrlPrefix: 'https://myaccount.blob.core.windows.net/assets/',
 * }),
 * ```
 */
export function configureBlobStorage(blobConfig: BlobStorageConfig) {
    return async (options: any) => {
        const prefixFn = getAssetUrlPrefixFn(options.assetUrlPrefix, options.route);
        const toAbsoluteUrlFn = (request: Request, identifier: string): string => {
            if (!identifier) {
                return '';
            }
            const prefix = prefixFn(request, identifier);
            return identifier.startsWith(prefix) ? identifier : `${prefix}${identifier}`;
        };
        const strategy = new BlobStorageStrategy(blobConfig, toAbsoluteUrlFn);
        await strategy.init();
        return strategy;
    };
}

/**
 * Azure Blob Storage implementation of Vendure's {@link AssetStorageStrategy}.
 *
 * Provides full CRUD operations for asset files stored as blobs in an Azure
 * Storage container. Implements the following {@link AssetStorageStrategy} methods:
 *
 * - {@link writeFileFromBuffer} — Upload a file from a `Buffer`.
 * - {@link writeFileFromStream} — Upload a file from a `Readable` stream.
 * - {@link readFileToBuffer} — Download a blob into a `Buffer`.
 * - {@link readFileToStream} — Download a blob as a `Readable` stream.
 * - {@link deleteFile} — Delete a blob if it exists.
 * - {@link fileExists} — Check whether a blob exists.
 * - {@link toAbsoluteUrl} — Convert an identifier to a publicly accessible URL.
 *
 * ## Lifecycle
 *
 * 1. Instantiated by {@link configureBlobStorage} with a blob config and a URL resolver.
 * 2. {@link init} is called to create the Azure `BlobServiceClient` and ensure
 *    the target container exists (creating it if necessary).
 * 3. Vendure calls the read/write/delete methods as assets are managed through
 *    the admin API or during storefront requests.
 *
 * ## Error Handling
 *
 * | Method | Behaviour on error |
 * |---|---|
 * | `init` | Logs errors for missing config; does **not** throw. |
 * | `writeFile*` | Logs and **re-throws**. |
 * | `readFileToBuffer` | **Re-throws** (a missing blob must propagate so the AssetServerPlugin regenerates the transform). |
 * | `readFileToStream` | **Re-throws** (same contract as `readFileToBuffer`). |
 * | `deleteFile` | Logs and **re-throws**. |
 * | `fileExists` | Logs verbose message, returns `false`. |
 */
export class BlobStorageStrategy implements AssetStorageStrategy {
    private blobServiceClient: any;

    /**
     * @param {BlobStorageConfig} blobConfig - Azure Blob Storage connection configuration.
     * @param {(request: Request, identifier: string) => string} toAbsoluteUrl - Function that
     *   converts a blob identifier to a fully qualified public URL. Used by Vendure's
     *   `AssetServerPlugin` to generate asset URLs in API responses.
     */
    constructor(
        private blobConfig: BlobStorageConfig,
        public readonly toAbsoluteUrl: (request: Request, identifier: string) => string,
    ) {}

    /**
     * Initialises the Azure Blob Storage client and ensures the target container exists.
     *
     * This is called automatically by {@link configureBlobStorage} after instantiation.
     *
     * Steps:
     * 1. Validates that `connectionString` and `containerName` are present (logs errors if missing).
     * 2. Creates a `BlobServiceClient` from the connection string using the Azure SDK.
     * 3. Calls {@link ensureContainer} to verify the container exists, creating it if needed.
     */
    async init() {
        if (!this.blobConfig.connectionString) {
            Logger.error(
                'Could not load the Connection String — Azure Blob Storage will not be available',
                blobLoggerCtx,
            );
            return;
        }
        if (!this.blobConfig.containerName) {
            Logger.error(
                'Could not load the Container Name — Azure Blob Storage will not be available',
                blobLoggerCtx,
            );
            return;
        }

        this.blobServiceClient = AzureBlob.BlobServiceClient.fromConnectionString(
            this.blobConfig.connectionString,
            this.blobConfig.nativeBlobStorageConfiguration,
        );

        Logger.verbose('Successfully created Azure BlobServiceClient', blobLoggerCtx);

        await this.ensureContainer();
    }

    destroy?: (() => void | Promise<void>) | undefined;

    /**
     * Uploads a file to Azure Blob Storage from a Buffer.
     *
     * Delegates to the private {@link writeFile} method.
     *
     * @param {string} fileName - The target blob name / path.
     * @param {Buffer} data - The file content as a Buffer.
     * @returns {Promise<string>} The sanitised blob key (leading slashes stripped).
     * @throws {Error} If the upload fails.
     */
    async writeFileFromBuffer(fileName: string, data: Buffer) {
        return this.writeFile(fileName, data);
    }

    /**
     * Uploads a file to Azure Blob Storage from a Readable stream.
     *
     * The stream is piped through a `PassThrough` stream before uploading.
     * Delegates to the private {@link writeFile} method.
     *
     * @param {string} fileName - The target blob name / path.
     * @param {Readable} data - The file content as a Node.js Readable stream.
     * @returns {Promise<string>} The sanitised blob key (leading slashes stripped).
     * @throws {Error} If the upload fails.
     */
    async writeFileFromStream(fileName: string, data: Readable) {
        return this.writeFile(fileName, data);
    }

    /**
     * Downloads a blob from Azure Blob Storage and returns its content as a Buffer.
     *
     * If the blob cannot be read (e.g. it does not exist), returns an empty Buffer.
     *
     * @param {string} identifier - The blob identifier / path.
     * @returns {Promise<Buffer>} The file content as a Buffer, or an empty Buffer on failure.
     */
    async readFileToBuffer(identifier: string) {
        const body = await this.readFile(identifier);

        if (!body) {
            return Buffer.from('');
        }

        const chunks: Buffer[] = [];
        for await (const chunk of body as AsyncIterable<Buffer>) {
            chunks.push(chunk);
        }

        Logger.debug(`Read file to buffer: ${identifier}`, blobLoggerCtx);

        return Buffer.concat(chunks);
    }

    /**
     * Downloads a blob from Azure Blob Storage and returns its content as a Readable stream.
     *
     * If the blob cannot be read, returns an empty Readable stream (immediately ended).
     *
     * @param {string} identifier - The blob identifier / path.
     * @returns {Promise<Readable>} The file content as a Readable stream, or an empty stream on failure.
     */
    async readFileToStream(identifier: string) {
        const body = await this.readFile(identifier);

        if (!body) {
            return new Readable({
                read() {
                    this.push(null);
                },
            });
        }

        Logger.debug(`Read file to stream: ${identifier}`, blobLoggerCtx);
        return body;
    }

    /**
     * Deletes a blob from Azure Blob Storage.
     *
     * Uses `deleteIfExists()` so it is safe to call even if the blob has already been removed.
     *
     * @param {string} identifier - The blob identifier / path.
     * @returns {Promise<void>}
     * @throws {Error} If the delete operation fails.
     */
    async deleteFile(identifier: string) {
        const blockBlobClient = this.getBlockBlobClient(identifier);
        try {
            await blockBlobClient.deleteIfExists();

            Logger.debug(`Deleted file: ${identifier}`, blobLoggerCtx);
        } catch (err: any) {
            Logger.error(`Error deleting file ${identifier}: ${err.message}`, blobLoggerCtx, err.stack);
            throw err;
        }
    }

    /**
     * Checks whether a blob exists in Azure Blob Storage.
     *
     * Non-throwing: returns `false` on any error.
     *
     * @param {string} fileName - The blob identifier / path.
     * @returns {Promise<boolean>} `true` if the blob exists, `false` otherwise.
     */
    async fileExists(fileName: string) {
        try {
            const blockBlobClient = this.getBlockBlobClient(fileName);
            const exists = await blockBlobClient.exists();
            Logger.debug(`File exists check "${fileName}": ${exists}`, blobLoggerCtx);
            return exists;
        } catch (err: any) {
            Logger.verbose(`Error checking file existence ${fileName}: ${err.message}`, blobLoggerCtx);
            return false;
        }
    }

    /**
     * Resolves an Azure `BlockBlobClient` for a given identifier.
     *
     * Strips leading slashes from the identifier to form a valid blob path,
     * then returns the client scoped to the configured container.
     *
     * @param {string} identifier - The blob identifier / path.
     * @returns {AzureBlob.BlockBlobClient} A client for the target blob.
     */
    private getBlockBlobClient(identifier: string) {
        const containerClient = this.blobServiceClient.getContainerClient(this.blobConfig.containerName);
        const key = path.join(identifier.replace(/^\//, ''));
        return containerClient.getBlockBlobClient(key);
    }

    /**
     * Downloads a blob as a Node.js Readable stream.
     *
     * Errors are always re-thrown — never swallowed. Vendure's `AssetServerPlugin`
     * relies on a "not found" throwing here so that its `generateTransformedImage`
     * fallback fires (generating and caching the requested image transform). Returning
     * `undefined`/an empty buffer on a missing blob would silently serve a 0-byte image
     * and prevent the preview from ever being generated or cached.
     *
     * A missing blob (Azure 404 / `BlobNotFound`) is an expected cache miss and is logged
     * at `debug`; genuine failures (network, auth) are logged at `error`.
     *
     * @param {string} identifier - The blob identifier / path.
     * @returns {Promise<Readable|undefined>} The readable stream body.
     * @throws {Error} If the blob cannot be read (including when it does not exist).
     */
    private async readFile(identifier: string): Promise<Readable | undefined> {
        const blockBlobClient = this.getBlockBlobClient(identifier);

        try {
            const downloadResponse = await blockBlobClient.download(0);
            return downloadResponse.readableStreamBody as Readable | undefined;
        } catch (err: any) {
            const notFound = err?.statusCode === 404 || err?.code === 'BlobNotFound';
            if (notFound) {
                Logger.debug(`Blob not found (cache miss): ${identifier}`, blobLoggerCtx);
            } else {
                Logger.error(`Error reading file ${identifier}: ${err.message}`, blobLoggerCtx, err.stack);
            }
            throw err;
        }
    }

    /**
     * Uploads data to Azure Blob Storage.
     *
     * Handles two upload modes:
     * - **Buffer** — Uses `blockBlobClient.uploadData()`.
     * - **Readable stream** — Pipes through a `PassThrough` stream and uses `blockBlobClient.uploadStream()`.
     *
     * @param {string} fileName - The target blob name / path.
     * @param {Buffer|Readable} data - The file content.
     * @returns {Promise<string>} The sanitised blob key (leading slashes stripped).
     * @throws {Error} If the upload fails.
     */
    private async writeFile(fileName: string, data: Buffer | Readable) {
        const blockBlobClient = this.getBlockBlobClient(fileName);

        try {
            if (Buffer.isBuffer(data)) {
                await blockBlobClient.uploadData(data);
                Logger.debug(`Uploaded file from buffer: ${fileName}`, blobLoggerCtx);
            } else {
                const { PassThrough } = await import('node:stream');
                const passThrough = new PassThrough();
                data.pipe(passThrough);
                await blockBlobClient.uploadStream(passThrough);
                Logger.debug(`Uploaded file from stream: ${fileName}`, blobLoggerCtx);
            }
        } catch (err: any) {
            Logger.error(`Error uploading file ${fileName}: ${err.message}`, blobLoggerCtx, err.stack);
            throw err;
        }

        const key = path.join(fileName.replace(/^\//, ''));
        return key;
    }

    /**
     * Ensures the Azure Blob Storage container exists.
     *
     * Steps:
     * 1. Checks if the container already exists via `containerClient.exists()`.
     * 2. If it exists, returns immediately.
     * 3. If the check fails or the container does not exist, attempts to create it.
     * 4. If creation also fails, logs an error (non-fatal — file operations will fail later).
     *
     * @param {string} [containerName] - The container name to check/create.
     *   Defaults to the configured `containerName` from {@link BlobStorageConfig}.
     * @returns {Promise<void>}
     */
    private async ensureContainer(containerName = this.blobConfig.containerName) {
        const containerClient = this.blobServiceClient.getContainerClient(containerName);

        try {
            const exists = await containerClient.exists();
            if (exists) {
                Logger.verbose(`Found Azure Blob container "${containerName}"`, blobLoggerCtx);
                return;
            }
        } catch (err: any) {
            Logger.verbose(
                `Could not check container "${containerName}": ${JSON.stringify(err.message)}. Attempting to create...`,
                blobLoggerCtx,
            );
        }

        try {
            await containerClient.create();
            Logger.verbose(`Created Azure Blob container "${containerName}"`, blobLoggerCtx);
        } catch (err: any) {
            Logger.error(
                `Could not find nor create the Azure Blob container "${containerName}": ${JSON.stringify(err.message)}`,
                blobLoggerCtx,
                err.stack,
            );
        }
    }
}
