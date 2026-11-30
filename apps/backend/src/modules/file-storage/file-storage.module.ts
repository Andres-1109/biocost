import { Global, Module } from '@nestjs/common';
import { FileStorageController } from './file-storage.controller.js';
import { FileStorageService } from './file-storage.service.js';

@Global()
@Module({
  controllers: [FileStorageController],
  providers: [FileStorageService],
  exports: [FileStorageService],
})
export class FileStorageModule {}
