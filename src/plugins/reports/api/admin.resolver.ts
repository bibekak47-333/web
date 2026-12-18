import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { viewReportsPermission } from '../constants';
import { ReportsService } from '../services/reports.service';

type Range = { from: Date; to: Date };

@Resolver()
export class ReportsAdminResolver {
    constructor(private reports: ReportsService) {}

    @Query()
    @Allow(viewReportsPermission.Permission)
    salesSummary(@Ctx() ctx: RequestContext, @Args() a: Range) {
        return this.reports.salesSummary(ctx, a.from, a.to);
    }

    @Query()
    @Allow(viewReportsPermission.Permission)
    topProducts(@Ctx() ctx: RequestContext, @Args() a: Range & { limit?: number }) {
        return this.reports.topProducts(ctx, a.from, a.to, a.limit ?? 10);
    }

    @Query()
    @Allow(viewReportsPermission.Permission)
    inventoryValuation(@Ctx() ctx: RequestContext) {
        return this.reports.inventoryValuation(ctx);
    }

    @Query()
    @Allow(viewReportsPermission.Permission)
    purchaseSummary(@Ctx() ctx: RequestContext, @Args() a: Range) {
        return this.reports.purchaseSummary(ctx, a.from, a.to);
    }

    @Query()
    @Allow(viewReportsPermission.Permission)
    ownerDashboard(@Ctx() ctx: RequestContext, @Args() a: Range) {
        return this.reports.ownerDashboard(ctx, a.from, a.to);
    }
}
