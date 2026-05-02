// lib/db.ts — Firebase Admin SDK (server-side only)
import * as admin from 'firebase-admin';
import { Firestore } from 'firebase-admin/firestore';

function getFirebaseApp(): admin.app.App {
  if (admin.apps.length > 0) {
    return admin.apps[0]!;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKeyRaw) {
    throw new Error(
      'Missing Firebase env vars: FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY must all be set.'
    );
  }

  const privateKey = privateKeyRaw.replace(/\\n/g, '\n');

  return admin.initializeApp({
    credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
  });
}

export function getDB(): Firestore {
  return getFirebaseApp().firestore();
}

export async function connectDB(): Promise<Firestore> {
  return getDB();
}
