import { DeepPartial, VendureEntity } from '@vendure/core';
import { Column, Entity, Index, ManyToOne, OneToMany } from 'typeorm';
import type { PurchaseOrigin, PurchasePaymentStatus, PurchaseStatus } from '../types';
import { Supplier } from './supplier.entity';
import { PurchaseLine } from './purchase-line.entity';

/**
 * A supplier bill. For `INDIA_IMPORT` purchases the line costs are in INR and the
 * freight / customs / other costs (always NPR) are spread across the lines in
 * proportion to their value to give each line a landed cost.
 */
@Entity()
export class Purchase extends VendureEntity {
    constructor(input?: DeepPartial<Purchase>) {
        super(input);
    }

    @Index()
    @ManyToOne(() => Supplier, s => s.purchases, { nullable: false })
    supplier: Supplier;

    @Column()
    billNumber: string;

    @Column({ type: 'timestamp' })
    billDate: Date;

    @Column({ type: 'varchar', default: 'LOCAL' })
    origin: PurchaseOrigin;

    @Index()
    @Column({ type: 'varchar', default: 'DRAFT' })
    status: PurchaseStatus;

    @Column({ type: 'varchar', default: 'NPR' })
    currencyCode: string;

    /** Bill currency -> NPR */
    @Column({ type: 'float', default: 1 })
    exchangeRate: number;

    /** Sum of line costs, bill currency minor units */
    @Column({ type: 'int', default: 0 })
    subtotal: number;

    /** Sum of line costs converted to NPR minor units */
    @Column({ type: 'int', default: 0 })
    subtotalNpr: number;

    @Column({ type: 'int', default: 0 })
    freightCost: number;

    @Column({ type: 'int', default: 0 })
    customsDuty: number;

    @Column({ type: 'int', default: 0 })
    otherCosts: number;

    @Column({ type: 'int', default: 0 })
    vatAmount: number;

    /** subtotalNpr + freight + customs + other (what the stock actually cost) */
    @Column({ type: 'int', default: 0 })
    landedTotal: number;

    /** landedTotal + vatAmount (what is owed to the supplier) */
    @Column({ type: 'int', default: 0 })
    totalPayable: number;

    @Column({ type: 'int', default: 0 })
    amountPaid: number;

    @Column({ type: 'varchar', default: 'UNPAID' })
    paymentStatus: PurchasePaymentStatus;

    @Column({ type: 'timestamp', nullable: true })
    receivedAt: Date | null;

    @Column({ type: 'text', nullable: true })
    notes: string | null;

    @OneToMany(() => PurchaseLine, l => l.purchase, { cascade: true })
    lines: PurchaseLine[];
}
