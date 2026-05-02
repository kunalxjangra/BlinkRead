'use client';

import { useState, useEffect, useRef } from 'react';
import SecretDisplay from './SecretDisplay';
import TimeLockBanner from './TimeLockBanner';
// FIX 4: deriveKeyFromCode removed. Decryption uses only the PBKDF2-unwrapped key.
import { deriveKey, decryptData, fromBase64Async } from '../lib/crypto';
import { useMouseGlow } from '../hooks/useMouseGlow';

export default function RetrieveForm() {
  const [shortCode, setShortCode] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [timeLock, setTimeLock] = useState('');
  const [decryptedContent, setDecryptedContent] = useState<any>(null);
  const [contentType, setContentType] = useState<any>('text');
  const [burnAfterRead, setBurnAfterRead] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [downloadStage, setDownloadStage] = useState('');
  const [downloadProgress, setDownloadProgress] = useState<{ loaded: number; total?: number } | null>(null);
  const cardRef = useMouseGlow();
  const blobUrlsRef = useRef<string[]>([]);

  // Revoke all created blob URLs on unmount to prevent memory leaks
  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);

  const trackBlobUrl = (url: string) => {
    blobUrlsRef.current.push(url);
    return url;
  };

  const handleRetrieve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shortCode) {
      setError('Please enter a vault key.');
      return;
    }

    setLoading(true);
    setError('');
    setDownloadStage('Verifying Secure Key...');
    setDownloadProgress(null);

    try {
      // FIX 7: Always use local shortCode (normalized), never data.shortCode
      const normalizedCode = shortCode.toUpperCase().trim();

      // ─── PHASE 1: VERIFY PASSWORD ──────────────────────────────────────
      // Get key-unwrap data only — view count is NOT incremented
      const verifyRes = await fetch(`/api/secret/${normalizedCode}?phase=verify`);
      const verifyData = await verifyRes.json();

      if (verifyRes.status === 403 && verifyData.error === 'LOCKED') {
        setTimeLock(verifyData.unlocksAt);
        setLoading(false);
        return;
      }

      if (!verifyRes.ok) {
        throw new Error(verifyData.error === 'NOT_FOUND' ? 'Vault not found or expired.' : verifyData.error);
      }

      // If vault has a password, enforce it. Otherwise use empty string.
      const passwordToUse = verifyData.hasPassword ? password : '';
      if (verifyData.hasPassword && !passwordToUse) {
        throw new Error('This vault is protected by a master password.');
      }

      // FIX 4: Derive wrapping key from password + salt, unwrap the actual key
      const salt = await fromBase64Async(verifyData.pbkdf2Salt);
      const wrappingKey = await deriveKey(passwordToUse, salt);

      let actualKey: Uint8Array;
      try {
        const keyMaterial = await decryptData(await fromBase64Async(verifyData.wrappedKey), wrappingKey, await fromBase64Async(verifyData.wrappedKeyIv));
        actualKey = new Uint8Array(keyMaterial);
      } catch {
        // AES-GCM auth tag failure = wrong password
        // View count was NOT incremented — safe to retry
        throw new Error('Invalid master password.');
      }

      // ─── PHASE 2: RETRIEVE DATA ───────────────────────────────────────
      // Password verified successfully — now get the encrypted blob.
      // Send the one-time confirmToken from phase 1 to prove we decrypted
      // the wrappedKey. Without it, server rejects the request (security fix).
      const retrieveRes = await fetch(`/api/secret/${normalizedCode}?phase=retrieve`, {
        headers: { 'x-confirm-token': verifyData.confirmToken || '' },
      });

      // For large chunked files, the response is a streaming JSON.
      // Using res.json() would try to parse a potentially 500MB+ string at once
      // and crash the browser tab. Instead, read as text via streaming reader.
      setDownloadStage('Downloading Encrypted Vault...');
      let data: any;
      try {
        const reader = retrieveRes.body?.getReader();
        if (!reader) throw new Error('No response body');

        const total = Number(retrieveRes.headers.get('Content-Length')) || 0;
        let loaded = 0;
        const decoder = new TextDecoder();
        let rawText = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          loaded += value.length;
          setDownloadProgress({ loaded, total: total > 0 ? total : undefined });
          rawText += decoder.decode(value, { stream: !done });
        }
        setDownloadStage('Processing JSON payload...');
        data = JSON.parse(rawText);
      } catch {
        throw new Error('Failed to read vault response. File may be too large for your browser.');
      }

      if (!retrieveRes.ok) {
        if (data.error === 'NOT_FOUND') throw new Error('Vault expired or was deleted between requests. Please try again.');
        if (data.error === 'LOCKED') throw new Error('Vault is time-locked.');
        throw new Error(data.error || 'Failed to retrieve vault.');
      }

      setDownloadStage('Decrypting Data (This may take a moment for large files)...');
      setDownloadProgress(null);
      const finalBuf = await decryptData(await fromBase64Async(data.encryptedBlob), actualKey, await fromBase64Async(data.iv));

      setDownloadStage('Unpacking Assets...');

      if (data.contentType === 'text' || data.contentType === 'link') {
        const result = new TextDecoder().decode(finalBuf);
        setDecryptedContent({ type: data.contentType, data: result });
      } else if (data.contentType === 'bundle') {
        // Bundle: JSON with text + multiple files
        const jsonStr = new TextDecoder().decode(finalBuf);
        const bundle = JSON.parse(jsonStr);
        const files = await Promise.all((bundle.files || []).map(async (fileObj: any) => {
          const bytes = await fromBase64Async(fileObj.fileData);
          const blob = new Blob([bytes as BlobPart], { type: fileObj.fileType || 'application/octet-stream' });
          return {
            fileUrl: trackBlobUrl(URL.createObjectURL(blob)),
            fileName: fileObj.fileName || 'attachment',
            fileType: fileObj.fileType || 'application/octet-stream'
          };
        }));
        setDecryptedContent({ type: 'bundle', data: { text: bundle.text || '', files } });
      } else {
        // Fix #7: Try to extract original filename from BF1 magic prefix.
        // Format: [0x42 0x46 0x31][2-byte name length][filename bytes][file bytes]
        const allBytes = new Uint8Array(finalBuf);
        let originalFileName: string | null = null;
        let fileData: ArrayBuffer = finalBuf;

        if (allBytes.length > 5 && allBytes[0] === 0x42 && allBytes[1] === 0x46 && allBytes[2] === 0x31) {
          const nameLen = (allBytes[3] << 8) | allBytes[4];
          if (nameLen > 0 && nameLen < 1024 && 5 + nameLen <= allBytes.length) {
            try {
              const rawName = new TextDecoder().decode(allBytes.slice(5, 5 + nameLen));
              // Sanitize: strip path separators, null bytes, and leading dots
              originalFileName = rawName
                .replace(/[/\\:\0]/g, '_')
                .replace(/^\.+/, '_');
              fileData = allBytes.slice(5 + nameLen).buffer;
            } catch { /* fall back to vault-code name */ }
          }
        }

        // Detect MIME from first bytes (magic numbers) for accurate extension
        const fileBytes = new Uint8Array(fileData);
        const headerBytes = fileBytes.slice(0, 4);
        let mimeType = 'application/octet-stream';
        let imgExt = 'bin';
        if (headerBytes[0] === 0xFF && headerBytes[1] === 0xD8) { mimeType = 'image/jpeg'; imgExt = 'jpg'; }
        else if (headerBytes[0] === 0x89 && headerBytes[1] === 0x50) { mimeType = 'image/png'; imgExt = 'png'; }
        else if (headerBytes[0] === 0x47 && headerBytes[1] === 0x49) { mimeType = 'image/gif'; imgExt = 'gif'; }
        else if (headerBytes[0] === 0x52 && headerBytes[1] === 0x49) { mimeType = 'image/webp'; imgExt = 'webp'; }
        else if (data.contentType !== 'image') { mimeType = 'application/octet-stream'; imgExt = 'bin'; }

        const fileName = originalFileName || `vault_asset_${normalizedCode}.${imgExt}`;
        const blob = new Blob([fileData], { type: mimeType });
        const url = trackBlobUrl(URL.createObjectURL(blob));
        setDecryptedContent({ type: data.contentType, data: url, fileName });
      }

      setContentType(data.contentType);
      setBurnAfterRead(data.burnAfterRead);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (timeLock) return <TimeLockBanner unlocksAt={timeLock} />;
  if (decryptedContent) return <SecretDisplay content={decryptedContent} contentType={contentType} burnAfterRead={burnAfterRead} />;

  return (
    <div ref={cardRef} className="main-card animate-fadeInUp">
      <div className="flex flex-col items-center">
        <h3 className="text-2xl font-bold text-white tracking-[0.2em] font-[family-name:var(--font-mono)] uppercase mb-4">Decrypt Vault</h3>
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
          <h2 className="text-[9px] font-bold text-zinc-500 uppercase tracking-[0.4em] font-mono">SECURE UPLINK ESTABLISHED</h2>
        </div>
      </div>

      <form onSubmit={handleRetrieve} className="flex flex-col gap-4" style={{ marginTop: '32px' }}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col">
            <div className="relative">
              <input
                type="text"
                value={shortCode}
                onChange={(e) => {
                  // Strip non-alphanumeric chars (handles paste with dashes)
                  const raw = e.target.value.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8);
                  setShortCode(raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw);
                }}
                onPaste={(e) => {
                  // Handle paste of full XXXX-XXXX format cleanly
                  e.preventDefault();
                  const pasted = e.clipboardData.getData('text').trim().toUpperCase();
                  const raw = pasted.replace(/[^A-Z0-9]/gi, '').slice(0, 8);
                  setShortCode(raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw);
                }}
                className="card-input text-center font-mono text-base md:text-lg tracking-[0.2em] uppercase placeholder:text-sm placeholder:tracking-widest"
                placeholder="VAULT-KEY-HERE"
                autoComplete="off"
                maxLength={9}
              />
            </div>
          </div>

          <div className="flex flex-col">
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="card-input input-with-icon text-center font-mono text-base md:text-lg tracking-[0.2em] placeholder:text-sm placeholder:tracking-widest"
                placeholder="ENTER PASSWORD"
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white transition-colors"
                title={showPassword ? 'Hide Password' : 'Show Password'}
              >
                {showPassword ? (
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                )}
              </button>
            </div>
          </div>
        </div>

        {error && <div className="error-msg">{error}</div>}

        {loading && downloadStage && (
          <div className="animate-fadeInUp" style={{ background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 14, padding: '16px 18px', marginBottom: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: 10, fontFamily: 'var(--font-mono), monospace', fontWeight: 700, color: '#a1a1aa', textTransform: 'uppercase', letterSpacing: '0.15em' }}>
                {downloadStage}
              </span>
              {downloadProgress && downloadProgress.total && (
                <span style={{ fontSize: 12, fontFamily: 'var(--font-mono), monospace', fontWeight: 800, color: '#3b82f6', letterSpacing: '0.05em' }}>
                  {Math.round((downloadProgress.loaded / downloadProgress.total) * 100)}%
                </span>
              )}
            </div>
            {downloadProgress && (
              <>
                <div style={{ width: '100%', height: 6, borderRadius: 99, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                  <div style={{
                    width: downloadProgress.total ? `${Math.round((downloadProgress.loaded / downloadProgress.total) * 100)}%` : '100%',
                    height: '100%',
                    borderRadius: 99,
                    background: 'linear-gradient(90deg, #3b82f6, #8b5cf6)',
                    transition: 'width 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                    boxShadow: '0 0 12px rgba(59, 130, 246, 0.5)',
                    animation: downloadProgress.total ? 'none' : 'pulseGlow 2s infinite'
                  }} />
                </div>
                <p style={{ fontSize: 10, fontFamily: 'var(--font-mono), monospace', color: '#52525b', marginTop: 8, letterSpacing: '0.03em', textAlign: 'center' }}>
                  {downloadProgress.total 
                    ? `${(downloadProgress.loaded / (1024 * 1024)).toFixed(1)} / ${(downloadProgress.total / (1024 * 1024)).toFixed(1)} MB`
                    : `${(downloadProgress.loaded / (1024 * 1024)).toFixed(1)} MB Downloaded`}
                </p>
              </>
            )}
          </div>
        )}

        <div className="pt-2">
          <button
            type="submit"
            disabled={loading || shortCode.length !== 9 || password.length < 6}
            className="card-btn w-full flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed disabled:grayscale"
          >
            <span className="font-[family-name:var(--font-space)] text-sm tracking-[0.25em] uppercase font-black">
              {loading ? 'Unlocking Sector...' : 'Decrypt & Reveal'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
