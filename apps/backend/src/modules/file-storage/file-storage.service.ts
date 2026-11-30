import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { UPLOAD_RULES, UploadPurpose } from './upload-purposes.js';

export const PRESIGNED_URL_TTL_SECONDS = 300;

export interface PresignedUpload {
  uploadUrl: string;
  key: string;
  publicUrl: string;
  /** Headers the client must send unchanged with the PUT request. */
  headers: Record<string, string>;
  expiresIn: number;
}

@Injectable()
export class FileStorageService {
  private readonly client: S3Client | null;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor(config: ConfigService) {
    const accountId = config.get<string>('CLOUDFLARE_R2_ACCOUNT_ID');
    const accessKeyId = config.get<string>('CLOUDFLARE_R2_ACCESS_KEY_ID');
    const secretAccessKey = config.get<string>(
      'CLOUDFLARE_R2_SECRET_ACCESS_KEY',
    );
    this.bucket = config.get<string>('CLOUDFLARE_R2_BUCKET_NAME') ?? '';
    this.publicBaseUrl = (
      config.get<string>('CLOUDFLARE_R2_PUBLIC_URL') ?? ''
    ).replace(/\/+$/, '');

    const configured =
      accountId &&
      accessKeyId &&
      secretAccessKey &&
      this.bucket &&
      this.publicBaseUrl;

    this.client = configured
      ? new S3Client({
          region: 'auto',
          endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
          credentials: { accessKeyId, secretAccessKey },
        })
      : null;
  }

  /**
   * Presigned PUT URL for `key`. Content-Type and Content-Length are part of
   * the signature, so R2 rejects an upload of a different type or size.
   */
  async getUploadUrl(
    key: string,
    contentType: string,
    contentLength: number,
  ): Promise<string> {
    const client = this.requireClient();
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: contentLength,
    });
    return getSignedUrl(client, command, {
      expiresIn: PRESIGNED_URL_TTL_SECONDS,
      signableHeaders: new Set(['content-type', 'content-length']),
    });
  }

  getPublicUrl(key: string): string {
    return `${this.publicBaseUrl}/${key
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
  }

  /**
   * True only for URLs this service handed out. Use it before persisting any
   * client-supplied file URL (logoUrl, facturaUrl) so arbitrary links can't be
   * stored.
   */
  isStoredFileUrl(url: string): boolean {
    return !!this.publicBaseUrl && url.startsWith(`${this.publicBaseUrl}/`);
  }

  /** Validates an upload request and returns everything the client needs. */
  async createPresignedUpload(input: {
    purpose: UploadPurpose;
    contentType: string;
    size: number;
  }): Promise<PresignedUpload> {
    const rule = UPLOAD_RULES[input.purpose];
    const extension = rule.contentTypes[input.contentType];

    if (!extension) {
      throw new BadRequestException(
        `Tipo de archivo no permitido. Formatos aceptados: ${Object.values(
          rule.contentTypes,
        ).join(', ')}`,
      );
    }
    if (input.size > rule.maxBytes) {
      throw new BadRequestException(
        `El archivo supera el tamaño máximo de ${rule.maxBytes / (1024 * 1024)} MB`,
      );
    }

    // Server-generated key: never trust the client's file name in the path.
    const now = new Date();
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const key = `${rule.folder}/${now.getUTCFullYear()}/${month}/${randomUUID()}.${extension}`;

    return {
      uploadUrl: await this.getUploadUrl(key, input.contentType, input.size),
      key,
      publicUrl: this.getPublicUrl(key),
      headers: { 'Content-Type': input.contentType },
      expiresIn: PRESIGNED_URL_TTL_SECONDS,
    };
  }

  private requireClient(): S3Client {
    if (!this.client) {
      throw new ServiceUnavailableException(
        'El almacenamiento de archivos no está configurado',
      );
    }
    return this.client;
  }
}
