'use client';

import { useState, useEffect } from 'react';
import { autoClearClipboard } from '../lib/privacy';
import { useMouseGlow } from '../hooks/useMouseGlow';

type DecryptedContent =
  | { type: 'text'; data: string }
  | { type: 'image'; data: string; fileName?: string }
  | { type: 'file'; data: string; fileName: string }
  | { type: 'link'; data: string }
  | { type: 'bundle'; data: { text: string; files: { fileUrl: string; fileName: string; fileType: string }[] } };

interface SecretDisplayProps {
  content: DecryptedContent;
  contentType: 'text' | 'file' | 'image' | 'link' | 'bundle';
  burnAfterRead: boolean;
}

/* ── Lightbox Component ── */
function Lightbox({ src, type, onClose }: { src: string; type: 'image' | 'video'; onClose: () => void }) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(0,0,0,0.92)', backdropFilter: 'blur(20px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        animation: 'fadeIn 0.25s ease', cursor: 'zoom-out',
      }}
    >
      <button onClick={onClose} style={{
        position: 'absolute', top: 20, right: 24,
        background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.15)',
        borderRadius: '50%', width: 40, height: 40, color: '#fff', fontSize: 18, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        transition: 'all 0.3s',
      }}>✕</button>
      <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: '92vw', maxHeight: '90vh', animation: 'scaleIn 0.3s cubic-bezier(0.16,1,0.3,1)' }}>
        {type === 'image' ? (
          <img src={src} alt="Full view" style={{ maxWidth: '92vw', maxHeight: '88vh', borderRadius: 12, boxShadow: '0 25px 80px rgba(0,0,0,0.6)', objectFit: 'contain' }} />
        ) : (
          <video src={src} controls autoPlay style={{ maxWidth: '92vw', maxHeight: '88vh', borderRadius: 12, boxShadow: '0 25px 80px rgba(0,0,0,0.6)' }} />
        )}
      </div>
    </div>
  );
}

/* ── Inline Copy Button (small) ── */
function CopyBtn({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      // Fix #10: Use autoClearClipboard — auto-clears clipboard after 30 seconds
      await autoClearClipboard(text, 30000);
    } catch {
      // Fallback: try direct clipboard write without auto-clear
      try { await navigator.clipboard.writeText(text); } catch { /* ignore */ }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button onClick={handleCopy} title="Copy" style={{
      background: copied ? 'rgba(52,211,153,0.12)' : 'rgba(255,255,255,0.06)',
      border: copied ? '1px solid rgba(52,211,153,0.3)' : '1px solid rgba(255,255,255,0.1)',
      borderRadius: 7, padding: '4px 9px', cursor: 'pointer',
      display: 'flex', alignItems: 'center', gap: 4,
      transition: 'all 0.3s ease', flexShrink: 0,
    }}>
      {copied ? (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
      )}
      {label && <span style={{ fontSize: 9, fontWeight: 700, color: copied ? '#34d399' : '#71717a', fontFamily: 'var(--font-mono), monospace', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{copied ? 'Copied' : label}</span>}
    </button>
  );
}

/* ── Render text with inline clickable URLs (preserves context) ── */
function RichText({ text }: { text: string }) {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = text.split(urlRegex);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const handleCopyUrl = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl(null), 2000);
  };

  return (
    <pre style={{
      color: '#e4e4e7', fontFamily: 'var(--font-mono), monospace', fontSize: 13,
      whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.8, margin: 0,
    }}>
      {parts.map((part, i) => {
        if (part.match(urlRegex)) {
          return (
            <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, verticalAlign: 'baseline' }}>
              <a href={part} target="_blank" rel="noopener noreferrer"
                style={{
                  color: '#60a5fa', textDecoration: 'none',
                  transition: 'all 0.2s', wordBreak: 'break-all',
                }}>
                {part}
              </a>
              <button onClick={() => handleCopyUrl(part)} title="Copy URL" style={{
                background: copiedUrl === part ? 'rgba(52,211,153,0.15)' : 'rgba(255,255,255,0.06)',
                border: copiedUrl === part ? '1px solid rgba(52,211,153,0.3)' : '1px solid rgba(255,255,255,0.08)',
                borderRadius: 5, padding: '2px 5px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center',
                transition: 'all 0.3s', verticalAlign: 'middle', marginLeft: 2,
              }}>
                {copiedUrl === part
                  ? <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                  : <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
                }
              </button>
            </span>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </pre>
  );
}

/* ── Media Thumbnail ── */
function MediaThumb({ src, type, name, onClick, onDownload, delay }: { src: string; type: 'image' | 'video'; name: string; onClick: () => void; onDownload: () => void; delay: number }) {
  return (
    <div style={{
      position: 'relative', borderRadius: 12, overflow: 'hidden',
      border: '1px solid rgba(255,255,255,0.08)', aspectRatio: '1',
      background: 'rgba(0,0,0,0.3)', transition: 'all 0.4s cubic-bezier(0.16,1,0.3,1)',
      animation: `scaleIn 0.5s cubic-bezier(0.16,1,0.3,1) ${delay}s both`,
    }}>
      <div onClick={onClick} style={{ cursor: 'zoom-in', width: '100%', height: '100%' }}
        onMouseEnter={(e) => { e.currentTarget.parentElement!.style.borderColor = 'rgba(220,38,38,0.3)'; e.currentTarget.parentElement!.style.transform = 'scale(1.04)'; }}
        onMouseLeave={(e) => { e.currentTarget.parentElement!.style.borderColor = 'rgba(255,255,255,0.08)'; e.currentTarget.parentElement!.style.transform = 'scale(1)'; }}
      >
        {type === 'image' ? (
          <img src={src} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.4s' }} />
        ) : (
          <video src={src} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        )}
        {type === 'video' && (
          <div style={{
            position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(0,0,0,0.35)', pointerEvents: 'none',
          }}>
            <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'rgba(255,255,255,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="#000"><polygon points="5 3 19 12 5 21 5 3" /></svg>
            </div>
          </div>
        )}
      </div>
      <button onClick={(e) => { e.stopPropagation(); onDownload(); }} title="Download" style={{
        position: 'absolute', top: 6, right: 6, zIndex: 2, width: 28, height: 28, borderRadius: 7,
        background: 'rgba(0,0,0,0.6)', border: '1px solid rgba(255,255,255,0.15)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', transition: 'all 0.3s', backdropFilter: 'blur(8px)',
      }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#e4e4e7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      </button>
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, padding: '16px 8px 6px',
        background: 'linear-gradient(transparent, rgba(0,0,0,0.8))',
        fontSize: 10, color: '#a1a1aa', fontFamily: 'var(--font-mono), monospace', overflow: 'hidden',
        textOverflow: 'ellipsis', whiteSpace: 'nowrap', pointerEvents: 'none',
      }}>{name}</div>
    </div>
  );
}

function triggerDownload(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}

/* ── Main Component ── */
export default function SecretDisplay({ content, contentType, burnAfterRead }: SecretDisplayProps) {
  const [lightbox, setLightbox] = useState<{ src: string; type: 'image' | 'video' } | null>(null);
  const cardRef = useMouseGlow();

  const isMediaType = (fileType: string) =>
    fileType.startsWith('image/') || fileType.startsWith('video/');

  return (
    <>
      {lightbox && <Lightbox src={lightbox.src} type={lightbox.type} onClose={() => setLightbox(null)} />}

      <div ref={cardRef} className="main-card animate-fadeInUp" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 20,
          animation: 'fadeInUp 0.6s cubic-bezier(0.16,1,0.3,1) 0.1s both',
        }}>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#fff', letterSpacing: '0.12em', marginBottom: 4, fontFamily: 'var(--font-space), var(--font-outfit), sans-serif', textTransform: 'uppercase' }}>
              Vault Revealed
            </h2>
            <p style={{ color: '#52525b', fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.2em', fontFamily: 'var(--font-inter), sans-serif' }}>
              Decryption Successful
            </p>
          </div>
          {burnAfterRead && (
            <span style={{
              fontSize: 9, background: 'rgba(239,68,68,0.1)', color: '#f87171',
              padding: '5px 10px', borderRadius: 99, fontWeight: 800,
              textTransform: 'uppercase', letterSpacing: '0.15em',
              border: '1px solid rgba(239,68,68,0.2)',
              animation: 'scaleIn 0.4s cubic-bezier(0.16,1,0.3,1) 0.3s both',
            }}>Purged</span>
          )}
        </div>

        {/* ── TEXT CONTENT — URLs stay inline with context ── */}
        {content.type === 'text' && (
          <div style={{ animation: 'fadeInUp 0.6s cubic-bezier(0.16,1,0.3,1) 0.15s both' }}>
            <div style={{
              background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.05)',
              borderRadius: 14, padding: '18px 18px 14px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <p style={{ fontSize: 9, color: '#52525b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.2em', fontFamily: 'var(--font-inter), sans-serif' }}>
                  Secret Message
                </p>
                <CopyBtn text={content.data} label="Copy" />
              </div>
              <RichText text={content.data} />
            </div>
          </div>
        )}

        {/* ── LINK CONTENT ── */}
        {content.type === 'link' && (
          <div style={{ animation: 'fadeInUp 0.6s cubic-bezier(0.16,1,0.3,1) 0.15s both' }}>
            <div style={{
              background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.05)',
              borderRadius: 14, padding: '18px 18px 14px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <p style={{ fontSize: 9, color: '#52525b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.2em' }}>Link</p>
                <CopyBtn text={content.data} label="Copy" />
              </div>
              <a href={content.data} target="_blank" rel="noopener noreferrer"
                style={{ color: '#60a5fa', fontSize: 13, fontFamily: 'var(--font-mono), monospace', wordBreak: 'break-all', textDecoration: 'none', borderBottom: '1px dashed rgba(96,165,250,0.3)' }}>
                {content.data}
              </a>
            </div>
          </div>
        )}

        {/* ── SINGLE IMAGE ── */}
        {content.type === 'image' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, animation: 'fadeInUp 0.6s cubic-bezier(0.16,1,0.3,1) 0.15s both', alignItems: 'center' }}>
            <div onClick={() => setLightbox({ src: content.data, type: 'image' })}
              style={{ cursor: 'zoom-in', borderRadius: 14, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)', width: 160, transition: 'all 0.4s' }}>
              <img src={content.data} alt="Decrypted" style={{ width: '100%', height: '160px', objectFit: 'cover', display: 'block' }} />
            </div>
            <a href={content.data} download={content.fileName || 'blinkread-image'} className="card-btn" style={{ fontSize: 11, padding: '10px 28px' }}>Download</a>
          </div>
        )}

        {/* ── FILE CONTENT ── */}
        {content.type === 'file' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 0', gap: 20, animation: 'fadeInUp 0.6s cubic-bezier(0.16,1,0.3,1) 0.15s both' }}>
            <div style={{ width: 72, height: 72, background: 'rgba(255,255,255,0.03)', borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(255,255,255,0.08)', fontSize: 28, animation: 'bounceIn 0.6s cubic-bezier(0.16,1,0.3,1) 0.2s both' }}>📄</div>
            <div style={{ color: '#fff', fontWeight: 700, fontSize: 16, textAlign: 'center' }}>{content.fileName}</div>
            <a href={content.data} download={content.fileName} className="card-btn" style={{ fontSize: 11, padding: '10px 28px' }}>Secure Download</a>
          </div>
        )}

        {/* ── BUNDLE CONTENT — URLs inline ── */}
        {content.type === 'bundle' && (() => {
          const bundleText = content.data.text || '';
          const mediaFiles = content.data.files.filter(f => isMediaType(f.fileType));
          const otherFiles = content.data.files.filter(f => !isMediaType(f.fileType));

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {bundleText && (
                <div style={{ background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 14, padding: '18px 18px 14px', animation: 'fadeInUp 0.6s cubic-bezier(0.16,1,0.3,1) 0.1s both' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <p style={{ fontSize: 9, color: '#52525b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.2em', fontFamily: 'var(--font-inter), sans-serif' }}>Secret Message</p>
                    <CopyBtn text={bundleText} label="Copy" />
                  </div>
                  <RichText text={bundleText} />
                </div>
              )}

              {mediaFiles.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, animation: 'fadeInUp 0.6s cubic-bezier(0.16,1,0.3,1) 0.2s both' }}>
                  <p style={{ fontSize: 9, color: '#52525b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.2em', marginLeft: 4, fontFamily: 'var(--font-inter), sans-serif' }}>Media ({mediaFiles.length})</p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
                    {mediaFiles.map((file, idx) => (
                      <MediaThumb key={idx} src={file.fileUrl} type={file.fileType.startsWith('video/') ? 'video' : 'image'} name={file.fileName} delay={idx * 0.08}
                        onClick={() => setLightbox({ src: file.fileUrl, type: file.fileType.startsWith('video/') ? 'video' : 'image' })}
                        onDownload={() => triggerDownload(file.fileUrl, file.fileName)} />
                    ))}
                  </div>
                </div>
              )}

              {otherFiles.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, animation: 'fadeInUp 0.6s cubic-bezier(0.16,1,0.3,1) 0.3s both' }}>
                  <p style={{ fontSize: 9, color: '#52525b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.2em', marginLeft: 4, fontFamily: 'var(--font-inter), sans-serif' }}>Files ({otherFiles.length})</p>
                  {otherFiles.map((file, idx) => (
                    <div key={idx} style={{
                      display: 'flex', alignItems: 'center', gap: 12,
                      background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)',
                      borderRadius: 12, padding: '10px 14px',
                      animation: `slideInLeft 0.4s cubic-bezier(0.16,1,0.3,1) ${0.1 * idx}s both`,
                      transition: 'all 0.3s',
                    }}>
                      <div style={{ width: 36, height: 36, background: 'rgba(255,255,255,0.03)', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(255,255,255,0.06)', fontSize: 16, flexShrink: 0 }}>📄</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ color: '#fff', fontWeight: 600, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file.fileName}</p>
                      </div>
                      <a href={file.fileUrl} download={file.fileName} style={{
                        fontSize: 10, color: '#a1a1aa', fontWeight: 700, textTransform: 'uppercase',
                        letterSpacing: '0.1em', textDecoration: 'none', padding: '5px 12px',
                        border: '1px solid rgba(255,255,255,0.1)', borderRadius: 7,
                        transition: 'all 0.3s', flexShrink: 0,
                      }}>Download</a>
                    </div>
                  ))}
                </div>
              )}

              {content.data.files.length > 1 && (
                <button onClick={() => { content.data.files.forEach((file, idx) => { setTimeout(() => triggerDownload(file.fileUrl, file.fileName), idx * 500); }); }}
                  className="card-btn" style={{ alignSelf: 'center', fontSize: 11, padding: '10px 28px', animation: 'fadeInUp 0.5s cubic-bezier(0.16,1,0.3,1) 0.4s both' }}>
                  Download All ({content.data.files.length})
                </button>
              )}
            </div>
          );
        })()}

        {/* Footer */}
        <div style={{
          display: 'flex', justifyContent: 'center', alignItems: 'center',
          paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.05)',
          animation: 'fadeIn 0.8s ease 0.5s both',
        }}>
          <p style={{ fontSize: 10, color: '#3f3f46', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.15em', fontFamily: 'var(--font-inter), sans-serif' }}>
            End-to-end encrypted
          </p>
        </div>
      </div>
    </>
  );
}
