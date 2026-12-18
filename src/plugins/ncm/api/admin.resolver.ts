import { Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';
import { NcmClient } from '../services/ncm.client';
import { NcmService } from '../services/ncm.service';

@Resolver()
export class NcmAdminResolver {
    constructor(
        private client: NcmClient,
        private ncmService: NcmService,
    ) {}

    @Query()
    @Allow(Permission.ReadOrder)
    ncmBranches() {
        return this.client.getBranches();
    }

    @Mutation()
    @Allow(Permission.UpdateOrder)
    syncNcmShipmentStatuses(@Ctx() ctx: RequestContext) {
        return this.ncmService.syncStatuses(ctx);
    }
}
