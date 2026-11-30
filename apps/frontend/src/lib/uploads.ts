import axios from "axios";
import { httpClient, type ApiSuccess } from "@/lib/http-client";

export type UploadPurpose = "COMPANY_LOGO" | "INVOICE";

interface UploadRule {
  maxBytes: number;
  contentTypes: string[];
  /** Human-readable formats for hints and errors. */
  formats: string;
}

const MB = 1024 * 1024;

// Mirrors apps/backend/src/modules/file-storage/upload-purposes.ts. The
// backend stays authoritative; this only gives instant feedback.
export const UPLOAD_RULES: Record<UploadPurpose, UploadRule> = {
  COMPANY_LOGO: {
    maxBytes: 2 * MB,
    contentTypes: ["image/png", "image/jpeg", "image/webp"],
    formats: "PNG, JPG o WEBP",
  },
  INVOICE: {
    maxBytes: 5 * MB,
    contentTypes: ["image/png", "image/jpeg", "application/pdf"],
    formats: "PDF, PNG o JPG",
  },
};

export interface PresignedUpload {
  uploadUrl: string;
  key: string;
  previewUrl: string;
  headers: Record<string, string>;
  expiresIn: number;
}

export interface UploadedFile {
  /** Storage key: the only value to persist (logoUrl, facturaUrl). */
  key: string;
  /** Short-lived signed URL for immediate preview; never persist it. */
  previewUrl: string;
  name: string;
  contentType: string;
  size: number;
}

/** Returns a user-facing error, or null if the file is acceptable. */
export function validateFile(
  file: File,
  purpose: UploadPurpose,
): string | null {
  const rule = UPLOAD_RULES[purpose];
  if (!rule.contentTypes.includes(file.type)) {
    return `Formato no permitido. Usa ${rule.formats}.`;
  }
  if (file.size > rule.maxBytes) {
    return `El archivo supera el máximo de ${rule.maxBytes / MB} MB.`;
  }
  return null;
}

/**
 * Asks the backend for a presigned URL, then PUTs the file straight to storage.
 * Only the returned `key` should be persisted (the bucket is private).
 */
export async function uploadFile(
  file: File,
  purpose: UploadPurpose,
  options: {
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<UploadedFile> {
  const { data } = await httpClient.post<ApiSuccess<PresignedUpload>>(
    "/files/presign",
    { purpose, contentType: file.type, size: file.size },
    { signal: options.signal },
  );
  const presigned = data.data;

  // Plain axios (not httpClient): storage is a different origin, needs no cookies,
  // and a retried PUT should be the caller's decision.
  await axios.put(presigned.uploadUrl, file, {
    headers: presigned.headers,
    signal: options.signal,
    onUploadProgress: (event) => {
      if (event.total) {
        options.onProgress?.(Math.round((event.loaded / event.total) * 100));
      }
    },
  });

  return {
    key: presigned.key,
    previewUrl: presigned.previewUrl,
    name: file.name,
    contentType: file.type,
    size: file.size,
  };
}
