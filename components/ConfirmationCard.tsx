'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { autoClearClipboard } from '../lib/privacy';
import { useMouseGlow } from '../hooks/useMouseGlow';

interface ConfirmationCardProps {
  shortCode: string;
  deleteToken: string;
}

export default function ConfirmationCard({ shortCode, deleteToken }: ConfirmationCardProps) {
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [deleteStatus, setDeleteStatus] = useState<'idle' | 'deleting' | 'deleted' | 'error'>('idle');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const cardRef = useMouseGlow();
  const router = useRouter();

  const handleCopy = async () => {
    try {
      await autoClearClipboard(shortCode);
      setCopied('copied');
      setTimeout(() => setCopied('idle'), 2500);
    } catch {
      setCopied('failed');
      setTimeout(() => setCopied('idle'), 3000);
    }
  };

  const handleSelfDelete = async () => {
    setDeleteStatus('deleting');
    setErrorMsg('');
    try {
      const res = await fetch(`/api/secret/${shortCode}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${deleteToken}` },
      });
      if (res.ok) {
        setDeleteStatus('deleted');
      } else {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error || 'Destruction failed');
        setDeleteStatus('error');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Network error');
      setDeleteStatus('error');
    }
  };

  // Redirect to home after destroy
  useEffect(() => {
    if (deleteStatus === 'deleted') {
      const t = setTimeout(() => router.push('/'), 2000);
      return () => clearTimeout(t);
    }
  }, [deleteStatus, router]);

  // ─── DESTROYED STATE — auto-redirect ──────────────────────────────────────
  if (deleteStatus === 'deleted') {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 w-full">
        <div ref={cardRef} className="main-card animate-fadeInUp w-full max-w-md flex flex-col items-center text-center" style={{ gap: 24 }}>
          <div className="animate-bounceIn" style={{
            width: 68, height: 68, borderRadius: 20,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
          }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
            </svg>
          </div>
          <div style={{ animation: 'fadeInUp 0.5s cubic-bezier(0.16,1,0.3,1) 0.15s both' }}>
            <h2 style={{ fontSize: 18, fontWeight: 900, color: '#fff', letterSpacing: '0.15em', textTransform: 'uppercase', fontFamily: 'var(--font-space), var(--font-outfit), sans-serif', marginBottom: 6 }}>
              Vault Destroyed
            </h2>
            <p style={{ fontSize: 11, color: '#52525b', fontFamily: 'var(--font-inter), sans-serif' }}>Redirecting to home...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 w-full">
      <div ref={cardRef} className="main-card w-full max-w-md flex flex-col items-center text-center" style={{ gap: 28, animation: 'fadeInUp 0.8s cubic-bezier(0.16,1,0.3,1) both' }}>

        {/* Shield icon */}
        <div className="animate-bounceIn animate-pulseGlow" style={{
          width: 64, height: 64, borderRadius: 18,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.2)',
        }}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            <path d="m9 12 2 2 4-4"/>
          </svg>
        </div>

        {/* Title */}
        <div style={{ animation: 'fadeInUp 0.6s cubic-bezier(0.16,1,0.3,1) 0.1s both' }}>
          <h2 style={{ fontSize: 20, fontWeight: 900, color: '#fff', letterSpacing: '0.15em', textTransform: 'uppercase', fontFamily: 'var(--font-space), var(--font-outfit), sans-serif', marginBottom: 4 }}>
            Vault Sealed
          </h2>
          <p style={{ fontSize: 11, color: '#52525b', fontFamily: 'var(--font-inter), sans-serif', letterSpacing: '0.04em' }}>
            Secret encrypted & stored securely
          </p>
        </div>

        {/* Vault Key — horizontal with copy icon */}
        <div onClick={handleCopy}
          style={{
            borderRadius: 18, padding: '22px 24px', width: '100%',
            cursor: 'pointer',
            background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.07)',
            transition: 'all 0.4s cubic-bezier(0.16,1,0.3,1)',
            animation: 'fadeInUp 0.7s cubic-bezier(0.16,1,0.3,1) 0.2s both',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16,
            position: 'relative',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'rgba(52,211,153,0.25)'; e.currentTarget.style.background = 'rgba(52,211,153,0.03)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.07)'; e.currentTarget.style.background = 'rgba(255,255,255,0.025)'; }}
        >
          <p style={{
            fontSize: 30, fontWeight: 900, fontFamily: 'var(--font-mono), monospace',
            color: '#fff', letterSpacing: '0.2em',
            animation: 'scaleIn 0.5s cubic-bezier(0.16,1,0.3,1) 0.3s both',
          }}>{shortCode}</p>

          {/* Copy icon — horizontal next to key */}
          <div style={{
            width: 38, height: 38, borderRadius: 10, flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'all 0.4s cubic-bezier(0.16,1,0.3,1)',
            background: copied === 'copied' ? 'rgba(52,211,153,0.15)' : copied === 'failed' ? 'rgba(248,113,113,0.12)' : 'rgba(255,255,255,0.05)',
            border: copied === 'copied' ? '1px solid rgba(52,211,153,0.35)' : copied === 'failed' ? '1px solid rgba(248,113,113,0.3)' : '1px solid rgba(255,255,255,0.1)',
          }}>
            {copied === 'copied'
              ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
              : copied === 'failed'
              ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
              : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
            }
          </div>

          {copied === 'copied' && (
            <div style={{ position: 'absolute', bottom: 6, left: '50%', transform: 'translateX(-50%)', animation: 'fadeInUp 0.3s ease both' }}>
              <span style={{ fontSize: 9, color: '#34d399', fontFamily: 'var(--font-mono), monospace', fontWeight: 700 }}>Copied!</span>
            </div>
          )}
        </div>

        {/* Self-delete */}
        <div style={{
          borderRadius: 14, padding: '16px 20px', width: '100%',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
          background: 'rgba(239,68,68,0.02)', border: '1px solid rgba(239,68,68,0.08)',
          animation: 'fadeInUp 0.7s cubic-bezier(0.16,1,0.3,1) 0.35s both',
        }}>
          {!showDeleteConfirm ? (
            <button onClick={() => setShowDeleteConfirm(true)}
              style={{
                padding: '9px 20px', borderRadius: 10, fontSize: 10, fontWeight: 800,
                textTransform: 'uppercase', letterSpacing: '0.15em',
                fontFamily: 'var(--font-space), var(--font-outfit), sans-serif',
                color: 'rgba(248,113,113,0.5)', cursor: 'pointer',
                background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.1)',
                transition: 'all 0.3s',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.color = '#f87171'; e.currentTarget.style.borderColor = 'rgba(239,68,68,0.3)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(248,113,113,0.5)'; e.currentTarget.style.borderColor = 'rgba(239,68,68,0.1)'; }}
            >
              Destroy Vault
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, animation: 'scaleIn 0.3s cubic-bezier(0.16,1,0.3,1) both' }}>
              <button onClick={handleSelfDelete} disabled={deleteStatus === 'deleting'}
                style={{
                  padding: '9px 18px', borderRadius: 10, fontSize: 10, fontWeight: 800,
                  textTransform: 'uppercase', letterSpacing: '0.12em',
                  fontFamily: 'var(--font-space), var(--font-outfit), sans-serif',
                  color: '#f87171', cursor: 'pointer',
                  background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)',
                  transition: 'all 0.3s', opacity: deleteStatus === 'deleting' ? 0.5 : 1,
                }}>
                {deleteStatus === 'deleting' ? 'Destroying...' : 'Confirm'}
              </button>
              <button onClick={() => { setShowDeleteConfirm(false); setDeleteStatus('idle'); setErrorMsg(''); }}
                style={{
                  padding: '9px 18px', borderRadius: 10, fontSize: 10, fontWeight: 800,
                  textTransform: 'uppercase', letterSpacing: '0.12em',
                  fontFamily: 'var(--font-space), var(--font-outfit), sans-serif',
                  color: '#71717a', cursor: 'pointer',
                  background: 'transparent', border: '1px solid rgba(255,255,255,0.08)',
                  transition: 'all 0.3s',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.color = '#fff'; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = '#71717a'; }}
              >
                Cancel
              </button>
            </div>
          )}
          {deleteStatus === 'error' && (
            <p style={{ fontSize: 10, color: '#f87171', fontFamily: 'var(--font-mono), monospace', animation: 'fadeInUp 0.3s ease both' }}>
              {errorMsg || 'Destruction failed — try again.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}