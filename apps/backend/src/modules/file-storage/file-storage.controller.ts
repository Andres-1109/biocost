import { Body, Controller, Post } from '@nestjs/common';
import { CreatePresignedUploadDto } from './dto/create-presigned-upload.dto.js';
import { FileStorageService } from './file-storage.service.js';

// Becomes authenticated automatically once Stage 3 registers the global
// JwtAuthGuard.
@Controller('files')
export class FileStorageController {
  constructor(private readonly fileStorage: FileStorageService) {}

  @Post('presign')
  presign(@Body() dto: CreatePresignedUploadDto) {
    return this.fileStorage.createPresignedUpload(dto);
  }
}
