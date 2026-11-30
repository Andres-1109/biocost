import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileStorageService } from './file-storage.service.js';
import { UploadPurpose } from './upload-purposes.js';

const storageEnv = {
  STORAGE_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com',
  STORAGE_REGION: 'us-east-005',
  STORAGE_ACCESS_KEY_ID: 'keyidfake',
  STORAGE_SECRET_ACCESS_KEY: 'secretfake',
  STORAGE_BUCKET_NAME: 'biocost-storage',
};

const COMPANY = '11111111-1111-4111-8111-111111111111';
const OTHER_COMPANY = '22222222-2222-4222-8222-222222222222';

const makeService = (env: Record<string, string>) =>
  new FileStorageService(new ConfigService(env));

describe('FileStorageService', () => {
  const service = makeService(storageEnv);

  it('presigns a PUT with content-type and content-length signed', async () => {
    const result = await service.createPresignedUpload({
      companyId: COMPANY,
      purpose: UploadPurpose.INVOICE,
      contentType: 'application/pdf',
      size: 1024,
    });

    expect(result.key).toMatch(
      new RegExp(`^invoices/${COMPANY}/\\d{4}/\\d{2}/[0-9a-f-]{36}\\.pdf$`),
    );
    const url = new URL(result.uploadUrl);
    expect(url.host).toBe('biocost-storage.s3.us-east-005.backblazeb2.com');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    const signed = url.searchParams.get('X-Amz-SignedHeaders');
    expect(signed).toContain('content-length');
    expect(signed).toContain('content-type');
    // No SDK checksum params the browser could not reproduce.
    expect(url.search).not.toMatch(/checksum/i);
    expect(result.headers).toEqual({ 'Content-Type': 'application/pdf' });
  });

  it('returns a presigned GET preview, never a public URL', async () => {
    const { key, previewUrl } = await service.createPresignedUpload({
      companyId: COMPANY,
      purpose: UploadPurpose.COMPANY_LOGO,
      contentType: 'image/png',
      size: 10,
    });
    const url = new URL(previewUrl);
    expect(url.pathname).toBe(`/${key}`);
    expect(url.searchParams.get('X-Amz-Signature')).toBeTruthy();
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
  });

  it('resolves optional keys to signed URLs and passes null through', async () => {
    await expect(service.resolveDownloadUrl(null)).resolves.toBeNull();
    await expect(
      service.resolveDownloadUrl('invoices/2026/11/x.pdf'),
    ).resolves.toContain('X-Amz-Signature=');
  });

  it('rejects a disallowed content type for the purpose', async () => {
    await expect(
      service.createPresignedUpload({
        companyId: COMPANY,
        purpose: UploadPurpose.COMPANY_LOGO,
        contentType: 'application/pdf',
        size: 1024,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects files over the purpose limit (invoice: 5 MB)', async () => {
    await expect(
      service.createPresignedUpload({
        companyId: COMPANY,
        purpose: UploadPurpose.INVOICE,
        contentType: 'image/png',
        size: 5 * 1024 * 1024 + 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('only accepts keys it could have issued for the purpose and company', async () => {
    const { key } = await service.createPresignedUpload({
      companyId: COMPANY,
      purpose: UploadPurpose.INVOICE,
      contentType: 'image/jpeg',
      size: 10,
    });
    expect(service.isValidKey(key, UploadPurpose.INVOICE, COMPANY)).toBe(true);
    expect(service.isValidKey(key, UploadPurpose.COMPANY_LOGO, COMPANY)).toBe(
      false,
    );
    // Another company's file can never be adopted.
    expect(service.isValidKey(key, UploadPurpose.INVOICE, OTHER_COMPANY)).toBe(
      false,
    );
    expect(service.isValidKey(key, UploadPurpose.INVOICE, 'not-a-uuid')).toBe(
      false,
    );
    expect(
      service.isValidKey(
        'invoices/../secrets.pdf',
        UploadPurpose.INVOICE,
        COMPANY,
      ),
    ).toBe(false);
    expect(
      service.isValidKey(
        'https://evil.test/a.pdf',
        UploadPurpose.INVOICE,
        COMPANY,
      ),
    ).toBe(false);
  });

  it('returns 503 when storage is not configured', async () => {
    const unconfigured = makeService({});
    await expect(
      unconfigured.createPresignedUpload({
        companyId: COMPANY,
        purpose: UploadPurpose.INVOICE,
        contentType: 'image/png',
        size: 10,
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
