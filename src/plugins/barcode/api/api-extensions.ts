import gql from 'graphql-tag';

export const adminApiExtensions = gql`
    input PosOrderInput {
        serialCode: String!
        requestToken: String!
    }

    input UpdateStockInput {
        serialCode: String!
        quantity: Int!
        requestToken: String!
    }

    type PosOrderResponse {
        success: Boolean!
        message: String!
    }
    type SearchOrderResponse {
        success: Boolean!
        message: String!
    }

    type UpdateStockResponse {
        success: Boolean!
        message: String!
        newStockLevel: Int
    }

    extend input AddItemToDraftOrderInput {
        serialCode: String
    }

    extend type ProductVariant {
        saleableStock: Int!
    }

    type BarcodeResponse {
        title: String!
        barcode: String!
        customLabel: String
    }

    input UpdateOrderLineSerialCodeInput {
        orderLineId: ID!
        serialCodes: [String!]!
    }

    type LowStockVariant {
        id: ID!
        name: String!
        sku: String!
        availableStock: Int!
    }

    extend type Query {
        searchProductVariantBySerialCode(serialCode: String!): ProductVariant
        searchOrderBySerialCode(serialCode: String!): SearchOrderResponse!
        printBarcode(serialCode: String!): BarcodeResponse!
        lowStockVariants: [LowStockVariant!]!
    }

    input CompleteOfflineOrderInput {
        orderId: ID!
    }

    type CompleteOfflineOrderResponse {
        id: ID!
        code: String!
        state: String!
    }

    extend type Mutation {
        posOrder(input: PosOrderInput!): PosOrderResponse!
        updateStock(input: UpdateStockInput!): UpdateStockResponse!
        updateOrderLineSerialCodes(input: UpdateOrderLineSerialCodeInput!): OrderLine!
        completeOfflineOrder(input: CompleteOfflineOrderInput!): CompleteOfflineOrderResponse!
    }
`;
