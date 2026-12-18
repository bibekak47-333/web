import gql from 'graphql-tag';

export const adminApiExtensions = gql`
    enum SupplierType {
        LOCAL
        INDIA
    }
    enum PurchaseOrigin {
        LOCAL
        INDIA_IMPORT
    }
    enum PurchaseStatus {
        DRAFT
        RECEIVED
        CANCELLED
    }
    enum PurchasePaymentStatus {
        UNPAID
        PARTIAL
        PAID
    }

    type Supplier implements Node {
        id: ID!
        createdAt: DateTime!
        updatedAt: DateTime!
        name: String!
        code: String
        type: SupplierType!
        phone: String
        email: String
        address: String
        panNumber: String
        notes: String
        enabled: Boolean!
    }

    type SupplierList implements PaginatedList {
        items: [Supplier!]!
        totalItems: Int!
    }

    type PurchaseLine implements Node {
        id: ID!
        productVariantId: ID!
        sku: String!
        variantName: String!
        quantity: Int!
        unitCost: Money!
        landedUnitCost: Money!
    }

    type Purchase implements Node {
        id: ID!
        createdAt: DateTime!
        updatedAt: DateTime!
        supplier: Supplier!
        billNumber: String!
        billDate: DateTime!
        origin: PurchaseOrigin!
        status: PurchaseStatus!
        currencyCode: String!
        exchangeRate: Float!
        subtotal: Money!
        subtotalNpr: Money!
        freightCost: Money!
        customsDuty: Money!
        otherCosts: Money!
        vatAmount: Money!
        landedTotal: Money!
        totalPayable: Money!
        amountPaid: Money!
        paymentStatus: PurchasePaymentStatus!
        receivedAt: DateTime
        notes: String
        lines: [PurchaseLine!]!
    }

    type PurchaseList implements PaginatedList {
        items: [Purchase!]!
        totalItems: Int!
    }

    type SupplierDeletionResponse {
        result: String!
        message: String
    }

    input CreateSupplierInput {
        name: String!
        type: SupplierType!
        code: String
        phone: String
        email: String
        address: String
        panNumber: String
        notes: String
        enabled: Boolean
    }

    input UpdateSupplierInput {
        id: ID!
        name: String
        type: SupplierType
        code: String
        phone: String
        email: String
        address: String
        panNumber: String
        notes: String
        enabled: Boolean
    }

    input PurchaseLineInput {
        productVariantId: ID!
        quantity: Int!
        "Unit cost in minor units of the bill currency"
        unitCost: Money!
    }

    input CreatePurchaseInput {
        supplierId: ID!
        billNumber: String!
        billDate: DateTime!
        origin: PurchaseOrigin!
        "NPR (default for LOCAL) or INR"
        currencyCode: String
        "1 unit of bill currency in NPR, required for imports"
        exchangeRate: Float
        freightCost: Money
        customsDuty: Money
        otherCosts: Money
        vatAmount: Money
        notes: String
        lines: [PurchaseLineInput!]!
    }

    input UpdatePurchaseInput {
        id: ID!
        supplierId: ID
        billNumber: String
        billDate: DateTime
        currencyCode: String
        exchangeRate: Float
        freightCost: Money
        customsDuty: Money
        otherCosts: Money
        vatAmount: Money
        notes: String
        lines: [PurchaseLineInput!]
    }

    input RecordPurchasePaymentInput {
        id: ID!
        amount: Money!
    }

    extend type Query {
        suppliers(options: SupplierListOptions): SupplierList!
        supplier(id: ID!): Supplier
        purchases(options: PurchaseListOptions): PurchaseList!
        purchase(id: ID!): Purchase
    }

    extend type Mutation {
        createSupplier(input: CreateSupplierInput!): Supplier!
        updateSupplier(input: UpdateSupplierInput!): Supplier!
        deleteSupplier(id: ID!): SupplierDeletionResponse!
        createPurchase(input: CreatePurchaseInput!): Purchase!
        updatePurchase(input: UpdatePurchaseInput!): Purchase!
        cancelPurchase(id: ID!): Purchase!
        recordPurchasePayment(input: RecordPurchasePaymentInput!): Purchase!
        "Receives a DRAFT purchase into stock and updates variant cost prices"
        receivePurchase(id: ID!): Purchase!
    }
`;
