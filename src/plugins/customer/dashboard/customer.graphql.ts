import { graphql } from '@/gql';

export const setOrderCustomerDocument = graphql(`
    mutation SetOrderCustomer($input: SetOrderCustomerInput!) {
        setOrderCustomer(input: $input) {
            ... on Order {
                id
                code
                customer {
                    id
                    emailAddress
                    firstName
                    lastName
                }
            }
        }
    }
`);

export const setCustomerForDraftOrderDocument = graphql(`
    mutation SetCustomerForDraftOrder($orderId: ID!, $customerId: ID!) {
        setCustomerForDraftOrder(orderId: $orderId, customerId: $customerId) {
            ... on Order {
                id
                customer {
                    id
                    emailAddress
                    firstName
                    lastName
                }
            }
            ... on EmailAddressConflictError {
                errorCode
                message
            }
        }
    }
`);

export const createCustomerDocument = graphql(`
    mutation CreateCustomer($input: CreateCustomerInput!) {
        createCustomer(input: $input) {
            ... on Customer {
                id
                emailAddress
                firstName
                lastName
            }
            ... on EmailAddressConflictError {
                errorCode
                message
            }
        }
    }
`);

export const customersListDocument = graphql(`
    query GetCustomers($options: CustomerListOptions) {
        customers(options: $options) {
            items {
                id
                emailAddress
                firstName
                lastName
            }
            totalItems
        }
    }
`);
