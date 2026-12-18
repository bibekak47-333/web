import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { parse } from 'graphql';
import {
    api,
    defineDashboardExtension,
    Page,
    PageBlock,
    PageLayout,
    PageTitle,
    useLocalFormat,
} from '@vendure/dashboard';

// Typed documents (`graphql()` from '@/gql') need the generated schema to know about these
// new queries; until `bun codegen` is re-run against the running server, use a plain document.
const ownerDashboardDocument: any = parse(/* GraphQL */ `
    query OwnerDashboard($from: DateTime!, $to: DateTime!) {
        ownerDashboard(from: $from, to: $to) {
            pendingDeliveries
            sales {
                totalOrders
                revenue
                grossProfit
                averageOrderValue
                unknownCostLines
                byChannel { channel orders revenue grossProfit }
            }
            topProducts { productVariantId sku name quantity revenue grossProfit }
            inventory { totalUnits costValue retailValue potentialProfit outOfStockCount variantsWithoutCost }
            purchases {
                totalSpent
                outstandingPayable
                byOrigin { origin count landedTotal }
                topSuppliers { supplierId name landedTotal }
            }
        }
    }
`);

const RANGES = [
    { id: '7', label: 'Last 7 days', days: 7 },
    { id: '30', label: 'Last 30 days', days: 30 },
    { id: '90', label: 'Last 90 days', days: 90 },
];

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
    return (
        <div className="rounded-lg border p-4">
            <div className="text-sm text-muted-foreground">{label}</div>
            <div className="text-2xl font-semibold mt-1">{value}</div>
            {hint && <div className="text-xs text-muted-foreground mt-1">{hint}</div>}
        </div>
    );
}

function SimpleTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
    if (!rows.length) return <div className="text-sm text-muted-foreground">No data for this period.</div>;
    return (
        <table className="w-full text-sm">
            <thead>
                <tr className="text-left text-muted-foreground">
                    {head.map(h => (
                        <th key={h} className="py-1 pr-4 font-medium">
                            {h}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {rows.map((r, i) => (
                    <tr key={i} className="border-t">
                        {r.map((c, j) => (
                            <td key={j} className="py-1.5 pr-4">
                                {c}
                            </td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function OwnerDashboardPage() {
    const [rangeId, setRangeId] = useState('30');
    const { formatCurrency } = useLocalFormat();
    const days = RANGES.find(r => r.id === rangeId)!.days;
    const money = (n: number) => formatCurrency(n, 'NPR');

    const { data, isLoading, error } = useQuery({
        queryKey: ['ownerDashboard', rangeId],
        queryFn: () => {
            const to = new Date();
            const from = new Date(to.getTime() - days * 86_400_000);
            return api.query(ownerDashboardDocument, { from: from.toISOString(), to: to.toISOString() });
        },
    });
    const d = (data as any)?.ownerDashboard;

    return (
        <Page pageId="owner-dashboard">
            <PageTitle>Owner dashboard</PageTitle>
            <PageLayout>
                <PageBlock column="main" blockId="owner-range">
                    <div className="flex gap-2">
                        {RANGES.map(r => (
                            <button
                                key={r.id}
                                onClick={() => setRangeId(r.id)}
                                className={`px-3 py-1 rounded-md text-sm border ${rangeId === r.id ? 'bg-primary text-primary-foreground' : ''}`}
                            >
                                {r.label}
                            </button>
                        ))}
                    </div>
                    {isLoading && <div className="mt-4 text-sm">Loading…</div>}
                    {error && <div className="mt-4 text-sm text-destructive">Could not load the dashboard: {String(error)}</div>}
                </PageBlock>
                {d && (
                    <>
                        <PageBlock column="main" blockId="owner-sales" title="Sales">
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                                <Stat label="Revenue (ex. tax)" value={money(d.sales.revenue)} />
                                <Stat
                                    label="Gross profit"
                                    value={money(d.sales.grossProfit)}
                                    hint={d.sales.unknownCostLines ? `${d.sales.unknownCostLines} lines have no cost yet` : undefined}
                                />
                                <Stat label="Orders" value={d.sales.totalOrders} />
                                <Stat label="Average order" value={money(d.sales.averageOrderValue)} />
                            </div>
                            <h4 className="font-medium mt-6 mb-2">By channel</h4>
                            <SimpleTable
                                head={['Channel', 'Orders', 'Revenue', 'Gross profit']}
                                rows={d.sales.byChannel.map((c: any) => [c.channel, c.orders, money(c.revenue), money(c.grossProfit)])}
                            />
                        </PageBlock>
                        <PageBlock column="main" blockId="owner-top" title="Top products">
                            <SimpleTable
                                head={['Product', 'SKU', 'Sold', 'Revenue', 'Gross profit']}
                                rows={d.topProducts.map((p: any) => [p.name, p.sku, p.quantity, money(p.revenue), money(p.grossProfit)])}
                            />
                        </PageBlock>
                        <PageBlock column="side" blockId="owner-stock" title="Inventory">
                            <div className="grid gap-3">
                                <Stat label="Units in stock" value={d.inventory.totalUnits} />
                                <Stat label="Stock value (cost)" value={money(d.inventory.costValue)} hint={d.inventory.variantsWithoutCost ? `${d.inventory.variantsWithoutCost} in-stock variants have no cost` : undefined} />
                                <Stat label="Stock value (retail)" value={money(d.inventory.retailValue)} />
                                <Stat label="Out of stock" value={d.inventory.outOfStockCount} />
                            </div>
                        </PageBlock>
                        <PageBlock column="side" blockId="owner-purchasing" title="Purchasing & delivery">
                            <div className="grid gap-3">
                                <Stat label="Purchased (landed)" value={money(d.purchases.totalSpent)} />
                                <Stat label="Owed to suppliers" value={money(d.purchases.outstandingPayable)} />
                                <Stat label="Parcels in transit" value={d.pendingDeliveries} />
                            </div>
                            <h4 className="font-medium mt-4 mb-2">Top suppliers</h4>
                            <SimpleTable
                                head={['Supplier', 'Total']}
                                rows={d.purchases.topSuppliers.map((s: any) => [s.name, money(s.landedTotal)])}
                            />
                        </PageBlock>
                    </>
                )}
            </PageLayout>
        </Page>
    );
}

export default defineDashboardExtension({
    routes: [
        {
            path: '/owner-dashboard',
            navMenuItem: {
                sectionId: 'sales',
                id: 'owner-dashboard',
                title: 'Owner dashboard',
                url: '/owner-dashboard',
                requiresPermission: 'ViewReports',
            },
            loader: () => ({ breadcrumb: 'Owner dashboard' }),
            component: () => <OwnerDashboardPage />,
        },
    ],
});
