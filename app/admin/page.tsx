'use client';

import { useState, useCallback, useEffect } from 'react';
import { useMouseGlow } from '../../hooks/useMouseGlow';
import styles from './admin.module.css';

// ─── Types ────────────────────────────────────────────────────────────────────
interface SecretRecord {
  shortCode: string;
  contentType: string;
  createdAt: string;
  expiresAt: string;
  burnAfterRead: boolean;
  maxViewCount: number | null;
  viewCount: number;
  sizeBytes: number;
  isDeleted: boolean;
  deletedAt?: string;
  deletedBy?: 'admin' | 'burn' | 'expired' | 'user' | null;
  unlockAfter?: string | null;
}

interface Stats {
  totalSizeBytes: number;
  activeCount: number;
  deletedCount: number;
  burnedCount: number;
  expiredCount: number;
  userDeletedCount: number;
}

type Tab = 'active' | 'history';

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatBytes(bytes: number): string {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function formatDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) + ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
}

function getStatus(s: SecretRecord): { label: string; color: string; dotCls: string } {
  if (s.isDeleted) {
    if (s.deletedBy === 'burn') return { label: 'Burned', color: '#fb923c', dotCls: 'bg-orange-400' };
    if (s.deletedBy === 'expired') return { label: 'Expired', color: '#71717a', dotCls: 'bg-zinc-500' };
    if (s.deletedBy === 'admin') return { label: 'Deleted', color: '#f87171', dotCls: 'bg-red-400' };
    if (s.deletedBy === 'user') return { label: 'Self-Del', color: '#f87171', dotCls: 'bg-red-400' };
    return { label: 'Deleted', color: '#71717a', dotCls: 'bg-zinc-500' };
  }
  if (s.unlockAfter && new Date(s.unlockAfter).getTime() > Date.now()) {
    return { label: 'Scheduled', color: '#a78bfa', dotCls: 'bg-violet-400' };
  }
  if (new Date(s.expiresAt).getTime() < Date.now()) return { label: 'Expired', color: '#71717a', dotCls: 'bg-zinc-500' };
  return { label: 'Active', color: '#34d399', dotCls: 'bg-emerald-400' };
}

const TYPE_ICON: Record<string, string> = { text: '≡', file: '◫', image: '◻', link: '⌁', bundle: '⊞' };

// ─── Toast Notification ────────────────────────────────────────────────────
function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 3000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div className={styles.toast}>
      <div className={styles.toastContent}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
        <span>{message}</span>
      </div>
    </div>
  );
}

// ─── Delete Modal ──────────────────────────────────────────────────────────
function DeleteModal({ codes, onConfirm, onCancel, loading }: { codes: string[]; onConfirm: () => void; onCancel: () => void; loading: boolean }) {
  return (
    <div className={styles.modalOverlay} onClick={onCancel} style={{ animation: 'fadeIn 0.3s ease', backdropFilter: 'blur(12px)', backgroundColor: 'rgba(0,0,0,0.8)' }}>
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()} 
        style={{ 
          animation: 'scaleIn 0.4s cubic-bezier(0.16,1,0.3,1)', 
          position: 'relative', 
          overflow: 'hidden',
          padding: '48px 40px',
          maxWidth: '440px',
          borderRadius: '24px',
          background: 'rgba(15, 15, 18, 0.95)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          boxShadow: '0 40px 100px -20px rgba(0,0,0,0.8), 0 0 0 1px rgba(255,255,255,0.05)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center'
        }}>
        
        {/* Aesthetic Background Glows */}
        <div style={{ position: 'absolute', top: '-20%', left: '-20%', width: '140%', height: '140%', background: 'radial-gradient(circle at center, rgba(239,68,68,0.08) 0%, transparent 70%)', zIndex: -1, pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', bottom: '-50%', right: '-50%', width: '100%', height: '100%', background: 'radial-gradient(circle at center, rgba(167,139,250,0.03) 0%, transparent 70%)', zIndex: -1, pointerEvents: 'none' }} />
        
        {/* Minimal Hazard Icon */}
        <div className="w-14 h-14 rounded-2xl mb-8 flex items-center justify-center animate-bounceIn"
             style={{ 
               background: 'rgba(239,68,68,0.03)', 
               border: '1px solid rgba(239,68,68,0.15)',
               boxShadow: '0 0 30px rgba(239,68,68,0.1)' 
             }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-80">
            <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>
          </svg>
        </div>

        <h3 className="text-[10px] font-black text-zinc-500 uppercase tracking-[0.4em] text-center mb-6 opacity-70">
          Confirm Delete
        </h3>

        <div className="flex flex-col gap-5 w-full items-center" style={{ marginBottom: '24px' }}>
          {codes.slice(0, 3).map(c => (
            <div key={c} className="w-full flex flex-col items-center justify-center py-6 px-4 rounded-xl animate-fadeInUp stagger-1"
                 style={{ 
                   background: 'linear-gradient(to bottom, rgba(255,255,255,0.01), rgba(255,255,255,0))', 
                   border: '1px solid rgba(255,255,255,0.03)',
                   boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.01)'
                 }}>
              <span className="text-[28px] sm:text-[32px] font-black text-white tracking-[0.12em] font-[family-name:var(--font-mono)] uppercase leading-none drop-shadow-2xl">
                {c}
              </span>
            </div>
          ))}
          {codes.length > 3 && <p className="text-[9px] font-bold text-zinc-600 uppercase tracking-[0.2em] mt-2 animate-fadeIn">... +{codes.length - 3} Additional Records</p>}
        </div>

        <div className="flex gap-4 w-full justify-center mt-auto">
          <button onClick={onCancel} disabled={loading}
            className="btn-secondary px-8 py-1.5 text-[9px] font-black uppercase tracking-[0.2em] transition-all border border-white/5 hover:bg-white/5"
            style={{ borderRadius: '14px', color: '#71717a' }}>
            Cancel
          </button>
          <button onClick={onConfirm} disabled={loading}
            className="btn-primary px-8 py-1.5 text-[9px] font-black uppercase tracking-[0.2em] transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
            style={{ 
              background: 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)',
              color: '#fff',
              border: 'none',
              boxShadow: '0 15px 40px -10px rgba(239,68,68,0.4)',
              borderRadius: '14px'
            }}>
            {loading ? 'Wiping...' : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function AdminPage() {
  const [adminKey, setAdminKey] = useState('');
  const [totpToken, setTotpToken] = useState('');
  const [totpRequired, setTotpRequired] = useState(false);
  const [totpChecked, setTotpChecked] = useState(false);
  const [secrets, setSecrets] = useState<SecretRecord[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('active');
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());
  const [showPassword, setShowPassword] = useState(false);
  const [deleteModal, setDeleteModal] = useState<string[] | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const loginCardRef = useMouseGlow();

  const fetchSecrets = useCallback(async (e?: React.FormEvent | boolean) => {
    const isBackground = typeof e === 'boolean' ? e : false;
    if (typeof e !== 'boolean' && e) e.preventDefault();
    if (!isBackground) {
      setLoading(true);
      setError('');
    }
    try {
      const headers: Record<string, string> = { 'x-admin-secret': adminKey };
      if (totpToken.trim()) headers['x-totp-token'] = totpToken.trim();
      const res = await fetch('/api/secret', { method: 'GET', headers });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === 'TOTP_REQUIRED') {
          setTotpRequired(true);
          setTotpChecked(true);
          if (!isBackground) setError('2FA code required.');
          return;
        }
        if (res.status === 401) { setIsAuthorized(false); sessionStorage.removeItem('_bra'); }
        throw new Error(data.error === 'Unauthorized' ? 'Invalid admin key' : (data.error || 'Failed'));
      }
      setSecrets(data.secrets || []);
      setStats(data.stats || null);
      setTotpRequired(data.totpRequired || false);
      setTotpChecked(true);
      setIsAuthorized(true);
      // Persist session
      sessionStorage.setItem('_bra', btoa(JSON.stringify({ k: adminKey, t: totpToken })));
    } catch (err: any) {
      if (!isBackground) setError(err.message);
    } finally {
      if (!isBackground) setLoading(false);
    }
  }, [adminKey, totpToken]);

  // Restore session on mount
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('_bra');
      if (saved) {
        const { k, t } = JSON.parse(atob(saved));
        if (k) {
          setAdminKey(k);
          setTotpToken(t || '');
          setRestoringSession(true);
          return; // fetchSecrets will be triggered by the next useEffect
        }
      }
    } catch { /* corrupted session data */ }
    setRestoringSession(false);
  }, []);

  // Auto-fetch after session restore
  useEffect(() => {
    if (restoringSession && adminKey) {
      setRestoringSession(false);
      const headers: Record<string, string> = { 'x-admin-secret': adminKey };
      if (totpToken.trim()) headers['x-totp-token'] = totpToken.trim();
      setLoading(true);
      fetch('/api/secret', { method: 'GET', headers })
        .then(res => res.json().then(data => ({ ok: res.ok, status: res.status, data })))
        .then(({ ok, status, data }) => {
          if (!ok) {
            if (status === 401) { sessionStorage.removeItem('_bra'); }
            return;
          }
          setSecrets(data.secrets || []);
          setStats(data.stats || null);
          setTotpRequired(data.totpRequired || false);
          setTotpChecked(true);
          setIsAuthorized(true);
        })
        .catch(() => { sessionStorage.removeItem('_bra'); })
        .finally(() => setLoading(false));
    }
  }, [restoringSession, adminKey, totpToken]);



  const handleDelete = async (codes: string[]) => {
    setDeleteLoading(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json', 'x-admin-secret': adminKey };
      if (totpToken.trim()) headers['x-totp-token'] = totpToken.trim();

      const body = codes.length === 1
        ? JSON.stringify({ shortCode: codes[0] })
        : JSON.stringify({ shortCodes: codes });

      const res = await fetch('/api/secret', { method: 'DELETE', headers, body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');

      // Remove wiped records from local state and update stats instantly
      const deletedSet = new Set(codes);
      setSecrets(prev => {
        const remaining = prev.filter(s => !deletedSet.has(s.shortCode));
        const now = Date.now();
        const active = remaining.filter(s => !s.isDeleted && new Date(s.expiresAt).getTime() > now);
        setStats({
          totalSizeBytes: active.reduce((acc, s) => acc + (s.sizeBytes || 0), 0),
          activeCount: active.length,
          deletedCount: remaining.filter(s => s.isDeleted && s.deletedBy === 'admin').length,
          burnedCount: remaining.filter(s => s.isDeleted && s.deletedBy === 'burn').length,
          expiredCount: remaining.filter(s => s.isDeleted && s.deletedBy === 'expired').length,
          userDeletedCount: remaining.filter(s => s.isDeleted && s.deletedBy === 'user').length,
        });
        return remaining;
      });
      setSelectedCodes(new Set());
      setDeleteModal(null);
      setToast(`${codes.length} vault${codes.length > 1 ? 's' : ''} permanently deleted`);
      
      // Refresh the real data from the server silently
      fetchSecrets(true);
    } catch (err: any) { setError(err.message); }
    finally { setDeleteLoading(false); }
  };

  const toggleSelect = (code: string) => { setSelectedCodes(prev => { const n = new Set(prev); n.has(code) ? n.delete(code) : n.add(code); return n; }); };
  const toggleSelectAll = (codes: string[]) => { codes.every(c => selectedCodes.has(c)) ? setSelectedCodes(new Set()) : setSelectedCodes(new Set(codes)); };

  const activeSecrets = secrets.filter(s => !s.isDeleted && new Date(s.expiresAt).getTime() > Date.now());
  const historySecrets = secrets.filter(s => s.isDeleted || new Date(s.expiresAt).getTime() <= Date.now());
  const displayed = activeTab === 'active' ? activeSecrets : historySecrets;
  const displayedCodes = displayed.map(s => s.shortCode);
  const allSelected = displayedCodes.length > 0 && displayedCodes.every(c => selectedCodes.has(c));

  const handleLogout = () => { setIsAuthorized(false); setSecrets([]); setAdminKey(''); setTotpToken(''); setStats(null); setSelectedCodes(new Set()); setTotpRequired(false); setTotpChecked(false); sessionStorage.removeItem('_bra'); };



  // ─── LOGIN ────────────────────────────────────────────────────────────────
  if (restoringSession || (loading && !isAuthorized && adminKey)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 sm:px-6 w-full">
        <div className="flex flex-col items-center gap-4">
          <div style={{ width: 32, height: 32, border: '2px solid rgba(239,68,68,0.3)', borderTopColor: '#ef4444', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-[0.3em] font-mono">Restoring Session</span>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 sm:px-6 w-full">
        <div ref={loginCardRef} className="main-card animate-fadeInUp w-full max-w-md">
          {/* Header */}
          <div className="flex flex-col items-center mb-10">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-5 relative"
              style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)' }}>
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
              </svg>
              <div className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-red-500 animate-pulse" />
            </div>
            <h3 className="text-xl sm:text-2xl font-bold text-white tracking-[0.15em] font-[family-name:var(--font-mono)] uppercase mb-2">Admin Access</h3>
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
              <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-[0.4em] font-mono">Restricted Terminal</span>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={fetchSecrets} className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest ml-1">Admin Key</label>
              <div className="relative">
                <input type={showPassword ? "text" : "password"} value={adminKey} onChange={(e) => setAdminKey(e.target.value)}
                  className="card-input input-with-icon font-mono" placeholder="Enter your admin key..." autoComplete="off" autoFocus />
                <button type="button" onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white transition-colors">
                  {showPassword ? (
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                  )}
                </button>
              </div>
            </div>

            {(totpRequired || totpChecked) && (
              <div className="flex flex-col gap-2 animate-fadeInUp">
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest ml-1">2FA Code</label>
                <input type="text" value={totpToken} onChange={(e) => setTotpToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="card-input text-center font-mono tracking-[0.5em]" placeholder="000000" maxLength={6} inputMode="numeric" />
              </div>
            )}

            {error && <div className="error-msg">{error}</div>}

            <button type="submit" disabled={loading || !adminKey.trim()} className="card-btn w-full flex items-center justify-center">
              <span className="font-[family-name:var(--font-space)] text-xs sm:text-sm tracking-[0.2em] uppercase font-black">
                {loading ? 'Authenticating...' : totpRequired ? 'Verify & Enter' : 'Enter Terminal'}
              </span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ─── DASHBOARD ────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen py-24 sm:py-28 px-4 sm:px-6 lg:px-10 w-full">
      {/* Toast */}
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}

      {/* Delete Modal */}
      {deleteModal && (
        <DeleteModal codes={deleteModal} loading={deleteLoading}
          onConfirm={() => handleDelete(deleteModal)} onCancel={() => setDeleteModal(null)} />
      )}

      <div className={styles.adminContainer}>
        {/* Header controls */}
        <div className={styles.dashboardHeader}>
          <div className={styles.controlsRow}>
            <div style={{ flex: 1 }} />
            <button onClick={() => fetchSecrets()} title="Refresh" className={styles.iconBtn}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={loading ? 'animate-spin' : ''}>
                <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>
              </svg>
            </button>
            <button onClick={handleLogout} className={styles.ghostBtn}>Logout</button>
          </div>
        </div>

        {/* Stats */}
        {stats && (
          <div className={styles.statsGrid}>
            {[
              { label: 'Active Vaults', value: stats.activeCount, color: '#34d399', glow: 'rgba(52,211,153,0.1)' },
              { label: 'Deleted', value: stats.deletedCount, color: '#f87171', glow: 'rgba(248,113,113,0.1)' },
              { label: 'Self-Deleted', value: stats.userDeletedCount, color: '#f87171', glow: 'rgba(248,113,113,0.05)' },
              { label: 'Burned', value: stats.burnedCount, color: '#fb923c', glow: 'rgba(251,146,60,0.1)' },
              { label: 'Expired', value: stats.expiredCount, color: '#71717a', glow: 'rgba(113,113,122,0.1)' },
              { label: 'Total Records', value: secrets.length, color: '#e4e4e7', glow: 'rgba(228,228,231,0.05)' },
              { label: 'Data Stored', value: formatBytes(stats.totalSizeBytes), color: '#a78bfa', glow: 'rgba(167,139,250,0.1)' },
            ].map((stat) => (
              <div key={stat.label} className={styles.statCard}>
                <div className={styles.statGlow} style={{ background: stat.glow }} />
                <p className={styles.statLabel}>{stat.label}</p>
                <p className={styles.statValue} style={{ color: stat.color }}>{stat.value}</p>
              </div>
            ))}
          </div>
        )}

        {/* Tabs */}
        <div className={styles.tabBar}>
          {(['active', 'history'] as Tab[]).map(tab => (
            <button key={tab} onClick={() => { setActiveTab(tab); setSelectedCodes(new Set()); }}
              className={activeTab === tab ? styles.tabActive : styles.tab}>
              {tab === 'active' ? `Active (${activeSecrets.length})` : `History (${historySecrets.length})`}
            </button>
          ))}
        </div>

        {/* Bulk toolbar */}
        {selectedCodes.size > 0 && (
          <div className={styles.bulkToolbar}>
            <span className="text-xs font-bold text-red-400 font-mono">{selectedCodes.size} selected</span>
            <div className="ml-auto flex items-center gap-2">
              <button onClick={() => setDeleteModal(Array.from(selectedCodes))} className={styles.actionBtnDanger}>Delete Selected</button>
              <button onClick={() => setSelectedCodes(new Set())} className={styles.actionBtnGhost}>Clear</button>
            </div>
          </div>
        )}

        {error && <div className={styles.errorBar}><span>✕</span> {error}</div>}

        {/* Table */}
        <div className={styles.tableContainer}>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead className={styles.tableHead}>
                <tr>
                  <th style={{ width: '2.5rem', padding: '0.75rem 1rem' }}>
                    <input type="checkbox" checked={allSelected} onChange={() => toggleSelectAll(displayedCodes)}
                      className="w-3.5 h-3.5 accent-red-500 cursor-pointer" />
                  </th>
                  {['Vault Key', 'Type', 'Status', 'Views', 'Size', 'Created', 'Expires', ...(activeTab === 'history' ? ['Deleted At'] : []), ''].map((h, i) => (
                    <th key={h || `action-${i}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {displayed.map((s, i) => {
                  const { label, color, dotCls } = getStatus(s);
                  const isSelected = selectedCodes.has(s.shortCode);
                  return (
                    <tr key={s.shortCode} className={styles.tableRow}
                      style={{
                        background: isSelected ? 'rgba(239,68,68,0.04)' : undefined,
                        opacity: s.isDeleted ? 0.45 : 1,
                        animation: `fadeInUp 0.3s ease ${i * 0.03}s both`,
                      }}>
                      <td className={styles.tableCell}>
                        <input type="checkbox" checked={isSelected} onChange={() => toggleSelect(s.shortCode)}
                          className="w-3.5 h-3.5 accent-red-500 cursor-pointer" />
                      </td>
                      <td className={styles.tableCell}><span className="font-bold text-white tracking-wider text-sm">{s.shortCode}</span></td>
                      <td className={styles.tableCell}>
                        <div className="flex items-center gap-2">
                          <span className="text-zinc-400 text-base leading-none">{TYPE_ICON[s.contentType] || '◻'}</span>
                          <span className="text-xs text-zinc-400 capitalize">{s.contentType}</span>
                          {s.burnAfterRead && <span className={styles.burnBadge}>BURN</span>}
                          {s.maxViewCount && <span className={styles.viewBadge}>×{s.maxViewCount}</span>}
                        </div>
                      </td>
                      <td className={styles.tableCell}>
                        <div className={styles.statusWrap}>
                          <div className={`${styles.statusDot} ${dotCls}`} />
                          <span className="text-xs font-bold uppercase tracking-wider" style={{ color }}>{label}</span>
                        </div>
                      </td>
                      <td className={styles.tableCell} style={{ color: '#71717a' }}>
                        {s.viewCount}{s.maxViewCount ? <span className="text-zinc-700">/{s.maxViewCount}</span> : ''}
                      </td>
                      <td className={styles.tableCell} style={{ color: '#71717a' }}>{formatBytes(s.sizeBytes)}</td>
                      <td className={styles.tableCell} style={{ color: '#52525b', fontSize: '11px' }}>{formatDate(s.createdAt)}</td>
                      <td className={styles.tableCell} style={{ fontSize: '11px' }}>
                        {s.unlockAfter && new Date(s.unlockAfter).getTime() > Date.now()
                          ? <span style={{ color: 'rgba(167,139,250,0.7)' }}>🔒 {formatDate(s.unlockAfter)}</span>
                          : new Date(s.expiresAt).getFullYear() > 9000
                            ? <span style={{ color: '#3f3f46' }}>∞ No Expiry</span>
                            : <span style={{ color: '#52525b' }}>{formatDate(s.expiresAt)}</span>
                        }
                      </td>
                      {activeTab === 'history' && (
                        <td className={styles.tableCell} style={{ fontSize: '11px', color: '#52525b' }}>
                          {s.deletedAt ? formatDate(s.deletedAt) : '—'}
                        </td>
                      )}
                      <td className={styles.tableCell}>
                        <button onClick={() => setDeleteModal([s.shortCode])} className={styles.actionBtnDanger}>
                          {activeTab === 'history' ? 'Wipe' : 'Delete'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {displayed.length === 0 && (
                  <tr><td colSpan={9} className={styles.emptyState}>
                    {activeTab === 'active' ? '— No active vaults —' : '— No history records —'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <p className={styles.footer}>Blinkread Admin · {secrets.length} total records</p>
      </div>
    </div>
  );
}