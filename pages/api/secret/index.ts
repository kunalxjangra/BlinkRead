import { NextApiRequest, NextApiResponse } from 'next';
import { ISecret, SECRETS_COLLECTION } from '../../../models/Secret';
import { secretCreateSchema } from '../../../middleware/validate';
import { rateLimit } from '../../../middleware/rateLimit';
import { applySecureHeaders } from '../../../middleware/secureHeaders';
import { connectDB } from '../../../lib/db';
import cryptoNode from 'crypto';

// Fix #3: Lowered to 4MB — safe for Vercel's 4.5MB hard limit.
// Large files use the chunked upload flow via /api/secret/[shortCode]/upload.
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '4mb',
    },
  },
};

function verifyAdminSecret(req: NextApiRequest): boolean {
  const adminSecretRaw = req.headers['x-admin-secret'];
  const adminSecret = Array.isArray(adminSecretRaw) ? adminSecretRaw[0] : adminSecretRaw;
  const expectedSecret = process.env.ADMIN_SECRET;
  if (!expectedSecret || !adminSecret) return false;
  try {
    const a = Buffer.from(adminSecret.trim());
    const b = Buffer.from(expectedSecret.trim());
    if (a.length !== b.length) return false;
    return cryptoNode.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

// Static PIN verification using constant-time comparison.
function verifyTOTP(_secret: string, token: string): boolean {
  const totpSecret = process.env.ADMIN_TOTP_SECRET;
  if (!totpSecret) return true;
  try {
    const normalizedToken = (token || '').trim();
    if (!normalizedToken) return false;
    const a = Buffer.from(normalizedToken);
    const b = Buffer.from(totpSecret.trim());
    if (a.length !== b.length) return false;
    return cryptoNode.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  applySecureHeaders(res);

  // ─── GET: Admin list all secrets ─────────────────────────────────────────
  if (req.method === 'GET') {
    if (!verifyAdminSecret(req)) return res.status(401).json({ error: 'Unauthorized' });

    const totpToken = req.headers['x-totp-token'];
    if (process.env.ADMIN_TOTP_SECRET) {
      const token = Array.isArray(totpToken) ? totpToken[0] : totpToken;
      if (!token || !verifyTOTP(process.env.ADMIN_TOTP_SECRET, token)) {
        return res.status(401).json({ error: 'TOTP_REQUIRED' });
      }
    }

    try {
      const db = await connectDB();
      const snapshot = await db
        .collection(SECRETS_COLLECTION)
        .orderBy('createdAt', 'desc')
        .get();

      const secrets = snapshot.docs
        .map(d => {
        const data = d.data() as ISecret;
        return {
          shortCode: data.shortCode,
          contentType: data.contentType,
          createdAt: data.createdAt,
          expiresAt: data.expiresAt,
          burnAfterRead: data.burnAfterRead,
          maxViewCount: data.maxViewCount,
          viewCount: data.viewCount,
          sizeBytes: data.sizeBytes,
          isDeleted: data.isDeleted,
          deletedAt: data.deletedAt,
          deletedBy: data.deletedBy,
          unlockAfter: data.unlockAfter,
        };
      });

      const now = Date.now();
      const totalSizeBytes = secrets.filter(s => !s.isDeleted).reduce((acc, s) => acc + (s.sizeBytes || 0), 0);
      const activeCount = secrets.filter(s => !s.isDeleted && new Date(s.expiresAt).getTime() > now).length;
      // Only count admin-deleted vaults (exclude burned/expired from "deleted" count)
      const deletedCount = secrets.filter(s => s.isDeleted && s.deletedBy === 'admin').length;
      const burnedCount = secrets.filter(s => s.isDeleted && (s.deletedBy === 'burn')).length;
      const expiredCount = secrets.filter(s => s.isDeleted && s.deletedBy === 'expired').length;
      const userDeletedCount = secrets.filter(s => s.isDeleted && s.deletedBy === 'user').length;

      return res.status(200).json({
        secrets,
        stats: { totalSizeBytes, activeCount, deletedCount, burnedCount, expiredCount, userDeletedCount },
        totpRequired: !!process.env.ADMIN_TOTP_SECRET,
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Admin database error: ' + (err.message || 'Unknown') });
    }
  }

  // ─── DELETE: Admin force-delete (single or bulk) ──────────────────────────
  if (req.method === 'DELETE') {
    if (!verifyAdminSecret(req)) return res.status(401).json({ error: 'Unauthorized' });

    const totpToken = req.headers['x-totp-token'];
    if (process.env.ADMIN_TOTP_SECRET) {
      const token = Array.isArray(totpToken) ? totpToken[0] : totpToken;
      if (!token || !verifyTOTP(process.env.ADMIN_TOTP_SECRET, token)) {
        return res.status(401).json({ error: 'TOTP_REQUIRED' });
      }
    }

    const db = await connectDB();
    const { shortCode, shortCodes } = req.body as { shortCode?: string; shortCodes?: string[] };
    const now = new Date().toISOString();

    // Bulk delete
    if (shortCodes && Array.isArray(shortCodes)) {
      const valid = shortCodes.filter(c => /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c.toUpperCase()));
      if (valid.length === 0) return res.status(400).json({ error: 'No valid shortCodes provided' });

      try {
        let deletedCount = 0;
        const queryChunks = [];
        for (let i = 0; i < valid.length; i += 30) queryChunks.push(valid.slice(i, i + 30));

        const firestore = db;
        for (const chunk of queryChunks) {
          const snap = await db.collection(SECRETS_COLLECTION)
            .where('shortCode', 'in', chunk.map(c => c.toUpperCase()))
            .get();

          // Process all docs in parallel for speed
          await Promise.all(
            snap.docs.map(async (d) => {
              const data = d.data();
              if (data.isDeleted) {
                // History -> Permanent wipe (recursiveDelete handles chunks automatically)
                await firestore.recursiveDelete(d.ref);
              } else {
                // Active -> Soft delete
                await d.ref.update({ isDeleted: true, deletedAt: now, deletedBy: 'admin' });
              }
              deletedCount++;
            })
          );
        }

        return res.status(200).json({ success: true, deleted: deletedCount });
      } catch (err: any) {
        return res.status(500).json({ error: 'Bulk delete error: ' + err.message });
      }
    }

    // Single delete
    if (!shortCode || typeof shortCode !== 'string') return res.status(400).json({ error: 'shortCode required' });
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(shortCode.toUpperCase())) return res.status(400).json({ error: 'Invalid shortCode format' });

    try {
      const snap = await db.collection(SECRETS_COLLECTION)
        .where('shortCode', '==', shortCode.toUpperCase())
        .get();

      if (snap.empty) return res.status(404).json({ error: 'Secret not found' });

      const doc = snap.docs[0];
      const data = doc.data();

      if (data.isDeleted) {
        // History -> Permanent wipe (recursiveDelete handles chunks automatically)
        await db.recursiveDelete(doc.ref);
      } else {
        // Active -> Move to history
        await doc.ref.update({ isDeleted: true, deletedAt: now, deletedBy: 'admin' });
      }
      return res.status(200).json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: 'Delete error: ' + err.message });
    }
  }

  // ─── POST: Create a new secret ────────────────────────────────────────────
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const allowed = await rateLimit(req, res, 'create');
  if (!allowed) return;

  const parsed = secretCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Validation failed', details: parsed.error.issues });

  const data = parsed.data;

  let db;
  try {
    db = await connectDB();
  } catch (err: any) {
    return res.status(500).json({ error: 'Database connection failed: ' + err.message });
  }

  try {
    const shortCode = data.shortCode;

    // Collision check
    const existing = await db.collection(SECRETS_COLLECTION)
      .where('shortCode', '==', shortCode)
      .get();
    if (!existing.empty) return res.status(409).json({ error: 'Collision, try again' });

    // ipHash removed — storing IP hashes enables user tracing via salt+subpoena

    const isChunkedUpload = !!data.isChunkedUpload;
    const CHUNK_SIZE = 800 * 1024; // 800KB limit per document chunk
    const fullBlob = data.encryptedBlob;
    const isChunked = isChunkedUpload || fullBlob.length > CHUNK_SIZE;

    // Fix #3: Generate upload token for chunked uploads
    let uploadToken: string | null = null;
    let uploadTokenHash: string | null = null;
    if (isChunkedUpload) {
      uploadToken = cryptoNode.randomBytes(32).toString('hex');
      uploadTokenHash = cryptoNode.createHash('sha256').update(uploadToken).digest('hex');
    }

    // Fix #6: Proper no-expiry handling.
    // If neither expiryMinutes nor expiresAt is provided, use sentinel "never expires" value.
    let computedExpiresAt: string;
    if (data.expiryMinutes) {
      computedExpiresAt = new Date(Date.now() + data.expiryMinutes * 60000).toISOString();
    } else if (data.expiresAt) {
      computedExpiresAt = new Date(data.expiresAt).toISOString();
    } else {
      // No expiry — use sentinel value per model convention
      computedExpiresAt = '9999-12-31T23:59:59.999Z';
    }

    const newSecret: ISecret = {
      shortCode,
      lookupHash: data.lookupHash,
      deleteTokenHash: data.deleteTokenHash,
      encryptedBlob: isChunked ? '' : fullBlob,
      iv: data.iv,
      wrappedKey: data.wrappedKey ?? null,
      wrappedKeyIv: data.wrappedKeyIv ?? null,
      pbkdf2Salt: data.pbkdf2Salt ?? null,
      burnAfterRead: data.burnAfterRead,
      maxViewCount: data.maxViewCount ?? null,
      hasPassword: data.hasPassword,
      unlockAfter: data.unlockAfter ?? null,
      expiresAt: computedExpiresAt,
      createdAt: new Date().toISOString(),
      viewCount: 0,
      sizeBytes: data.sizeBytes || (data.encryptedBlob ? Buffer.from(data.encryptedBlob, 'base64').length : 0),
      contentType: data.contentType,
      // ipHash removed — zero traceability
      isDeleted: false,
      deletedAt: null,
      deletedBy: null,
      isChunked,
      uploadTokenHash,
    };

    const docRef = await db.collection(SECRETS_COLLECTION).add(newSecret);

    // For inline (non-chunked) uploads with large blobs, chunk into Firestore sub-docs
    if (!isChunkedUpload && isChunked) {
      const chunksRef = docRef.collection('chunks');
      let chunkIndex = 0;
      let batch = db.batch();
      let opsInBatch = 0;

      const batches: any[] = [];

      for (let i = 0; i < fullBlob.length; i += CHUNK_SIZE) {
        const chunkData = fullBlob.slice(i, i + CHUNK_SIZE);
        const chunkDocRef = chunksRef.doc(`chunk_${chunkIndex}`);
        batch.set(chunkDocRef, { index: chunkIndex, data: chunkData });
        chunkIndex++;
        opsInBatch++;

        if (opsInBatch >= 10) {
          batches.push(batch);
          batch = db.batch();
          opsInBatch = 0;
        }
      }
      if (opsInBatch > 0) {
        batches.push(batch);
      }
      
      // Process batches with limited concurrency (5 at a time) to prevent Firestore DEADLINE_EXCEEDED
      const CONCURRENCY = 5;
      for (let i = 0; i < batches.length; i += CONCURRENCY) {
        const currentBatches = batches.slice(i, i + CONCURRENCY);
        await Promise.all(currentBatches.map(b => b.commit()));
      }
    }

    // For chunked uploads, return the upload token so client can send chunks
    if (isChunkedUpload) {
      return res.status(201).json({ shortCode, uploadToken });
    }

    return res.status(201).json({ shortCode });
  } catch (error: any) {
    return res.status(500).json({ error: 'Internal server error: ' + (error.message || 'Unknown') });
  }
}
