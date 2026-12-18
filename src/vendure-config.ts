import 'dotenv/config';
import path from 'path';

import {
    configureDefaultOrderProcess,
    dummyPaymentHandler,
    DefaultJobQueuePlugin,
    DefaultSchedulerPlugin,
    DefaultSearchPlugin,
    VendureConfig,
    DefaultAssetNamingStrategy,
    cleanSessionsTask,
} from '@vendure/core';
import { defaultEmailHandlers, EmailPlugin, FileBasedTemplateLoader } from '@vendure/email-plugin';
import { AssetServerPlugin, configureS3AssetStorage } from '@vendure/asset-server-plugin';
import { GraphiqlPlugin } from '@vendure/graphiql-plugin';
import { DashboardPlugin } from '@vendure/dashboard/plugin';
import { BrandingPlugin } from './plugins/branding/branding.plugin';
import { BarcodePlugin } from './plugins/barcode/barcode.plugin';
import { CustomerPlugin } from './plugins/customer/customer.plugin';
import { PurchasingPlugin } from './plugins/purchasing/purchasing.plugin';
import { SalesPlugin } from './plugins/sales/sales.plugin';
import { NcmPlugin } from './plugins/ncm/ncm.plugin';
import { NotificationsPlugin } from './plugins/notifications/notifications.plugin';
import { ReportsPlugin } from './plugins/reports/reports.plugin';
import { configureBlobStorage } from './plugins/strategy/blob-storage.strategy';

const IS_DEV = process.env.APP_ENV === 'dev';
const IS_EMAIL_DEV = process.env.EMAIL_ENV === 'dev';
const IS_ASSET_LOCAL = process.env.ASSET_ENV === 'local';
const serverPort = +String(process.env.PORT) || 3000;

const customOrderProcess = configureDefaultOrderProcess({
    arrangingPaymentRequiresCustomer: false,
    arrangingPaymentRequiresShipping: false,
});

export const config: VendureConfig = {
    orderOptions: {
        process: [customOrderProcess],
    },
    apiOptions: {
        port: serverPort,
        adminApiPath: 'admin-api',
        shopApiPath: 'shop-api',
        trustProxy: IS_DEV ? false : 1,
        // The following options are useful in development mode,
        // but are best turned off for production for security
        // reasons.
        ...(IS_DEV
            ? {
                  adminApiDebug: true,
                  shopApiDebug: true,
              }
            : {}),
    },
    authOptions: {
        tokenMethod: ['bearer', 'cookie'],
        superadminCredentials: {
            identifier: String(process.env.SUPERADMIN_USERNAME),
            password: String(process.env.SUPERADMIN_PASSWORD),
        },
        cookieOptions: {
            secret: process.env.COOKIE_SECRET,
        },
    },
    dbConnectionOptions: {
        type: 'postgres',
        // See the README.md "Migrations" section for an explanation of
        // the `synchronize` and `migrations` options.
        synchronize: false,
        migrations: [path.join(__dirname, './migrations/*.+(js|ts)')],
        logging: false,
        database: process.env.DB_NAME,
        schema: process.env.DB_SCHEMA,
        host: process.env.DB_HOST,
        port: +String(process.env.DB_PORT),
        username: process.env.DB_USERNAME,
        password: process.env.DB_PASSWORD,
    },
    paymentOptions: {
        // Real payment methods (cash, bank transfer, eSewa, Khalti, Fonepay, COD) are
        // registered by SalesPlugin. The dummy handler is for local development only.
        paymentMethodHandlers: IS_DEV ? [dummyPaymentHandler] : [],
    },
    schedulerOptions: {
        tasks: [cleanSessionsTask],
    },
    plugins: [
        AssetServerPlugin.init({
            route: 'assets',
            assetUploadDir: path.join(__dirname, '../static/assets'),
            namingStrategy: new DefaultAssetNamingStrategy(),
            ...(IS_ASSET_LOCAL
                ? {}
                : {
                      storageStrategyFactory: configureBlobStorage({
                          get connectionString() {
                              return process.env.AZURE_STORAGE_CONNECTION_STRING!;
                          },
                          get containerName() {
                              return process.env.AZURE_STORAGE_CONTAINER_NAME!;
                          },
                      }),
                  }),
            assetUrlPrefix: IS_ASSET_LOCAL ? undefined : process.env.ASSET_URL_PREFIX,
        }),
        DashboardPlugin.init({
            route: 'dashboard',
            appDir: IS_DEV ? path.join(__dirname, '../dist/dashboard') : path.join(__dirname, '../dashboard'),
        }),
        DefaultSchedulerPlugin.init(),
        DefaultJobQueuePlugin.init({ useDatabaseForBuffer: true }),
        DefaultSearchPlugin.init({ bufferUpdates: false, indexStockStatus: true }),
        EmailPlugin.init({
            ...(IS_EMAIL_DEV
                ? {
                      devMode: true,
                      outputPath: path.join(__dirname, '../static/email/test-emails'),
                      route: 'mailbox',
                  }
                : {
                      transport: {
                          type: 'smtp',
                          host: process.env.SMTP_HOST,
                          port: Number(process.env.SMTP_PORT),
                          secure: false,
                          // tls: true,
                          auth: {
                              user: process.env.SMTP_USER,
                              pass: process.env.SMTP_PASS,
                          },
                      },
                  }),
            handlers: [...defaultEmailHandlers],
            templateLoader: new FileBasedTemplateLoader(path.join(__dirname, '../static/email/templates')),
            globalTemplateVars: {
                fromAddress: process.env.SMTP_FROM_EMAIL,
                verifyEmailAddressUrl: process.env.VERIFY_EMAIL_URL,
                passwordResetUrl: process.env.PASSWORD_RESET_URL,
                changeEmailAddressUrl: process.env.CHANGE_EMAIL_URL,
            },
        }),
        GraphiqlPlugin.init(),
        //
        BrandingPlugin,
        BarcodePlugin,
        CustomerPlugin,
        // Business modules (see README "Business modules")
        PurchasingPlugin, // suppliers, local bills, India imports, goods received
        SalesPlugin, // sales channels + Nepal payment methods
        NcmPlugin, // delivery via Nepal Can Move
        NotificationsPlugin, // SMS / WhatsApp customer + owner alerts
        ReportsPlugin, // reports + owner dashboard (depends on the plugins above)
    ],
};
