// models/Secret.ts — Firestore document type

export interface ISecret {
  shortCode: string;
  lookupHash: string;
  deleteTokenHash: string;
  encryptedBlob: string;       // base64 string
  iv: string;
  wrappedKey: string | null;
  wrappedKeyIv: string | null;
  pbkdf2Salt: string | null;
  burnAfterRead: boolean;
  maxViewCount: number | null;
  hasPassword: boolean;
  unlockAfter: string | null;  // ISO string
  expiresAt: string;           // ISO string — "9999-12-31T23:59:59.999Z" = lifetime
  createdAt: string;           // ISO string
  viewCount: number;
  sizeBytes: number;
  contentType: 'text' | 'file' | 'image' | 'link' | 'bundle';
  // ipHash removed — storing IP hashes enables tracing via salt+subpoena
  isDeleted: boolean;
  deletedAt?: string | null;
  deletedBy?: 'admin' | 'burn' | 'expired' | 'user' | null;
  isChunked?: boolean;
  // Fix #3: For chunked upload authentication
  uploadTokenHash?: string | null;
}

export const SECRETS_COLLECTION = 'secrets';
