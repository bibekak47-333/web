# Subhakamana business modules

How the system diagram maps to code. Every block is a self-contained plugin in `src/plugins/`.

```
PURCHASING ─────┐
INVENTORY ──────┼──▶ ORDER MANAGEMENT ─┬─▶ PAYMENTS ──▶ NOTIFICATIONS ─▶ REPORTS ─▶ OWNER DASHBOARD
SALES ──────────┘                      ├─▶ CUSTOMERS
                                       └─▶ DELIVERY (NCM)
```

| Block | Plugin | What it provides |
|---|---|---|
| Purchasing | `purchasing` | `Supplier`, `Purchase` (bill) + lines. LOCAL bills in NPR, `INDIA_IMPORT` bills in INR with exchange rate, freight, customs duty and other costs spread into a **landed unit cost**. Receiving a bill increases stock and updates the variant's weighted-average `costPrice`. Supplier payments (`UNPAID/PARTIAL/PAID`). |
| Inventory | `barcode` (+ Vendure core) | Products, variants, stock, serial-code barcodes, scan + label printing, low-stock alert. |
| Sales | `sales` + `barcode` | `salesChannel` on every order: POS, WEBSITE, FACEBOOK, INSTAGRAM, TIKTOK, WHATSAPP, OTHER. POS via the barcode scanner; website via the Shop API; social/WhatsApp orders are entered by staff as draft orders. |
| Payments | `sales` | `cash-payment`, `bank-transfer-payment`, `esewa-payment`, `khalti-payment`, `fonepay-payment`, `cod-payment`. Wallet/bank handlers require a transaction reference (stored as `transactionId`). Split payments work natively. |
| Customers | `customer` | Adds WhatsApp number, social handle and "first came from" channel. |
| Delivery | `ncm` | Live NCM shipping-rate calculator, `NCM` fulfillment handler (books the parcel, sets COD to the unpaid balance, stores the tracking code), status sync every 30 min (also `syncNcmShipmentStatuses`). |
| Notifications | `notifications` | Customer: order confirmed / shipped / delivered. Owner: new order (with channel) and low stock. Sparrow SMS or generic webhook (WhatsApp). |
| Reports / Owner dashboard | `reports` | `salesSummary`, `topProducts`, `inventoryValuation`, `purchaseSummary`, `ownerDashboard` queries and an **Owner dashboard** page (Sales menu). Needs the `ViewReports` permission. |

## One-time setup

1. `bun install`
2. `bun migration:run` (migration `1781800000000-purchasing.ts` adds the new tables and custom-field columns)
3. Fill the new variables in `.env` (see `.env.example`: `NCM_*`, `NOTIFY_*`).
4. Dashboard → Settings → Roles: grant the owner role `ViewReports`, `ReadSupplier`, `ReadPurchase`, `ReceivePurchase`, etc.
5. Dashboard → Settings → Payment methods: create one method per handler above.
6. Dashboard → Settings → Shipping methods: create an "NCM" method using calculator **NCM live rate** and fulfillment handler **Nepal Can Move (NCM)**.
7. Run `bun codegen` against the running server so `src/gql` and `src/codegen` know the new schema.

## Example calls (Admin API)

```graphql
mutation { createSupplier(input: { name: "Delhi Traders", type: INDIA, phone: "+91..." }) { id } }

# India import: costs in paise (INR), extras in paisa (NPR). 1 INR = 1.6 NPR
mutation {
  createPurchase(input: {
    supplierId: 1, billNumber: "INV-2081", billDate: "2026-12-10T00:00:00Z",
    origin: INDIA_IMPORT, currencyCode: "INR", exchangeRate: 1.6,
    freightCost: 500000, customsDuty: 1200000, otherCosts: 100000,
    lines: [{ productVariantId: 3, quantity: 50, unitCost: 45000 }]
  }) { id landedTotal totalPayable }
}

mutation { receivePurchase(id: 1) { status lines { sku landedUnitCost } } }
mutation { recordPurchasePayment(input: { id: 1, amount: 5000000 }) { paymentStatus } }

query { ownerDashboard(from: "2026-12-01T00:00:00Z", to: "2026-12-18T23:59:59Z") { sales { revenue grossProfit byChannel { channel orders revenue } } pendingDeliveries } }
```

## Known limits

- A received purchase can't be reversed/edited (no purchase returns yet).
- eSewa / Khalti / Fonepay are recorded as manual payments with a reference, not live gateway checkouts.
- Dashboard screens exist only for the Owner dashboard; suppliers and purchases are managed via the API (GraphiQL at `/graphiql/admin`) until list/detail pages are added.
- Money values are minor units (paisa).
