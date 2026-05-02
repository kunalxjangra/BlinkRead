import { NextApiRequest, NextApiResponse } from 'next';
import { SECRETS_COLLECTION } from '../../../../models/Secret';
import { rateLimit } from '../../../../middleware/rateLimit';
import { applySecureHeaders } from '../../../../middleware/secureHeaders';
import { connectDB } from '../../../../lib/db';
import { SHORT_CODE_REGEX } from '../../../../lib/charset';
import cryptoNode from 'crypto';

// Fix #3: Chunk upload endpoint for large files.
// Each chunk request is ≤ 4MB, staying within Vercel's body limit.
// The client splits the encrypted blob into chunks and uploads them sequentially.
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '4mb',
    },
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  applySecureHeaders(res);

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // Removed rateLimit('create') here because each chunk was consuming the 50/hour quota.
  // The upload endpoint is already protected by the cryptographic x-upload-token.

  const { shortCode } = req.query;
  if (typeof shortCode !== 'string') return res.status(400).json({ error: 'Invalid request' });

  const normalizedCode = shortCode.toUpperCase().trim();
  if (!SHORT_CODE_REGEX.test(normalizedCode)) {
    return res.status(400).json({ error: 'Invalid shortCode format' });
  }

  // Validate upload token
  const uploadTokenRaw = req.headers['x-upload-token'];
  const uploadToken = Array.isArray(uploadTokenRaw) ? uploadTokenRaw[0] : uploadTokenRaw;
  if (!uploadToken || uploadToken.length < 32) {
    return res.status(401).json({ error: 'Upload token required' });
  }

  const { chunkIndex, data: chunkData, done } = req.body as {
    chunkIndex: number;
    data: string;
    done?: boolean;
  };

  if (typeof chunkIndex !== 'number' || (chunkIndex < 0 && !done)) {
    return res.status(400).json({ error: 'Invalid chunkIndex' });
  }
  if (!done && (typeof chunkData !== 'string' || chunkData.length === 0)) {
    return res.status(400).json({ error: 'Chunk data required' });
  }

  let db;
  try {
    db = await connectDB();
  } catch {
    return res.status(500).json({ error: 'Database connection failed' });
  }

  try {
    // Find the vault document
    const snap = await db.collection(SECRETS_COLLECTION)
      .where('shortCode', '==', normalizedCode)
      .where('isDeleted', '==', false)
      .get();

    if (snap.empty) {
      return res.status(404).json({ error: 'Vault not found' });
    }

    const docRef = snap.docs[0].ref;
    const vaultData = snap.docs[0].data();

    // Verify upload token
    if (!vaultData.uploadTokenHash) {
      return res.status(403).json({ error: 'This vault does not accept chunk uploads' });
    }

    const tokenHash = cryptoNode.createHash('sha256').update(uploadToken).digest('hex');
    try {
      if (!cryptoNode.timingSafeEqual(Buffer.from(tokenHash), Buffer.from(vaultData.uploadTokenHash))) {
        return res.status(403).json({ error: 'Invalid upload token' });
      }
    } catch {
      return res.status(403).json({ error: 'Invalid upload token' });
    }

    // If this is the "done" signal, clear the upload token to prevent further uploads
    if (done) {
      await docRef.update({ uploadTokenHash: null });
      return res.status(200).json({ success: true, message: 'Upload complete' });
    }

    // Store the chunk data, splitting into 800KB Firestore sub-documents
    const FIRESTORE_CHUNK_SIZE = 800 * 1024;
    const chunksRef = docRef.collection('chunks');

    // Calculate the starting Firestore chunk index based on the API chunk index
    // Each API chunk (up to ~3MB) maps to multiple Firestore docs (800KB each)
    const firestoreStartIndex = chunkIndex;

    if (chunkData.length <= FIRESTORE_CHUNK_SIZE) {
      // Small chunk: store directly as a single Firestore doc
      await chunksRef.doc(`chunk_${firestoreStartIndex}`).set({
        index: firestoreStartIndex,
        data: chunkData,
      });
    } else {
      // Large chunk: split into 800KB Firestore docs
      const batch = db.batch();
      let subIdx = 0;
      for (let i = 0; i < chunkData.length; i += FIRESTORE_CHUNK_SIZE) {
        const slice = chunkData.slice(i, i + FIRESTORE_CHUNK_SIZE);
        const docId = `chunk_${firestoreStartIndex}_${subIdx}`;
        batch.set(chunksRef.doc(docId), {
          index: firestoreStartIndex * 1000 + subIdx, // Ensure ordering
          data: slice,
        });
        subIdx++;
      }
      await batch.commit();
    }

    return res.status(200).json({ success: true, chunkIndex });
  } catch (error: any) {
    return res.status(500).json({ error: 'Internal server error' });
  }
}
