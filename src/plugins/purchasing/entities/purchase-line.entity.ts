import { DeepPartial, ID, EntityId, VendureEntity } from '@vendure/core';
import { Column, Entity, Index, ManyToOne } from 'typeorm';
import { Purchase } from './purchase.entity';

@Entity()
export class PurchaseLine extends VendureEntity {
    constructor(input?: DeepPartial<PurchaseLine>) {
        super(input);
    }

    @Index()
    @ManyToOne(() => Purchase, p => p.lines, { onDelete: 'CASCADE' })
    purchase: Purchase;

    @EntityId()
    productVariantId: ID;

    /** Snapshots so the bill stays readable if the variant is later renamed/deleted */
    @Column({ type: 'varchar', default: '' })
    sku: string;

    @Column({ type: 'varchar', default: '' })
    variantName: string;

    @Column({ type: 'int' })
    quantity: number;

    /** Bill currency minor units */
    @Column({ type: 'int' })
    unitCost: number;

    /** NPR minor units, filled in when the purchase is received */
    @Column({ type: 'int', default: 0 })
    landedUnitCost: number;
}
