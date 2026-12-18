import { graphql } from '@/gql';

export const printBarcodeDocument = graphql(`
    query PrintBarcode($serialCode: String!) {
        printBarcode(serialCode: $serialCode) {
            title
            barcode
            customLabel
        }
    }
`);

export const searchProductVariantDocument = graphql(`
    query SearchProductVariantBySerialCode($serialCode: String!) {
        searchProductVariantBySerialCode(serialCode: $serialCode) {
            id
            name
            sku
            saleableStock
        }
    }
`);

export const searchOrderBySerialDocument = graphql(`
    query SearchOrderBySerialCode($serialCode: String!) {
        searchOrderBySerialCode(serialCode: $serialCode) {
            success
            message
        }
    }
`);

export const addItemToDraftOrderDocument = graphql(`
    mutation AddItemToDraftOrder($orderId: ID!, $productVariantId: ID!, $quantity: Int!) {
        addItemToDraftOrder(
            orderId: $orderId
            input: { productVariantId: $productVariantId, quantity: $quantity }
        ) {
            __typename
            ... on Order {
                id
                code
                lines {
                    id
                    productVariant {
                        id
                    }
                    customFields {
                        serialCodes
                    }
                }
            }
            ... on InsufficientStockError {
                message
            }
            ... on OrderModificationError {
                message
            }
        }
    }
`);

export const updateOrderLineSerialCodesDocument = graphql(`
    mutation UpdateOrderLineSerialCodes($orderLineId: ID!, $serialCodes: [String!]!) {
        updateOrderLineSerialCodes(input: { orderLineId: $orderLineId, serialCodes: $serialCodes }) {
            id
            customFields {
                serialCodes
            }
        }
    }
`);

export const lowStockVariantsDocument = graphql(`
    query LowStockVariants {
        lowStockVariants {
            id
            name
            sku
            availableStock
        }
    }
`);

export const completeOfflineOrderDocument = graphql(`
    mutation CompleteOfflineOrder($orderId: ID!) {
        completeOfflineOrder(input: { orderId: $orderId }) {
            id
            code
            state
        }
    }
`);
