import { NextApiRequest, NextApiResponse } from 'next';
import { ISecret, SECRETS_COLLECTION } from '../../../models/Secret';
import { rateLimit } from '../../../middleware/rateLimit';
import { applySecureHeaders } from '../../../middleware/secureHeaders';
import { connectDB } from '../../../lib/db';
import { SHORT_CODE_REGEX } from '../../../lib/charset';
import cryptoNode from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { Redis } from '@upstash/redis';

// ─── Fix #2: Redis-backed confirm token store (serverless-safe) ──────────────
// Falls back to skip validation if Redis is not configured (dev only).
const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = redisUrl && redisToken ? new Redis({ url: redisUrl, token: redisToken }) : null;

const CONFIRM_TOKEN_PREFIX = 'confirm_token:';
const CONFIRM_TOKEN_TTL = 90; // seconds

function generateConfirmToken(): string {
  return cryptoNode.randomBytes(32).toString('hex');
}

async function storeConfirmToken(token: string, lookupHash: string): Promise<void> {
  if (!redis) {
    // Fix [CRITICAL]: Redis not configured — fail closed. Confirm token cannot be stored,
    // so phase-2 retrieval will be blocked. This is intentional: running without Redis
    // in production is insecure. Configure UPSTASH_REDIS_REST_URL + TOKEN to enable retrieval.
    throw new Error('REDIS_NOT_CONFIGURED');
  }
  await redis.set(`${CONFIRM_TOKEN_PREFIX}${token}`, lookupHash, { ex: CONFIRM_TOKEN_TTL });
}

async function consumeConfirmToken(token: string, lookupHash: string): Promise<boolean> {
  if (!redis) {
    // Fix [CRITICAL]: Fail closed — never allow phase-2 without Redis.
    return false;
  }
  try {
    // Atomic get + delete to prevent replay
    const pipeline = redis.pipeline();
    pipeline.get(`${CONFIRM_TOKEN_PREFIX}${token}`);
    pipeline.del(`${CONFIRM_TOKEN_PREFIX}${token}`);
    const results = await pipeline.exec();

    const storedHash = results[0] as string | null;
    if (!storedHash) return false;

    // Timing-safe compare of lookup hashes
    try {
      return cryptoNode.timingSafeEqual(Buffer.from(storedHash), Buffer.from(lookupHash));
    } catch {
      return false;
    }
  } catch {
    return false;
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  applySecureHeaders(res);

  const { shortCode, phase } = req.query;
  if (typeof shortCode !== 'string') return res.status(400).json({ error: 'Invalid request' });

  const normalizedCode = shortCode.toUpperCase().trim();
  // Fix #9: Use shared charset regex for validation
  if (!SHORT_CODE_REGEX.test(normalizedCode)) {
    return res.status(400).json({ error: 'Invalid shortCode format' });
  }

  let db;
  try {
    db = await connectDB();
  } catch (err: any) {
    return res.status(500).json({ error: 'Database connection failed' });
  }

  // ─── GET: Retrieve a secret ───────────────────────────────────────────────
  if (req.method === 'GET') {
    const allowed = await rateLimit(req, res, 'get');
    if (!allowed) return;

    try {
      const lookupHash = cryptoNode.createHash('sha256').update(normalizedCode).digest('hex');

      const snap = await db.collection(SECRETS_COLLECTION)
        .where('lookupHash', '==', lookupHash)
        .where('isDeleted', '==', false)
        .get();

      if (snap.empty) return res.status(404).json({ error: 'NOT_FOUND' });

      const docRef = snap.docs[0].ref;
      const secret = snap.docs[0].data() as ISecret;

      // Prevent retrieval of incomplete chunked uploads
      if (secret.uploadTokenHash) {
        return res.status(403).json({ error: 'Vault is still being encrypted and uploaded. Please wait.' });
      }

      // Expired?
      if (secret.expiresAt && secret.expiresAt !== '9999-12-31T23:59:59.999Z' && new Date(secret.expiresAt).getTime() < Date.now()) {
        await docRef.update({ isDeleted: true, deletedAt: new Date().toISOString(), deletedBy: 'expired' });
        return res.status(404).json({ error: 'NOT_FOUND' });
      }

      // Time-locked?
      if (secret.unlockAfter && new Date(secret.unlockAfter).getTime() > Date.now()) {
        return res.status(403).json({ error: 'LOCKED', unlocksAt: secret.unlockAfter });
      }

      // ─── PHASE 1: VERIFY (default) ─────────────────────────────────────
      if (phase !== 'retrieve') {
        const confirmToken = generateConfirmToken();
        // Fix [CRITICAL]: storeConfirmToken throws 'REDIS_NOT_CONFIGURED' if Redis is absent.
        // Fail closed — block retrieval rather than skip token validation.
        try {
          await storeConfirmToken(confirmToken, lookupHash);
        } catch (storeErr: any) {
          if (storeErr.message === 'REDIS_NOT_CONFIGURED') {
            return res.status(503).json({
              error: 'SERVICE_UNAVAILABLE',
              message: 'Retrieval is temporarily unavailable: server is missing secure token storage configuration. Contact the administrator.',
            });
          }
          throw storeErr;
        }

        return res.status(200).json({
          phase: 'verify',
          confirmToken,
          wrappedKey: secret.wrappedKey ?? undefined,
          wrappedKeyIv: secret.wrappedKeyIv ?? undefined,
          pbkdf2Salt: secret.pbkdf2Salt ?? undefined,
          hasPassword: secret.hasPassword,
          contentType: secret.contentType,
          burnAfterRead: secret.burnAfterRead,
          maxViewCount: secret.maxViewCount,
          viewCount: secret.viewCount,
        });
      }

      // ─── PHASE 2: RETRIEVE ─────────────────────────────────────────────
      const confirmTokenHeader = req.headers['x-confirm-token'];
      const tokenStr = Array.isArray(confirmTokenHeader) ? confirmTokenHeader[0] : confirmTokenHeader;

      if (!tokenStr || !(await consumeConfirmToken(tokenStr, lookupHash))) {
        return res.status(403).json({
          error: 'CONFIRM_TOKEN_REQUIRED',
          message: 'Must complete phase=verify first and provide x-confirm-token header.',
        });
      }

      // ─── ATOMIC viewCount increment via Firestore transaction ──────────
      let finalSecret: ISecret | null = null;
      let finalViewCount = 0;
      let didBurn = false;

      await db.runTransaction(async (transaction) => {
        const freshDoc = await transaction.get(docRef);
        if (!freshDoc.exists) throw new Error('NOT_FOUND');

        const freshSecret = freshDoc.data() as ISecret;

        if (freshSecret.isDeleted) throw new Error('NOT_FOUND');
        if (freshSecret.expiresAt && freshSecret.expiresAt !== '9999-12-31T23:59:59.999Z' && new Date(freshSecret.expiresAt).getTime() < Date.now()) {
          transaction.update(docRef, { isDeleted: true, deletedAt: new Date().toISOString(), deletedBy: 'expired' });
          throw new Error('NOT_FOUND');
        }

        const newViewCount = freshSecret.viewCount + 1;
        const hitViewLimit = freshSecret.maxViewCount !== null &&
          freshSecret.maxViewCount !== undefined &&
          newViewCount >= freshSecret.maxViewCount;
        const shouldBurn = freshSecret.burnAfterRead || hitViewLimit;

        if (shouldBurn) {
          transaction.update(docRef, {
            isDeleted: true,
            deletedAt: new Date().toISOString(),
            deletedBy: 'burn',
            viewCount: FieldValue.increment(1),
          });
          didBurn = true;
        } else {
          transaction.update(docRef, { viewCount: FieldValue.increment(1) });
        }

        finalSecret = freshSecret;
        finalViewCount = newViewCount;
      });

      if (!finalSecret) return res.status(404).json({ error: 'NOT_FOUND' });

      const s = finalSecret as ISecret;

      const responseObj: Record<string, any> = {
        phase: 'retrieve',
        iv: s.iv,
        wrappedKey: s.wrappedKey ?? undefined,
        wrappedKeyIv: s.wrappedKeyIv ?? undefined,
        pbkdf2Salt: s.pbkdf2Salt ?? undefined,
        hasPassword: s.hasPassword,
        contentType: s.contentType,
        expiresAt: s.expiresAt,
        burnAfterRead: didBurn,
        maxViewCount: s.maxViewCount,
        viewCount: finalViewCount,
      };

      if (!s.isChunked) {
        return res.status(200).json({ ...responseObj, encryptedBlob: s.encryptedBlob });
      }

      // ─── Fix #1: Safe JSON streaming for chunked responses ──────────────
      // Instead of fragile substring manipulation, we build the JSON properly:
      // 1. Serialize responseObj with a placeholder for encryptedBlob
      // 2. Write the JSON up to the placeholder value position
      // 3. Stream chunk data directly into the string value
      // 4. Close the JSON properly
      res.setHeader('Content-Type', 'application/json');
      res.status(200);

      try {
        // Build JSON with all fields except encryptedBlob
        const prefix = JSON.stringify(responseObj);
        // Write: {"phase":"retrieve",...
        // Then append ,"encryptedBlob":" before the chunk data
        res.write(prefix.slice(0, -1)); // Remove trailing '}'
        res.write(',"encryptedBlob":"');

        // Fetch and stream chunks directly to response
        const chunksSnap = await docRef.collection('chunks').orderBy('index').get();
        for (const doc of chunksSnap.docs) {
          const chunkData = doc.data().data as string;
          // Escape any characters that would break JSON string value
          // Base64 strings only contain [A-Za-z0-9+/=] so no escaping needed,
          // but we sanitize defensively for safety
          const safe = chunkData.replace(/[\\"]/g, (c) => '\\' + c);
          res.write(safe);
        }

        // Close the JSON string value and object
        res.write('"}');
        res.end();
      } catch {
        // Streaming error — no logging for zero forensic trail
        // If headers already sent, we can only abort the response
        if (!res.headersSent) {
          res.status(500).json({ error: 'Streaming failed' });
        } else {
          res.end();
        }
      }
      return;

    } catch (error: any) {
      console.error('SECRET_GET_ERROR:', error);
      if (error.message === 'NOT_FOUND') return res.status(404).json({ error: 'NOT_FOUND' });
      return res.status(500).json({ error: 'Internal server error', detail: error.message });
    }

  // ─── DELETE: User self-delete with token ─────────────────────────────────
  } else if (req.method === 'DELETE') {
    const allowed = await rateLimit(req, res, 'delete');
    if (!allowed) return;

    try {
      const authHeader = req.headers['authorization'];
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Delete token required' });
      }
      const deleteToken = authHeader.slice(7).trim();
      if (!deleteToken || deleteToken.length < 32) {
        return res.status(400).json({ error: 'Invalid delete token' });
      }

      const deleteTokenHash = cryptoNode.createHash('sha256').update(deleteToken).digest('hex');

      const snap = await db.collection(SECRETS_COLLECTION)
        .where('shortCode', '==', normalizedCode)
        .where('deleteTokenHash', '==', deleteTokenHash)
        .where('isDeleted', '==', false)
        .get();

      if (snap.empty) return res.status(404).json({ error: 'NOT_FOUND' });

      if (req.query.hard === 'true') {
        // Completely destroy the incomplete vault (used for cancelled uploads)
        await db.recursiveDelete(snap.docs[0].ref);
      } else {
        // Soft delete (used for manual "Self Delete")
        await snap.docs[0].ref.update({
          isDeleted: true,
          deletedAt: new Date().toISOString(),
          deletedBy: 'user',
        });
      }

      return res.status(200).json({ success: true });
    } catch (error: any) {
      return res.status(500).json({ error: 'Internal server error' });
    }

  } else {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
}
