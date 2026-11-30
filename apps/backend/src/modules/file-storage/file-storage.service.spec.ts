import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileStorageService } from './file-storage.service.js';
import { UploadPurpose } from './upload-purposes.js';

const r2Env = {
  CLOUDFLARE_R2_ACCOUNT_ID: 'acc123',
  CLOUDFLARE_R2_ACCESS_KEY_ID: 'AKIAFAKE',
  CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'secretfake',
  CLOUDFLARE_R2_BUCKET_NAME: 'biocost',
  CLOUDFLARE_R2_PUBLIC_URL: 'https://files.biocost.test/',
};

const makeService = (env: Record<string, string>) =>
  new FileStorageService(new ConfigService(env));

describe('FileStorageService', () => {
  const service = makeService(r2Env);

  it('presigns a PUT with content-type and content-length signed', async () => {
    const result = await service.createPresignedUpload({
      purpose: UploadPurpose.INVOICE,
      contentType: 'application/pdf',
      size: 1024,
    });

    expect(result.key).toMatch(/^invoices\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/);
    const url = new URL(result.uploadUrl);
    expect(url.host).toBe('biocost.acc123.r2.cloudflarestorage.com');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain(
      'content-length',
    );
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain(
      'content-type',
    );
    expect(result.publicUrl).toBe(`https://files.biocost.test/${result.key}`);
    expect(result.headers).toEqual({ 'Content-Type': 'application/pdf' });
  });

  it('rejects a disallowed content type for the purpose', async () => {
    await expect(
      service.createPresignedUpload({
        purpose: UploadPurpose.COMPANY_LOGO,
        contentType: 'application/pdf',
        size: 1024,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects files over the purpose limit (invoice: 5 MB)', async () => {
    await expect(
      service.createPresignedUpload({
        purpose: UploadPurpose.INVOICE,
        contentType: 'image/png',
        size: 5 * 1024 * 1024 + 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('only recognizes URLs under its own public base', () => {
    expect(service.isStoredFileUrl('https://files.biocost.test/a/b.png')).toBe(
      true,
    );
    expect(service.isStoredFileUrl('https://evil.test/a.png')).toBe(false);
    expect(
      service.isStoredFileUrl('https://files.biocost.test.evil.test/a.png'),
    ).toBe(false);
  });

  it('returns 503 when R2 is not configured', async () => {
    const unconfigured = makeService({});
    await expect(
      unconfigured.createPresignedUpload({
        purpose: UploadPurpose.INVOICE,
        contentType: 'image/png',
        size: 10,
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(unconfigured.isStoredFileUrl('https://x.test/a.png')).toBe(false);
  });
});
