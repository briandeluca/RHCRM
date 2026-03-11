import { Module, Global } from '@nestjs/common';
import { TwentyApiService } from './twenty-api.service';
import { TwentyMetadataService } from './twenty-metadata.service';
import { TwentySchemaProvisionerService } from './twenty-schema-provisioner.service';

@Global()
@Module({
  providers: [TwentyApiService, TwentyMetadataService, TwentySchemaProvisionerService],
  exports: [TwentyApiService, TwentyMetadataService],
})
export class TwentyApiModule {}
