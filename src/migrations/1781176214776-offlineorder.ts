import {MigrationInterface, QueryRunner} from "typeorm";

export class Offlineorder1781176214776 implements MigrationInterface {

   public async up(queryRunner: QueryRunner): Promise<any> {
        await queryRunner.query(`ALTER TABLE "order" ADD "customFieldsIsofflineorder" boolean DEFAULT false`, undefined);
   }

   public async down(queryRunner: QueryRunner): Promise<any> {
        await queryRunner.query(`ALTER TABLE "order" DROP COLUMN "customFieldsIsofflineorder"`, undefined);
   }

}
