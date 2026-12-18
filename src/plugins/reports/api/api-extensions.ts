import gql from 'graphql-tag';

export const adminApiExtensions = gql`
    type ChannelSales {
        channel: String!
        orders: Int!
        revenue: Money!
        grossProfit: Money!
    }
    type DailySales {
        "YYYY-MM-DD in Nepal time"
        date: String!
        orders: Int!
        revenue: Money!
        grossProfit: Money!
    }
    type SalesSummary {
        from: DateTime!
        to: DateTime!
        totalOrders: Int!
        "Product sales excluding tax"
        revenue: Money!
        taxCollected: Money!
        cost: Money!
        grossProfit: Money!
        averageOrderValue: Money!
        "Order lines with no known cost (profit is overstated for these)"
        unknownCostLines: Int!
        byChannel: [ChannelSales!]!
        byDay: [DailySales!]!
    }
    type TopProduct {
        productVariantId: ID!
        sku: String!
        name: String!
        quantity: Int!
        revenue: Money!
        grossProfit: Money!
    }
    type InventoryValuation {
        totalUnits: Int!
        costValue: Money!
        retailValue: Money!
        potentialProfit: Money!
        outOfStockCount: Int!
        "In-stock variants with no cost price yet"
        variantsWithoutCost: Int!
    }
    type PurchaseOriginTotal {
        origin: String!
        count: Int!
        landedTotal: Money!
    }
    type SupplierTotal {
        supplierId: ID!
        name: String!
        landedTotal: Money!
    }
    type PurchaseSummary {
        totalPurchases: Int!
        totalSpent: Money!
        outstandingPayable: Money!
        byOrigin: [PurchaseOriginTotal!]!
        topSuppliers: [SupplierTotal!]!
    }
    type OwnerDashboard {
        sales: SalesSummary!
        topProducts: [TopProduct!]!
        inventory: InventoryValuation!
        purchases: PurchaseSummary!
        pendingDeliveries: Int!
    }

    extend type Query {
        salesSummary(from: DateTime!, to: DateTime!): SalesSummary!
        topProducts(from: DateTime!, to: DateTime!, limit: Int): [TopProduct!]!
        inventoryValuation: InventoryValuation!
        purchaseSummary(from: DateTime!, to: DateTime!): PurchaseSummary!
        ownerDashboard(from: DateTime!, to: DateTime!): OwnerDashboard!
    }
`;
