import { Body, Controller, Post } from '@nestjs/common';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import { CurrentMembership } from '../../common/decorators/auth.decorators.js';
import { CreatePresignedUploadDto } from './dto/create-presigned-upload.dto.js';
import { FileStorageService } from './file-storage.service.js';

// Authenticated by the global JwtAuthGuard. Keys are scoped to the caller's
// company, so files of different companies never share a path.
@Controller('files')
export class FileStorageController {
  constructor(private readonly fileStorage: FileStorageService) {}

  @Post('presign')
  presign(
    @CurrentMembership() membership: ActiveMembership,
    @Body() dto: CreatePresignedUploadDto,
  ) {
    return this.fileStorage.createPresignedUpload({
      ...dto,
      companyId: membership.companyId,
    });
  }
}
