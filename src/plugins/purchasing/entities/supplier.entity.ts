import { DeepPartial, VendureEntity } from '@vendure/core';
import { Column, DeleteDateColumn, Entity, Index, OneToMany } from 'typeorm';
import type { SupplierType } from '../types';
import type { Purchase } from './purchase.entity';

@Entity()
export class Supplier extends VendureEntity {
    constructor(input?: DeepPartial<Supplier>) {
        super(input);
    }

    @Column()
    name: string;

    @Index({ unique: true })
    @Column({ type: 'varchar', nullable: true })
    code: string | null;

    @Column({ type: 'varchar', default: 'LOCAL' })
    type: SupplierType;

    @Column({ type: 'varchar', nullable: true })
    phone: string | null;

    @Column({ type: 'varchar', nullable: true })
    email: string | null;

    @Column({ type: 'text', nullable: true })
    address: string | null;

    /** Nepal PAN / VAT number printed on local bills */
    @Column({ type: 'varchar', nullable: true })
    panNumber: string | null;

    @Column({ type: 'text', nullable: true })
    notes: string | null;

    @Column({ type: 'boolean', default: true })
    enabled: boolean;

    @DeleteDateColumn({ nullable: true })
    deletedAt: Date | null;

    @OneToMany('Purchase', (p: Purchase) => p.supplier)
    purchases: Purchase[];
}
