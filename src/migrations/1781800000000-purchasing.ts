import { MigrationInterface, QueryRunner } from "typeorm";

export class Purchasing1781800000000 implements MigrationInterface {
    name = "Purchasing1781800000000";

    public async up(queryRunner: QueryRunner): Promise<any> {
        await queryRunner.query(`CREATE TABLE \"supplier\" (\"createdAt\" TIMESTAMP NOT NULL DEFAULT now(), \"updatedAt\" TIMESTAMP NOT NULL DEFAULT now(), \"name\" character varying NOT NULL, \"code\" character varying, \"type\" character varying NOT NULL DEFAULT 'LOCAL', \"phone\" character varying, \"email\" character varying, \"address\" text, \"panNumber\" character varying, \"notes\" text, \"enabled\" boolean NOT NULL DEFAULT true, \"deletedAt\" TIMESTAMP, \"id\" SERIAL NOT NULL, CONSTRAINT \"PK_2bc0d2cab6276144d2ff98a2828\" PRIMARY KEY (\"id\"))`, undefined);
        await queryRunner.query(`CREATE UNIQUE INDEX \"IDX_e1183babf2fed1bb440905b1e5\" ON \"supplier\" (\"code\") `, undefined);
        await queryRunner.query(`CREATE TABLE \"purchase\" (\"createdAt\" TIMESTAMP NOT NULL DEFAULT now(), \"updatedAt\" TIMESTAMP NOT NULL DEFAULT now(), \"billNumber\" character varying NOT NULL, \"billDate\" TIMESTAMP NOT NULL, \"origin\" character varying NOT NULL DEFAULT 'LOCAL', \"status\" character varying NOT NULL DEFAULT 'DRAFT', \"currencyCode\" character varying NOT NULL DEFAULT 'NPR', \"exchangeRate\" double precision NOT NULL DEFAULT '1', \"subtotal\" integer NOT NULL DEFAULT '0', \"subtotalNpr\" integer NOT NULL DEFAULT '0', \"freightCost\" integer NOT NULL DEFAULT '0', \"customsDuty\" integer NOT NULL DEFAULT '0', \"otherCosts\" integer NOT NULL DEFAULT '0', \"vatAmount\" integer NOT NULL DEFAULT '0', \"landedTotal\" integer NOT NULL DEFAULT '0', \"totalPayable\" integer NOT NULL DEFAULT '0', \"amountPaid\" integer NOT NULL DEFAULT '0', \"paymentStatus\" character varying NOT NULL DEFAULT 'UNPAID', \"receivedAt\" TIMESTAMP, \"notes\" text, \"id\" SERIAL NOT NULL, \"supplierId\" integer NOT NULL, CONSTRAINT \"PK_86cc2ebeb9e17fc9c0774b05f69\" PRIMARY KEY (\"id\"))`, undefined);
        await queryRunner.query(`CREATE INDEX \"IDX_b4ee84e23fdff57bb8bfefbf99\" ON \"purchase\" (\"supplierId\") `, undefined);
        await queryRunner.query(`CREATE INDEX \"IDX_3f7ca4b0897d9aaf2130797112\" ON \"purchase\" (\"status\") `, undefined);
        await queryRunner.query(`CREATE TABLE \"purchase_line\" (\"createdAt\" TIMESTAMP NOT NULL DEFAULT now(), \"updatedAt\" TIMESTAMP NOT NULL DEFAULT now(), \"productVariantId\" integer NOT NULL, \"sku\" character varying NOT NULL DEFAULT '', \"variantName\" character varying NOT NULL DEFAULT '', \"quantity\" integer NOT NULL, \"unitCost\" integer NOT NULL, \"landedUnitCost\" integer NOT NULL DEFAULT '0', \"id\" SERIAL NOT NULL, \"purchaseId\" integer, CONSTRAINT \"PK_965aadeec5e87dcdbda24186c05\" PRIMARY KEY (\"id\"))`, undefined);
        await queryRunner.query(`CREATE INDEX \"IDX_5e5b05ec9f4051800c8bd4fa5b\" ON \"purchase_line\" (\"purchaseId\") `, undefined);
        await queryRunner.query(`ALTER TABLE \"purchase\" ADD CONSTRAINT \"FK_b4ee84e23fdff57bb8bfefbf998\" FOREIGN KEY (\"supplierId\") REFERENCES \"supplier\"(\"id\") ON DELETE NO ACTION ON UPDATE NO ACTION`, undefined);
        await queryRunner.query(`ALTER TABLE \"purchase_line\" ADD CONSTRAINT \"FK_5e5b05ec9f4051800c8bd4fa5b6\" FOREIGN KEY (\"purchaseId\") REFERENCES \"purchase\"(\"id\") ON DELETE CASCADE ON UPDATE NO ACTION`, undefined);
        await queryRunner.query(`ALTER TABLE \"product_variant\" ADD \"customFieldsCostprice\" integer`, undefined);
        await queryRunner.query(`ALTER TABLE \"product_variant\" ADD \"customFieldsWeightkg\" double precision`, undefined);
        await queryRunner.query(`ALTER TABLE \"order_line\" ADD \"customFieldsUnitcost\" integer`, undefined);
        await queryRunner.query(`ALTER TABLE \"order\" ADD \"customFieldsSaleschannel\" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE \"order\" ADD \"customFieldsNcmdestinationbranch\" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE \"fulfillment\" ADD \"customFieldsNcmstatus\" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE \"customer\" ADD \"customFieldsWhatsappnumber\" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE \"customer\" ADD \"customFieldsSocialhandle\" character varying(255)`, undefined);
        await queryRunner.query(`ALTER TABLE \"customer\" ADD \"customFieldsAcquisitionchannel\" character varying(255)`, undefined);
    }

    public async down(queryRunner: QueryRunner): Promise<any> {
        await queryRunner.query(`ALTER TABLE \"customer\" DROP COLUMN \"customFieldsAcquisitionchannel\"`, undefined);
        await queryRunner.query(`ALTER TABLE \"customer\" DROP COLUMN \"customFieldsSocialhandle\"`, undefined);
        await queryRunner.query(`ALTER TABLE \"customer\" DROP COLUMN \"customFieldsWhatsappnumber\"`, undefined);
        await queryRunner.query(`ALTER TABLE \"fulfillment\" DROP COLUMN \"customFieldsNcmstatus\"`, undefined);
        await queryRunner.query(`ALTER TABLE \"order\" DROP COLUMN \"customFieldsNcmdestinationbranch\"`, undefined);
        await queryRunner.query(`ALTER TABLE \"order\" DROP COLUMN \"customFieldsSaleschannel\"`, undefined);
        await queryRunner.query(`ALTER TABLE \"order_line\" DROP COLUMN \"customFieldsUnitcost\"`, undefined);
        await queryRunner.query(`ALTER TABLE \"product_variant\" DROP COLUMN \"customFieldsWeightkg\"`, undefined);
        await queryRunner.query(`ALTER TABLE \"product_variant\" DROP COLUMN \"customFieldsCostprice\"`, undefined);
        await queryRunner.query(`ALTER TABLE \"purchase_line\" DROP CONSTRAINT \"FK_5e5b05ec9f4051800c8bd4fa5b6\"`, undefined);
        await queryRunner.query(`ALTER TABLE \"purchase\" DROP CONSTRAINT \"FK_b4ee84e23fdff57bb8bfefbf998\"`, undefined);
        await queryRunner.query(`DROP INDEX \"public\".\"IDX_5e5b05ec9f4051800c8bd4fa5b\"`, undefined);
        await queryRunner.query(`DROP TABLE \"purchase_line\"`, undefined);
        await queryRunner.query(`DROP INDEX \"public\".\"IDX_3f7ca4b0897d9aaf2130797112\"`, undefined);
        await queryRunner.query(`DROP INDEX \"public\".\"IDX_b4ee84e23fdff57bb8bfefbf99\"`, undefined);
        await queryRunner.query(`DROP TABLE \"purchase\"`, undefined);
        await queryRunner.query(`DROP INDEX \"public\".\"IDX_e1183babf2fed1bb440905b1e5\"`, undefined);
        await queryRunner.query(`DROP TABLE \"supplier\"`, undefined);
    }
}
