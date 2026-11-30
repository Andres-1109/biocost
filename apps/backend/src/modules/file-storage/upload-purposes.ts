export enum UploadPurpose {
  COMPANY_LOGO = 'COMPANY_LOGO',
  INVOICE = 'INVOICE',
}

interface PurposeRule {
  folder: string;
  maxBytes: number;
  /** Allowed MIME type -> file extension used in the generated key. */
  contentTypes: Record<string, string>;
}

const MB = 1024 * 1024;

// Single source of truth for what each upload slot accepts (HU-09, HU-16).
export const UPLOAD_RULES: Record<UploadPurpose, PurposeRule> = {
  [UploadPurpose.COMPANY_LOGO]: {
    folder: 'company-logos',
    maxBytes: 2 * MB,
    contentTypes: {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
    },
  },
  [UploadPurpose.INVOICE]: {
    folder: 'invoices',
    maxBytes: 5 * MB,
    contentTypes: {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'application/pdf': 'pdf',
    },
  },
};
