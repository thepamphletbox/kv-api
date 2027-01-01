import { Global, Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { sequelizeConfig } from '../config/database.config';
import { models } from '../models';

/**
 * The Postgres connection and every model. Global, so a service only injects
 * what it uses: `@InjectModel(Batch) private readonly batchModel: typeof Batch`,
 * and `Sequelize` for transactions and raw SQL.
 */
@Global()
@Module({
  imports: [SequelizeModule.forRootAsync({ useFactory: sequelizeConfig }), SequelizeModule.forFeature(models)],
  exports: [SequelizeModule],
})
export class DatabaseModule {}
