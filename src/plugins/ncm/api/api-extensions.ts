import gql from 'graphql-tag';

export const adminApiExtensions = gql`
    extend type Query {
        "Branch list from NCM (use these names for the destination branch)"
        ncmBranches: JSON!
    }
    extend type Mutation {
        "Pulls the latest status from NCM for open shipments. Returns how many fulfillments changed state."
        syncNcmShipmentStatuses: Int!
    }
`;
