import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { UPLOAD_RULES, UploadPurpose } from './upload-purposes.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const UPLOAD_URL_TTL_SECONDS = 300;
export const DOWNLOAD_URL_TTL_SECONDS = 600;

export interface PresignedUpload {
  uploadUrl: string;
  /** Storage key: the only value the caller should persist. */
  key: string;
  /** Short-lived signed GET URL, so the client can preview right away. */
  previewUrl: string;
  /** Headers the client must send unchanged with the PUT request. */
  headers: Record<string, string>;
  expiresIn: number;
}

/**
 * Private S3-compatible bucket (Backblaze B2 today). Nothing is public: the
 * database stores object keys, and every read goes through a short-lived
 * presigned GET URL (INSTRUCTIONS.md Section 5, "File storage access").
 */
@Injectable()
export class FileStorageService {
  private readonly client: S3Client | null;
  private readonly bucket: string;

  constructor(config: ConfigService) {
    const endpoint = config.get<string>('STORAGE_ENDPOINT');
    const region = config.get<string>('STORAGE_REGION');
    const accessKeyId = config.get<string>('STORAGE_ACCESS_KEY_ID');
    const secretAccessKey = config.get<string>('STORAGE_SECRET_ACCESS_KEY');
    this.bucket = config.get<string>('STORAGE_BUCKET_NAME') ?? '';

    this.client =
      endpoint && region && accessKeyId && secretAccessKey && this.bucket
        ? new S3Client({
            endpoint,
            region,
            credentials: { accessKeyId, secretAccessKey },
            // Newer AWS SDKs add CRC32 checksum params to every request;
            // non-AWS providers and browser PUTs to presigned URLs can't
            // satisfy them, so only send checksums when an operation requires it.
            requestChecksumCalculation: 'WHEN_REQUIRED',
            responseChecksumValidation: 'WHEN_REQUIRED',
          })
        : null;
  }

  /**
   * Presigned PUT URL for `key`. Content-Type and Content-Length are part of
   * the signature, so the provider rejects an upload of another type or size.
   */
  async getUploadUrl(
    key: string,
    contentType: string,
    contentLength: number,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: contentLength,
    });
    return getSignedUrl(this.requireClient(), command, {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
      signableHeaders: new Set(['content-type', 'content-length']),
    });
  }

  /**
   * Fresh presigned GET URL for a stored key. Resolve keys with this on every
   * response that exposes a file; never persist or cache the result.
   */
  async getDownloadUrl(
    key: string,
    expiresIn = DOWNLOAD_URL_TTL_SECONDS,
  ): Promise<string> {
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    return getSignedUrl(this.requireClient(), command, { expiresIn });
  }

  /** Null-safe variant for optional fields such as logoUrl / facturaUrl. */
  async resolveDownloadUrl(key: string | null | undefined) {
    return key ? this.getDownloadUrl(key) : null;
  }

  /**
   * True only for keys this service issues for `purpose` AND `companyId`.
   * Check every client-supplied key with it before persisting, so a company
   * can never point its logo or invoice at another company's file.
   */
  isValidKey(key: string, purpose: UploadPurpose, companyId: string): boolean {
    if (!UUID.test(companyId)) return false;
    const rule = UPLOAD_RULES[purpose];
    const extensions = [...new Set(Object.values(rule.contentTypes))].join('|');
    return new RegExp(
      `^${rule.folder}/${companyId}/\\d{4}/\\d{2}/[0-9a-f-]{36}\\.(${extensions})$`,
    ).test(key);
  }

  /** Validates an upload request and returns everything the client needs. */
  async createPresignedUpload(input: {
    companyId: string;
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
    const key = `${rule.folder}/${input.companyId}/${now.getUTCFullYear()}/${month}/${randomUUID()}.${extension}`;

    return {
      uploadUrl: await this.getUploadUrl(key, input.contentType, input.size),
      key,
      previewUrl: await this.getDownloadUrl(key),
      headers: { 'Content-Type': input.contentType },
      expiresIn: UPLOAD_URL_TTL_SECONDS,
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
