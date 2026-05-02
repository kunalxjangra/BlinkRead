'use client';
import React from 'react';

interface State { hasError: boolean; message: string; }

export default class ErrorBoundary extends React.Component<React.PropsWithChildren, State> {
  constructor(props: React.PropsWithChildren) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(_error: Error, _info: React.ErrorInfo) {
    // Silent — no forensic trail in browser console
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: '#0c0c0e', color: '#e4e4e7', fontFamily: 'monospace', padding: '2rem',
        }}>
          <div style={{ maxWidth: 480, textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: '1rem' }}>⚠</div>
            <h2 style={{ fontSize: 16, fontWeight: 500, marginBottom: '0.75rem' }}>Something went wrong</h2>
            <p style={{ fontSize: 13, color: '#71717a', marginBottom: '1.5rem', lineHeight: 1.6 }}>
              Please use a modern browser over HTTPS. WebCrypto API requires a secure context.
            </p>
            {this.state.message && (
              <p style={{ fontSize: 11, color: '#52525b', fontFamily: 'monospace', marginBottom: '1.5rem' }}>
                {this.state.message}
              </p>
            )}
            <button
              onClick={() => window.location.reload()}
              style={{
                background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)',
                color: '#e4e4e7', padding: '0.5rem 1.25rem', borderRadius: 8, cursor: 'pointer',
                fontSize: 13,
              }}
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
