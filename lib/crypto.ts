// FIX 4: deriveKeyFromCode removed — NEXT_PUBLIC_FRIENDS_SHARED_SECRET is no longer used.
// Encryption now uses a fully random actualKey, wrapped with the user's PBKDF2-derived key.

import { SHORT_CODE_CHARSET } from './charset';

export async function encryptData(
  plaintext: ArrayBuffer,
  key: Uint8Array
): Promise<{ ciphertext: ArrayBuffer; iv: Uint8Array }> {
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      key.buffer as ArrayBuffer,
      { name: 'AES-GCM' },
      false,
      ['encrypt']
    );

    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      cryptoKey,
      plaintext
    );

    return { ciphertext, iv };
  } catch (error) {
    throw error;
  }
}

export async function decryptData(
  ciphertext: ArrayBuffer | Uint8Array,
  key: Uint8Array,
  iv: Uint8Array
): Promise<ArrayBuffer> {
  try {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      key.buffer as ArrayBuffer,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );

    return await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      cryptoKey,
      ciphertext instanceof Uint8Array ? ciphertext.buffer as ArrayBuffer : ciphertext
    );
  } catch (error) {
    throw error;
  }
}

export async function deriveKey(
  password: string,
  salt: Uint8Array
): Promise<Uint8Array> {
  try {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password).buffer as ArrayBuffer,
      { name: 'PBKDF2' },
      false,
      ['deriveBits', 'deriveKey']
    );

    const keyBuffer = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt.buffer as ArrayBuffer,
        iterations: 600000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256 // 32 bytes
    );

    return new Uint8Array(keyBuffer);
  } catch (error) {
    throw error;
  }
}

export async function hashForLookup(
  data: Uint8Array | string
): Promise<string> {
  try {
    const enc = new TextEncoder();
    const dataBuffer = typeof data === 'string' ? enc.encode(data) : data;
    const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer.buffer as ArrayBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch (error) {
    throw error;
  }
}

export function generateShortCode(): string {
  try {
    const chars = SHORT_CODE_CHARSET;
    let part1 = '';
    let part2 = '';
    const randomArray = crypto.getRandomValues(new Uint8Array(8));
    for (let i = 0; i < 4; i++) {
      part1 += chars[randomArray[i] % chars.length];
    }
    for (let i = 4; i < 8; i++) {
      part2 += chars[randomArray[i] % chars.length];
    }
    return `${part1}-${part2}`;
  } catch (error) {
    throw error;
  }
}

export function generateDeleteToken(): string {
  try {
    const randomArray = crypto.getRandomValues(new Uint8Array(32));
    return Array.from(randomArray)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch (error) {
    throw error;
  }
}

export async function toBase64Async(buf: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);

  // Fix #11: Use fast sync conversion for small buffers (< 1MB)
  if (bytes.length < 1024 * 1024) {
    // Process in 8KB chunks to avoid call stack overflow with String.fromCharCode
    const STACK_CHUNK = 8192;
    let binary = '';
    for (let i = 0; i < bytes.length; i += STACK_CHUNK) {
      const slice = bytes.subarray(i, Math.min(i + STACK_CHUNK, bytes.length));
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }

  // For large buffers, use FileReader to avoid blocking the main thread
  return new Promise((resolve, reject) => {
    try {
      const blob = new Blob([bytes as BlobPart]);
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        resolve(dataUrl.substring(dataUrl.indexOf(',') + 1));
      };
      reader.onerror = () => reject(new Error('Failed to convert to base64'));
      reader.readAsDataURL(blob);
    } catch (error) {
      reject(error);
    }
  });
}

export async function fromBase64Async(str: string): Promise<Uint8Array> {
  try {
    // CRITICAL: Base64 encodes 3 bytes as 4 chars.
    // Replace URL-safe chars and strip EVERYTHING that is not a valid Base64 character.
    // This prevents atob() from throwing "not correctly encoded" errors on edge-case files like PDFs.
    let cleanStr = str.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/=]/g, '');
    
    // Ensure properly padded
    while (cleanStr.length % 4 !== 0) {
      cleanStr += '=';
    }

    // For small strings, use the simple path
    if (cleanStr.length < 4 * 1024 * 1024) {
      const binaryStr = atob(cleanStr);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      return bytes;
    }

    // For large strings, decode in chunks.
    // Chunks MUST be sliced on a 4-char boundary.

    const CHUNK_CHARS = 4 * 1024 * 256; // 1MB of base64 chars (multiple of 4)
    const parts: Uint8Array[] = [];

    for (let i = 0; i < cleanStr.length; i += CHUNK_CHARS) {
      const chunk = cleanStr.slice(i, i + CHUNK_CHARS);
      const binaryStr = atob(chunk);
      const bytes = new Uint8Array(binaryStr.length);
      for (let j = 0; j < binaryStr.length; j++) {
        bytes[j] = binaryStr.charCodeAt(j);
      }
      parts.push(bytes);
      // Yield to main thread every chunk to prevent UI freeze
      await new Promise(r => setTimeout(r, 0));
    }

    // Concatenate all parts
    const totalLength = parts.reduce((acc, p) => acc + p.length, 0);
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const part of parts) {
      result.set(part, offset);
      offset += part.length;
    }
    return result;
  } catch (error) {
    throw error;
  }
}
