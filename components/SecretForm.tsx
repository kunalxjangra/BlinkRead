'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import ConfirmationCard from './ConfirmationCard';
import { encryptData, deriveKey, hashForLookup, generateDeleteToken, toBase64Async, generateShortCode } from '../lib/crypto';
import { useMouseGlow } from '../hooks/useMouseGlow';
import styles from './SecretForm.module.css';

// ─── Password Strength ────────────────────────────────────────────────────────
function calcPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: '' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Za-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  if (score <= 1) return { score: 1, label: 'Weak', color: '#ef4444' };
  if (score === 2) return { score: 2, label: 'Fair', color: '#f97316' };
  if (score === 3) return { score: 3, label: 'Good', color: '#eab308' };
  if (score === 4) return { score: 4, label: 'Strong', color: '#22c55e' };
  return { score: 5, label: 'Excellent', color: '#10b981' };
}

export default function SecretForm() {
  const [contentString, setContentString] = useState('');
  const [contentFiles, setContentFiles] = useState<{ file: File; preview: string | null }[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);

  // Expiry: date-based
  const [expiryDay, setExpiryDay] = useState('');
  const [expiryMonth, setExpiryMonth] = useState('');
  const [expiryYear, setExpiryYear] = useState('');
  const [expiryHour, setExpiryHour] = useState('');
  const [expiryMinute, setExpiryMinute] = useState('');
  const [burnAfterRead, setBurnAfterRead] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [hasExpiration, setHasExpiration] = useState(false);

  // View count limit
  const [hasViewLimit, setHasViewLimit] = useState(false);
  const [maxViews, setMaxViews] = useState('');

  // Scheduled unlock (24h format)
  const [hasSchedule, setHasSchedule] = useState(false);
  const [unlockDay, setUnlockDay] = useState('');
  const [unlockMonth, setUnlockMonth] = useState('');
  const [unlockYear, setUnlockYear] = useState('');
  const [unlockHour, setUnlockHour] = useState('');
  const [unlockMinute, setUnlockMinute] = useState('');

  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadDetail, setUploadDetail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ shortCode: string; deleteToken: string } | null>(null);

  // Abort controller for cancelling uploads
  const abortRef = useRef<{ xhr?: XMLHttpRequest; controller?: AbortController; cancelled: boolean; shortCode?: string; deleteToken?: string }>({ cancelled: false });

  const cancelUpload = () => {
    abortRef.current.cancelled = true;
    if (abortRef.current.xhr) {
      abortRef.current.xhr.abort();
    }
    if (abortRef.current.controller) {
      abortRef.current.controller.abort();
    }
    
    // Wipe the incomplete vault from the server if it was partially created
    if (abortRef.current.shortCode && abortRef.current.deleteToken) {
      fetch(`/api/secret/${abortRef.current.shortCode}?hard=true`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${abortRef.current.deleteToken}`
        }
      }).catch(() => {}); // Fire and forget
    }

    setLoading(false);
    setUploadProgress(0);
    setUploadStage('');
    setUploadDetail('');
    setError('Upload cancelled.');
  };

  const cardRef = useMouseGlow();

  // ─── Date clamping helpers ──────────────────────────────────────
  const currentYear = new Date().getFullYear();
  const clampDay = (v: string) => { const n = parseInt(v); if (isNaN(n) || v === '') return ''; return String(Math.max(1, Math.min(31, n))); };
  const clampMonth = (v: string) => { const n = parseInt(v); if (isNaN(n) || v === '') return ''; return String(Math.max(1, Math.min(12, n))); };
  const clampYear = (v: string) => { if (v === '' || v.length < 4) return v.slice(0, 4); const n = parseInt(v); if (isNaN(n)) return ''; return String(Math.max(currentYear, Math.min(2099, n))); };
  const clampHour = (v: string) => { const n = parseInt(v); if (isNaN(n) || v === '') return ''; return String(Math.max(0, Math.min(23, n))); };
  const clampMinute = (v: string) => { const n = parseInt(v); if (isNaN(n) || v === '') return ''; return String(Math.max(0, Math.min(59, n))); };

  // Scroll on input → change value, prevent page scroll
  const scrollNum = (e: React.WheelEvent<HTMLInputElement>, setter: (v: string) => void, min: number, max: number) => {
    // React synthetic event preventDefault doesn't work for passive wheel events, so we rely on the native listener below to stop scroll.
    const cur = parseInt(e.currentTarget.value) || min;
    const next = e.deltaY < 0 ? Math.min(max, cur + 1) : Math.max(min, cur - 1);
    setter(String(next));
  };

  // Cleanup object URLs on unmount to prevent memory leaks
  // And prevent native wheel scroll on number inputs globally
  useEffect(() => {
    const preventScrollOnNumbers = (e: WheelEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'number') {
        e.preventDefault();
      }
    };
    document.addEventListener('wheel', preventScrollOnNumbers, { passive: false });

    return () => {
      document.removeEventListener('wheel', preventScrollOnNumbers);
      contentFiles.forEach(({ preview }) => {
        if (preview) URL.revokeObjectURL(preview);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pwStrength = useMemo(() => calcPasswordStrength(password), [password]);

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        const base64 = result.substring(result.indexOf(',') + 1);
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const handleFilesSelection = (files: FileList | File[]) => {
    const newFiles = Array.from(files);
    
    // Check total size
    const currentSize = contentFiles.reduce((acc, f) => acc + f.file.size, 0);
    const newSize = newFiles.reduce((acc, f) => acc + f.size, 0);
    // Keep generous limit — large files are uploaded via chunked flow
    if (currentSize + newSize > 500 * 1024 * 1024) {
      setError('Total file size must be less than 500MB');
      return;
    }
    setError('');

    const filesWithPreviews = newFiles.map(file => {
      let preview = null;
      if (file.type.startsWith('image/')) {
        preview = URL.createObjectURL(file);
      }
      return { file, preview };
    });

    setContentFiles(prev => [...prev, ...filesWithPreviews]);
  };

  const removeFile = (index: number) => {
    setContentFiles(prev => {
      const newFiles = [...prev];
      const removed = newFiles.splice(index, 1)[0];
      if (removed.preview) URL.revokeObjectURL(removed.preview);
      return newFiles;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setUploadProgress(0);
    setUploadStage('');
    setUploadDetail('');
    abortRef.current = { cancelled: false };

    try {
      let contentBuffer: ArrayBuffer;
      const enc = new TextEncoder();

      // Expiry: date-based
      let expiresAtISO: string | undefined | null = undefined;
      let expiryMinutesVal: number | undefined = undefined;
      if (hasExpiration) {
        if (!expiryDay || !expiryMonth || !expiryYear) throw new Error('Please fill in the expiry date');
        const expDt = new Date(parseInt(expiryYear), parseInt(expiryMonth) - 1, parseInt(expiryDay), parseInt(expiryHour || '0'), parseInt(expiryMinute || '0'));
        if (isNaN(expDt.getTime())) throw new Error('Invalid expiry date/time');
        if (expDt.getTime() <= Date.now()) throw new Error('Expiry must be in the future');
        expiresAtISO = expDt.toISOString();
      }
      // Fix #6: No fake 100-year expiry. When no expiration is set,
      // both expiryMinutes and expiresAt stay undefined — server uses sentinel "9999-12-31".
      if (hasViewLimit && (!maxViews || parseInt(maxViews) < 1)) throw new Error('View limit must be at least 1');
      if (!password || password.length < 6) throw new Error('Password must be at least 6 characters');

      // Validate scheduled unlock (24h format)
      let unlockAfterISO: string | null = null;
      if (hasSchedule) {
        if (!unlockDay || !unlockMonth || !unlockYear) throw new Error('Please fill in the unlock date');
        const unlockDateTime = new Date(parseInt(unlockYear), parseInt(unlockMonth) - 1, parseInt(unlockDay), parseInt(unlockHour || '0'), parseInt(unlockMinute || '0'));
        if (isNaN(unlockDateTime.getTime())) throw new Error('Invalid unlock date/time');
        if (unlockDateTime.getTime() <= Date.now()) throw new Error('Unlock time must be in the future');
        unlockAfterISO = unlockDateTime.toISOString();
      }

      // Determine content type and buffer
      const isBundle = contentFiles.length > 0 && contentString.trim();
      let contentType: string;

      if (isBundle || contentFiles.length > 1) {
        // Bundle: text + multiple files OR just multiple files
        const serializedFiles = await Promise.all(contentFiles.map(async ({ file }) => {
          const base64 = await fileToBase64(file);
          return {
            fileName: file.name,
            fileType: file.type,
            fileData: base64,
          };
        }));
        
        const bundle = JSON.stringify({
          text: contentString.trim(),
          files: serializedFiles,
        });
        contentBuffer = enc.encode(bundle).buffer as ArrayBuffer;
        contentType = 'bundle';
      } else if (contentFiles.length === 1) {
        // Fix #7: Embed original filename in encrypted payload using BF1 magic prefix.
        // Format: [0x42 0x46 0x31][2-byte name length][filename bytes][file bytes]
        // This preserves the original filename securely inside the encrypted blob.
        const origName = contentFiles[0].file.name;
        const nameBytes = enc.encode(origName);
        const fileBytes = new Uint8Array(await contentFiles[0].file.arrayBuffer());
        const combined = new Uint8Array(3 + 2 + nameBytes.length + fileBytes.length);
        combined[0] = 0x42; combined[1] = 0x46; combined[2] = 0x31; // "BF1" magic
        combined[3] = (nameBytes.length >> 8) & 0xff;
        combined[4] = nameBytes.length & 0xff;
        combined.set(nameBytes, 5);
        combined.set(fileBytes, 5 + nameBytes.length);
        contentBuffer = combined.buffer as ArrayBuffer;
        contentType = contentFiles[0].file.type.startsWith('image/') ? 'image' : 'file';
      } else if (contentString.trim()) {
        const trimmedContent = contentString.trim();
        contentBuffer = enc.encode(trimmedContent).buffer as ArrayBuffer;
        const looksLikeUrl = /^https?:\/\//.test(trimmedContent);

        if (looksLikeUrl) {
          // Fix [MEDIUM]: Validate URL format before encrypting to prevent encrypting
          // malformed links that would be useless on retrieval.
          try {
            const parsed = new URL(trimmedContent);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
              throw new Error('Only http:// and https:// links are supported.');
            }
            contentType = 'link';
          } catch {
            throw new Error('The link you entered is not a valid URL. Please include https:// at the start.');
          }
        } else {
          contentType = 'text';
        }
      } else {
        throw new Error('Please enter a secret or attach a file.');
      }

      // Fix [HIGH]: Retry up to 5 times on shortCode collision (HTTP 409)
      const MAX_COLLISION_RETRIES = 5;
      let shortCode = generateShortCode();
      const rawDeleteToken = generateDeleteToken();
      
      abortRef.current.shortCode = shortCode;
      abortRef.current.deleteToken = rawDeleteToken;

      const actualKey = crypto.getRandomValues(new Uint8Array(32));

      const salt = crypto.getRandomValues(new Uint8Array(16));
      const wrappingKey = await deriveKey(password, salt);
      const { ciphertext: wrappedKey, iv: wrappedKeyIv } = await encryptData(actualKey.buffer as ArrayBuffer, wrappingKey);
      const { ciphertext, iv } = await encryptData(contentBuffer, actualKey);

      setUploadStage('Encrypting...');
      setUploadProgress(0);
      setUploadDetail('Encoding encrypted data...');
      const encryptedBlobBase64 = await toBase64Async(ciphertext);
      setUploadProgress(100);

      // Fix #3: Determine if we need chunked upload.
      // Vercel limits request body to 4.5MB. With JSON overhead, we use 3MB as the
      // threshold for the encrypted blob. Larger payloads use the chunked upload flow.
      const CHUNK_THRESHOLD = 3 * 1024 * 1024; // 3MB
      const isChunkedUpload = encryptedBlobBase64.length > CHUNK_THRESHOLD;

      const basePayload = {
        contentType,
        sizeBytes: contentBuffer.byteLength,
        burnAfterRead: hasViewLimit ? false : burnAfterRead,
        maxViewCount: hasViewLimit ? parseInt(maxViews || '1') : null,
        hasPassword: !!password,
        expiryMinutes: expiryMinutesVal,
        expiresAt: expiresAtISO,
        unlockAfter: unlockAfterISO,
        deleteTokenHash: await hashForLookup(rawDeleteToken),
        lookupHash: await hashForLookup(shortCode),
        shortCode,
        wrappedKey: await toBase64Async(wrappedKey),
        wrappedKeyIv: await toBase64Async(wrappedKeyIv),
        pbkdf2Salt: await toBase64Async(salt),
        iv: await toBase64Async(iv),
      };

      setUploadProgress(0);
      setUploadDetail('');

      if (!isChunkedUpload) {
        // Small file: single POST with everything (same as before)
        setUploadStage('Uploading...');
        setUploadDetail('Sending encrypted payload...');

        // Fix [HIGH]: Retry loop for shortCode collision (HTTP 409)
        let collisionRetries = 0;
        let uploadDone = false;
        while (!uploadDone) {
        const payload = { ...basePayload, encryptedBlob: encryptedBlobBase64, shortCode, lookupHash: await hashForLookup(shortCode) };

        await new Promise<void>((resolve, reject) => {
          if (abortRef.current.cancelled) { reject(new Error('Upload cancelled.')); return; }
          const xhr = new XMLHttpRequest();
          abortRef.current.xhr = xhr;
          xhr.open('POST', '/api/secret', true);
          xhr.setRequestHeader('Content-Type', 'application/json');
          xhr.timeout = 0;

          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) {
              setUploadProgress(Math.round((e.loaded / e.total) * 100));
            }
          };

          xhr.onload = () => {
            if (xhr.status === 201) {
              resolve();
            } else if (xhr.status === 409) {
              reject(new Error('SHORTCODE_COLLISION'));
            } else if (xhr.status === 413) {
              reject(new Error('Payload too large. Please reduce the total file size.'));
            } else {
              let msg = 'Failed to create secret.';
              try { msg = JSON.parse(xhr.responseText).error || msg; } catch { /* ignore */ }
              reject(new Error(msg));
            }
          };

          xhr.onabort = () => reject(new Error('Upload cancelled.'));
          xhr.onerror = () => reject(new Error('Network error during upload. Please check your connection.'));
          xhr.ontimeout = () => reject(new Error('Upload timed out. Try again on a faster connection.'));

          xhr.send(JSON.stringify(payload));
        }).catch((err: Error) => {
          if (err.message === 'SHORTCODE_COLLISION') {
            collisionRetries++;
            if (collisionRetries >= MAX_COLLISION_RETRIES) {
              throw new Error('Failed to generate a unique vault code after several attempts. Please try again.');
            }
            // Generate a fresh shortCode and retry
            shortCode = generateShortCode();
            abortRef.current.shortCode = shortCode;
            return; // continue while loop
          }
          throw err; // re-throw non-collision errors
        });
        // If we reach here without throwing, upload succeeded
        uploadDone = true;
        } // end while (!uploadDone)
      } else {
        // Fix #3: Large file — chunked upload flow.
        const totalSizeMB = (encryptedBlobBase64.length / (1024 * 1024)).toFixed(1);

        // Step 1: Create vault with metadata only (no blob)
        setUploadStage('Creating vault...');
        setUploadProgress(0);
        setUploadDetail('Preparing secure upload...');
        const controller = new AbortController();
        abortRef.current.controller = controller;
        const createPayload = { ...basePayload, encryptedBlob: '', isChunkedUpload: true };
        const createRes = await fetch('/api/secret', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(createPayload),
          signal: controller.signal,
        });

        if (!createRes.ok) {
          const err = await createRes.json().catch(() => ({ error: 'Failed to create vault' }));
          throw new Error(err.error || 'Failed to create vault');
        }

        const { uploadToken } = await createRes.json();
        if (!uploadToken) throw new Error('Server did not return upload token');

        // Step 2: Upload encrypted blob in chunks
        setUploadStage('Uploading...');
        const CHUNK_SIZE = 3 * 1024 * 1024; // 3MB per API call
        const totalChunks = Math.ceil(encryptedBlobBase64.length / CHUNK_SIZE);
        let uploadedBytes = 0;

        for (let i = 0; i < totalChunks; i++) {
          if (abortRef.current.cancelled) throw new Error('Upload cancelled.');

          const chunkData = encryptedBlobBase64.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
          const chunkSizeMB = (chunkData.length / (1024 * 1024)).toFixed(1);
          uploadedBytes += chunkData.length;
          const uploadedMB = (uploadedBytes / (1024 * 1024)).toFixed(1);

          setUploadDetail(`Chunk ${i + 1} of ${totalChunks} · ${uploadedMB} / ${totalSizeMB} MB`);
          setUploadProgress(Math.round((uploadedBytes / encryptedBlobBase64.length) * 100));

          const chunkRes = await fetch(`/api/secret/${shortCode}/upload`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-upload-token': uploadToken,
            },
            body: JSON.stringify({ chunkIndex: i, data: chunkData }),
            signal: controller.signal,
          });

          if (!chunkRes.ok) {
            const err = await chunkRes.json().catch(() => ({ error: 'Chunk upload failed' }));
            throw new Error(err.error || `Chunk ${i + 1}/${totalChunks} upload failed`);
          }
        }

        // Step 3: Signal upload complete
        setUploadStage('Finalizing...');
        setUploadProgress(100);
        setUploadDetail('Sealing vault...');
        const finalRes = await fetch(`/api/secret/${shortCode}/upload`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-upload-token': uploadToken,
          },
          body: JSON.stringify({ chunkIndex: -1, done: true }),
          signal: controller.signal,
        });
        
        if (!finalRes.ok) {
          const err = await finalRes.json().catch(() => ({ error: 'Finalization failed' }));
          throw new Error(err.error || 'Failed to finalize vault upload');
        }
      }
      setResult({ shortCode, deleteToken: rawDeleteToken });
    } catch (err: any) {
      if (err.name === 'AbortError' || abortRef.current.cancelled) {
        setError('Upload cancelled.');
      } else {
        setError(err.message || 'An error occurred during upload.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (result) return <ConfirmationCard shortCode={result.shortCode} deleteToken={result.deleteToken} />;

  // Build schedule preview string (24h IST)
  const schedulePreview = (unlockDay && unlockMonth && unlockYear)
    ? (() => {
        const dt = new Date(parseInt(unlockYear), parseInt(unlockMonth) - 1, parseInt(unlockDay), parseInt(unlockHour || '0'), parseInt(unlockMinute || '0'));
        return isNaN(dt.getTime()) ? null : dt;
      })()
    : null;
  const scheduleInPast = schedulePreview ? schedulePreview.getTime() <= Date.now() : false;

  return (
    <div ref={cardRef} className="main-card animate-fadeInUp">
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {/* Secure Payload */}
        <div className="flex flex-col gap-4">
          <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest ml-1">Secure Payload</label>
          <div className={`${styles.omniInputWrapper} ${isDragOver ? styles.dragOver : ''}`}>
            <textarea
              value={contentString}
              onChange={(e) => setContentString(e.target.value)}
              className={styles.omniTextarea}
              placeholder="Type text, paste links, or drag files here..."
              onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setIsDragOver(false); if (e.dataTransfer.files?.length) handleFilesSelection(e.dataTransfer.files); }}
              onPaste={(e) => {
                const items = e.clipboardData?.items;
                if (!items) return;
                const pastedFiles: File[] = [];
                for (let i = 0; i < items.length; i++) {
                  const item = items[i];
                  if (item.kind === 'file') {
                    const file = item.getAsFile();
                    if (file) pastedFiles.push(file);
                  }
                }
                if (pastedFiles.length > 0) {
                  e.preventDefault();
                  handleFilesSelection(pastedFiles);
                }
              }}
            />
          </div>
          {contentString.length > 1_000_000 && (
            <p className="text-[11px] text-amber-400 font-mono ml-1 mt-1">
              ⚠ Large text ({(contentString.length / 1_000_000).toFixed(1)}MB) — encryption may take a moment.
            </p>
          )}

          {/* Attached files preview list */}
          {contentFiles.length > 0 && (
            <div className="flex flex-col gap-2 mt-2">
              {contentFiles.map((item, index) => (
                <div key={index} className="rounded-2xl p-4 flex items-center gap-4 animate-fadeInUp"
                  style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  {item.preview ? (
                    <img src={item.preview} alt="Preview" className="w-16 h-16 rounded-lg object-cover shadow-xl flex-shrink-0" />
                  ) : (
                    <div className="w-12 h-12 bg-zinc-800 rounded-lg flex items-center justify-center text-xl flex-shrink-0">📄</div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-white font-medium text-sm truncate">{item.file.name}</p>
                    <p className="text-zinc-500 text-[10px] mt-0.5">{(item.file.size / 1024).toFixed(1)} KB • Ready to Seal</p>
                  </div>
                  <button type="button" onClick={() => removeFile(index)}
                    className="text-rose-500/60 hover:text-rose-400 transition-colors flex-shrink-0 p-1 mr-2 cursor-pointer">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end w-full px-2 mt-6">
            <label className="text-red-500/60 hover:text-red-400 transition-colors cursor-pointer p-2 rounded-full hover:bg-red-500/5 flex items-center justify-center" title="Attach Files">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
              <input type="file" className="hidden" multiple onChange={(e) => e.target.files?.length && handleFilesSelection(e.target.files)} />
            </label>
          </div>
        </div>

        {/* Access Key + Strength Meter */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-4">
            <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest ml-1">Access Key</label>
            <div className="relative w-full">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="card-input input-with-icon"
                placeholder="Master Password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white transition-colors"
              >
                {showPassword ? (
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                )}
              </button>
            </div>

            {/* Password Strength Meter */}
            {password.length > 0 && (
              <div className="flex flex-col gap-1.5 animate-fadeInUp">
                <div className="flex gap-1">
                  {[1,2,3,4,5].map(i => (
                    <div
                      key={i}
                      className="h-1 flex-1 rounded-full transition-all duration-300"
                      style={{
                        background: i <= pwStrength.score ? pwStrength.color : 'rgba(255,255,255,0.07)',
                      }}
                    />
                  ))}
                </div>
                <div className="flex justify-between items-center px-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: pwStrength.color }}>
                    {pwStrength.label}
                  </span>
                  <span className="text-[10px] text-zinc-700">
                    {password.length >= 12 ? '✓ Length' : `${password.length}/12 chars`}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* ── Vault Options (Accordion Cards) ── */}
          <div className={`flex flex-col gap-2 mt-2 ${styles.optionsContainer}`}>

            {/* Burn After Read */}
            <div className={styles.optionCard}>
              <div className={styles.optionHeader}>
                <div className={styles.optionInfo}>
                  <span className={styles.optionIcon}>🔥</span>
                  <span className={styles.optionLabel}>Burn After Read</span>
                </div>
                <label className={styles.toggleSwitch}>
                  <input type="checkbox" checked={burnAfterRead} onChange={(e) => { setBurnAfterRead(e.target.checked); if (e.target.checked) setHasViewLimit(false); }} className="sr-only" />
                  <span className={styles.slider}></span>
                </label>
              </div>
            </div>

            {/* Expiration */}
            <div className={styles.optionCard}>
              <div className={styles.optionHeader}>
                <div className={styles.optionInfo}>
                  <span className={styles.optionIcon}>⏳</span>
                  <span className={styles.optionLabel}>Expiration</span>
                </div>
                <label className={styles.toggleSwitch}>
                  <input type="checkbox" checked={hasExpiration} onChange={(e) => setHasExpiration(e.target.checked)} className="sr-only" />
                  <span className={styles.slider}></span>
                </label>
              </div>
              {hasExpiration && (
                <div className={styles.optionBody}>
                  <div style={{ display: 'flex', gap: 6, width: '100%' }}>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div className="text-[8px] text-zinc-600 font-semibold uppercase text-center tracking-widest" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>Day</div>
                      <input type="number" inputMode="numeric" min="1" max="31" value={expiryDay} onChange={(e) => setExpiryDay(clampDay(e.target.value))} onWheel={(e) => scrollNum(e, setExpiryDay, 1, 31)} className={styles.numberInput} placeholder="DD" />
                    </div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div className="text-[8px] text-zinc-600 font-semibold uppercase text-center tracking-widest" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>Month</div>
                      <input type="number" inputMode="numeric" min="1" max="12" value={expiryMonth} onChange={(e) => setExpiryMonth(clampMonth(e.target.value))} onWheel={(e) => scrollNum(e, setExpiryMonth, 1, 12)} className={styles.numberInput} placeholder="MM" />
                    </div>
                    <div style={{ flex: 1.3, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div className="text-[8px] text-zinc-600 font-semibold uppercase text-center tracking-widest" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>Year</div>
                      <input type="number" inputMode="numeric" min={currentYear} max="2099" value={expiryYear} onChange={(e) => setExpiryYear(clampYear(e.target.value))} onWheel={(e) => scrollNum(e, setExpiryYear, currentYear, 2099)} className={styles.numberInput} placeholder="YYYY" />
                    </div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div className="text-[8px] text-zinc-600 font-semibold uppercase text-center tracking-widest" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>Hour</div>
                      <input type="number" inputMode="numeric" min="0" max="23" value={expiryHour} onChange={(e) => setExpiryHour(clampHour(e.target.value))} onWheel={(e) => scrollNum(e, setExpiryHour, 0, 23)} className={styles.numberInput} placeholder="HH" />
                    </div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div className="text-[8px] text-zinc-600 font-semibold uppercase text-center tracking-widest" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>Min</div>
                      <input type="number" inputMode="numeric" min="0" max="59" value={expiryMinute} onChange={(e) => setExpiryMinute(clampMinute(e.target.value))} onWheel={(e) => scrollNum(e, setExpiryMinute, 0, 59)} className={styles.numberInput} placeholder="MM" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* View Limit */}
            <div className={styles.optionCard}>
              <div className={styles.optionHeader}>
                <div className={styles.optionInfo}>
                  <span className={styles.optionIcon}>👁</span>
                  <span className={styles.optionLabel}>View Limit</span>
                </div>
                <label className={styles.toggleSwitch}>
                  <input type="checkbox" checked={hasViewLimit} onChange={(e) => { setHasViewLimit(e.target.checked); if (e.target.checked) setBurnAfterRead(false); }} className="sr-only" />
                  <span className={styles.slider}></span>
                </label>
              </div>
              {hasViewLimit && (
                <div className={styles.optionBody}>
                  <input
                    type="number"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    min="1"
                    max="500"
                    value={maxViews}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '');
                      if (val === '') { setMaxViews(''); return; }
                      setMaxViews(String(Math.min(500, Math.max(1, parseInt(val) || 1))));
                    }}
                    onWheel={(e) => scrollNum(e, setMaxViews, 1, 500)}
                    className={styles.numberInput}
                    style={{ width: '100%', textAlign: 'left' }}
                    placeholder="Enter view count"
                  />
                </div>
              )}
            </div>

            {/* Schedule Unlock */}
            <div className={styles.optionCard}>
              <div className={styles.optionHeader}>
                <div className={styles.optionInfo}>
                  <span className={styles.optionIcon}>🔒</span>
                  <span className={styles.optionLabel}>Schedule Unlock</span>
                </div>
                <label className={styles.toggleSwitch}>
                  <input type="checkbox" checked={hasSchedule} onChange={(e) => setHasSchedule(e.target.checked)} className="sr-only" />
                  <span className={styles.slider}></span>
                </label>
              </div>
              {hasSchedule && (
                <div className={styles.optionBody}>
                  <div style={{ display: 'flex', gap: 6, width: '100%' }}>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div className="text-[8px] text-zinc-600 font-semibold uppercase text-center tracking-widest" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>Day</div>
                      <input type="number" inputMode="numeric" min="1" max="31" value={unlockDay} onChange={(e) => setUnlockDay(clampDay(e.target.value))} onWheel={(e) => scrollNum(e, setUnlockDay, 1, 31)} className={styles.numberInput} placeholder="DD" />
                    </div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div className="text-[8px] text-zinc-600 font-semibold uppercase text-center tracking-widest" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>Month</div>
                      <input type="number" inputMode="numeric" min="1" max="12" value={unlockMonth} onChange={(e) => setUnlockMonth(clampMonth(e.target.value))} onWheel={(e) => scrollNum(e, setUnlockMonth, 1, 12)} className={styles.numberInput} placeholder="MM" />
                    </div>
                    <div style={{ flex: 1.3, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div className="text-[8px] text-zinc-600 font-semibold uppercase text-center tracking-widest" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>Year</div>
                      <input type="number" inputMode="numeric" min={currentYear} max="2099" value={unlockYear} onChange={(e) => setUnlockYear(clampYear(e.target.value))} onWheel={(e) => scrollNum(e, setUnlockYear, currentYear, 2099)} className={styles.numberInput} placeholder="YYYY" />
                    </div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div className="text-[8px] text-zinc-600 font-semibold uppercase text-center tracking-widest" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>Hour</div>
                      <input type="number" inputMode="numeric" min="0" max="23" value={unlockHour} onChange={(e) => setUnlockHour(clampHour(e.target.value))} onWheel={(e) => scrollNum(e, setUnlockHour, 0, 23)} className={styles.numberInput} placeholder="HH" />
                    </div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div className="text-[8px] text-zinc-600 font-semibold uppercase text-center tracking-widest" style={{ fontFamily: 'var(--font-inter), sans-serif' }}>Min</div>
                      <input type="number" inputMode="numeric" min="0" max="59" value={unlockMinute} onChange={(e) => setUnlockMinute(clampMinute(e.target.value))} onWheel={(e) => scrollNum(e, setUnlockMinute, 0, 59)} className={styles.numberInput} placeholder="MM" />
                    </div>
                  </div>
                  {schedulePreview && (
                    <p className={`text-[10px] font-mono mt-2 ${scheduleInPast ? 'text-red-400' : 'text-zinc-500'}`}>
                      {scheduleInPast ? '⚠ This time is in the past!' : `🔒 Locked until ${schedulePreview.toLocaleString('en-IN', { hour12: false, timeZone: 'Asia/Kolkata' })}`}
                    </p>
                  )}
                </div>
              )}
            </div>

          </div>
        </div>

        <div className="pt-2">
          {error && <div className="error-msg">{error}</div>}
          {loading && uploadStage && (
            <div
              className="animate-fadeInUp"
              style={{
                background: 'rgba(0,0,0,0.35)',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 14,
                padding: '16px 18px',
                marginBottom: 14,
              }}
            >
              {/* Stage label + percentage */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{
                  fontSize: 10,
                  fontFamily: 'var(--font-mono), monospace',
                  fontWeight: 700,
                  color: '#a1a1aa',
                  textTransform: 'uppercase',
                  letterSpacing: '0.15em',
                }}>
                  {uploadStage}
                </span>
                <span style={{
                  fontSize: 12,
                  fontFamily: 'var(--font-mono), monospace',
                  fontWeight: 800,
                  color: uploadProgress >= 100 ? '#34d399' : '#ef4444',
                  letterSpacing: '0.05em',
                }}>
                  {uploadProgress}%
                </span>
              </div>

              {/* Progress bar */}
              <div style={{
                width: '100%',
                height: 6,
                borderRadius: 99,
                background: 'rgba(255,255,255,0.06)',
                overflow: 'hidden',
              }}>
                <div style={{
                  width: `${uploadProgress}%`,
                  height: '100%',
                  borderRadius: 99,
                  background: uploadProgress >= 100
                    ? 'linear-gradient(90deg, #10b981, #34d399)'
                    : 'linear-gradient(90deg, #dc2626, #ef4444, #f97316)',
                  transition: 'width 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                  boxShadow: uploadProgress > 0 && uploadProgress < 100
                    ? '0 0 12px rgba(239, 68, 68, 0.4)'
                    : uploadProgress >= 100
                      ? '0 0 12px rgba(52, 211, 153, 0.4)'
                      : 'none',
                }} />
              </div>

              {/* Detail text (chunk info / size) */}
              {uploadDetail && (
                <p style={{
                  fontSize: 10,
                  fontFamily: 'var(--font-mono), monospace',
                  color: '#52525b',
                  marginTop: 8,
                  letterSpacing: '0.03em',
                  textAlign: 'center',
                }}>
                  {uploadDetail}
                </p>
              )}

              {/* Cancel Button */}
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
                <button
                  type="button"
                  onClick={cancelUpload}
                  style={{
                    fontSize: 10,
                    fontFamily: 'var(--font-mono), monospace',
                    fontWeight: 700,
                    color: '#71717a',
                    textTransform: 'uppercase',
                    letterSpacing: '0.15em',
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 10,
                    padding: '8px 24px',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.borderColor = 'rgba(239,68,68,0.3)'; e.currentTarget.style.background = 'rgba(239,68,68,0.05)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = '#71717a'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)'; e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; }}
                >
                  Cancel Upload
                </button>
              </div>
            </div>
          )}
          <button
            type="submit"
            disabled={loading || (!contentString.trim() && contentFiles.length === 0) || password.length < 6}
            className="card-btn w-full flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed disabled:grayscale"
          >
            <span className="font-[family-name:var(--font-space)] text-sm tracking-[0.25em] uppercase font-black">
              {loading ? (uploadStage || 'Sealing Vault...') : 'Seal Secret Vault'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
