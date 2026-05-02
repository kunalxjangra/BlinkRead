import { z } from 'zod';
import { SHORT_CODE_REGEX } from '../lib/charset';

export const secretCreateSchema = z.object({
  // For chunked uploads, encryptedBlob is empty string; for inline, it contains the data
  encryptedBlob: z.string(),
  iv: z.string().min(1),
  wrappedKey: z.string().optional(),
  wrappedKeyIv: z.string().optional(),
  pbkdf2Salt: z.string().optional(),
  lookupHash: z.string().min(64).max(64),
  deleteTokenHash: z.string().min(64).max(64),
  burnAfterRead: z.boolean(),
  maxViewCount: z.number().int().min(1).max(999999).nullable().optional(),
  hasPassword: z.boolean(),
  // Fix #9: Use shared charset regex (excludes ambiguous chars I, L, O, 0, 1)
  shortCode: z.string().regex(SHORT_CODE_REGEX, 'Invalid shortCode format'),
  // Fix #6: expiryMinutes is optional; null/missing means "never expires"
  expiryMinutes: z.number().int().min(5).max(52560000).optional(),
  expiresAt: z.string().optional().nullable(),
  unlockAfter: z.string().optional().nullable().refine(
    val => !val || new Date(val).getTime() > Date.now(),
    { message: 'unlockAfter must be in the future' }
  ),
  contentType: z.enum(['text', 'file', 'image', 'link', 'bundle']),
  sizeBytes: z.number().int().min(0).max(750 * 1024 * 1024, 'Size must be <= 750MB'),
  // Fix #3: Flag for chunked upload flow (large files uploaded in separate requests)
  isChunkedUpload: z.boolean().optional(),
}).refine(
  data => {
    // For chunked uploads, encryptedBlob can be empty
    if (data.isChunkedUpload) return true;
    // For inline uploads, encryptedBlob must be non-empty
    return data.encryptedBlob.length > 0;
  },
  { message: 'encryptedBlob is required for non-chunked uploads' }
).refine(
  data => {
    if (!data.unlockAfter || !data.expiryMinutes) return true;
    const expiresAt = new Date(Date.now() + data.expiryMinutes * 60000);
    return new Date(data.unlockAfter).getTime() < expiresAt.getTime();
  },
  { message: 'unlockAfter must be before expiresAt — vault would be permanently inaccessible' }
);
