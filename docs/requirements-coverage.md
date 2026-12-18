# Coverage against "Overall System Requirements" (18 Dec 2026)

Legend: ✅ built · 🟡 partly built · ❌ not built yet · 🔮 future phase in the brief

## 1–2. Product & Inventory (Phase 1)
| Requirement | Status | Notes |
|---|---|---|
| Products, variants, categories, archive | ✅ | Vendure core |
| SKU + barcode generation, printing, scanning | ✅ | `barcode` plugin (serial codes now collision-safe) |
| Real-time stock, movement history, adjustments | ✅ | Vendure stock movements |
| Low-stock alerts | ✅ | Dashboard alert (existing) + owner SMS/WhatsApp after each sale (`notifications`) |
| Stock valuation | ✅ | `inventoryValuation` report (cost and retail) |
| Damaged / reserved stock | 🟡 | Reserved = Vendure "allocated". No separate "damaged" reason code yet |
| Multiple locations / transfers | ❌ | Optional per brief; Vendure supports stock locations |

## 3. Purchasing & Suppliers (Phase 2)
| Requirement | Status | Notes |
|---|---|---|
| Supplier profiles, PAN/VAT | ✅ | `purchasing` |
| Purchase records, unit costs, totals, payment status, balances | ✅ | |
| India purchases: invoice no., INR rate, transport, customs, other costs, landed cost | ✅ | |
| Receive stock linked to supplier + purchase | ✅ | `receivePurchase`; lines keep the link. Whole-bill receiving only (no partial receipts) |
| **Attach bills / invoices / customs documents** | ❌ | **Next item to build** (the brief calls bill traceability out as unscoped) |
| Supplier purchase history report | 🟡 | Totals by supplier in `purchaseSummary`; per-supplier history via `purchases` query |

## 4. Physical POS (Phase 3)
| Requirement | Status | Notes |
|---|---|---|
| Barcode scan, cart, quantities, payment, stock deduction | ✅ | Existing POS flow on draft orders |
| Cash / QR / bank / wallet payment records | ✅ | `sales` payment handlers |
| Authorised discounts | 🟡 | Vendure promotions / manual price adjustment; no cashier-limit rule |
| **Receipts** | ❌ | No receipt/print template yet |
| **Daily sales closing** | ❌ | `salesSummary` gives the figures, but no "close day" record |

## 5. Website & E-commerce (Phase 4)
| Requirement | Status | Notes |
|---|---|---|
| Shared stock, cart, checkout, customer accounts, order history | 🟡 | Vendure Shop API provides all of it; **no storefront exists** |
| Overselling protection | ✅ | Vendure enforces saleable stock at checkout |
| **Photo / "ready to publish" workflow** | ❌ | Needs a product status field + dashboard filter |

## 6–7. Orders, Customers, Payments
| Requirement | Status | Notes |
|---|---|---|
| Order statuses, cancellation, return, refund | ✅ | Vendure order process (statuses differ in name from the brief's list) |
| Customer profiles + contact handles | ✅ | `customer` fields |
| Sales channel on every order | ✅ | `sales` |
| Amount due / received / reference | ✅ | Vendure payments + `transactionId` reference |
| Payment verification state | 🟡 | Wallet/bank payments are accepted on entry; no "needs verification" queue |
| Automatic QR / bank verification | ❌ | Needs approved provider integration (brief says so too) |
| Daily payment summary / reconciliation | ❌ | Order-level data exists; no per-method daily report |
| Owner notifications (orders, low stock) | ✅ | Payment-received, cancellation and refund alerts not yet added |

## 8. Delivery (Phase 5)
| ✅ NCM rate, parcel creation with COD, tracking code, status sync | 🟡 | Built; **NCM API details must be verified against your account** and failed-delivery/return statuses mapped |

## 9. Social & Online sales (Phase 6 🔮)
| Social channel tagging on orders | ✅ | Staff create draft orders and pick the channel |
| Enquiry capture, follow-ups, conversion tracking, Facebook/Instagram/WhatsApp APIs | ❌ | Future phase per the brief |

## 10. Reports (Phase 3 / 7)
| Sales (channel, product, day) and estimated gross profit | ✅ | |
| Inventory and purchase summaries, owner dashboard | ✅ | |
| Expenses, collections, refunds in the financial overview | ❌ | **No expense module yet** |
| Weekly/monthly/yearly roll-ups, category performance, fast/slow movers | 🟡 | Date-range based; no category / velocity breakdown |

## 11. Users, Roles, Security
| Individual accounts + role permissions | 🟡 | Vendure roles; the seven roles in the brief still need to be created and assigned permissions |
| **Audit / activity log** (stock, prices, purchases, cancellations) | ❌ | Vendure keeps order/customer history only; a cross-entity audit log is needed |
| HTTPS, backups, tested recovery | ❌ | Deployment tasks (reverse proxy / managed Postgres backups) |
| Ownership of code, DB, hosting, data | — | Business/legal item; moving the repo to your GitHub is the first step |

## Suggested next build order
1. Purchase document attachments (bill, customs, transport) — completes Phase 2.
2. Audit log + seeded roles — needed before real staff use the system.
3. Receipts + daily closing + per-method payment summary — completes Phase 3.
4. Expenses module + financial overview.
5. Product "ready to publish" workflow, then the storefront (Phase 4).
