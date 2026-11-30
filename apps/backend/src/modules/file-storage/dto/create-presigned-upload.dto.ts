import { IsEnum, IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import { UploadPurpose } from '../upload-purposes.js';

export class CreatePresignedUploadDto {
  @IsEnum(UploadPurpose)
  purpose: UploadPurpose;

  @IsString()
  @MaxLength(100)
  contentType: string;

  // Upper bound here is a sanity cap; the per-purpose limit is enforced in
  // FileStorageService.
  @IsInt()
  @Min(1)
  @Max(50 * 1024 * 1024)
  size: number;
}
