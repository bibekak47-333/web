import {MigrationInterface, QueryRunner} from "typeorm";

export class Barcode1779687232063 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<any> {
        await queryRunner.query(`ALTER TABLE "order_line" ADD "customFieldsSerialcodes" text`, undefined);
        await queryRunner.query(`ALTER TABLE "product_variant" ADD "customFieldsBarcodeconfiguration" jsonb`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<any> {
        await queryRunner.query(`ALTER TABLE "product_variant" DROP COLUMN "customFieldsBarcodeconfiguration"`, undefined);
        await queryRunner.query(`ALTER TABLE "order_line" DROP COLUMN "customFieldsSerialcodes"`, undefined);
   }

}
