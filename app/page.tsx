'use client';

import Link from 'next/link';
import Header from '../components/Header';
import styles from './home.module.css';

export default function Home() {
  return (
    <div className="w-full min-h-screen flex flex-col items-center justify-center text-center">
      <div className="w-full flex flex-col items-center justify-center">

        <Header />

        {/* FIX 15: Removed Hindi comment */}
        <div
          className="flex flex-col sm:flex-row gap-4 sm:gap-6 items-center justify-center w-full max-w-3xl px-6 animate-fadeInUp mt-24 sm:mt-32"
          style={{ animationDelay: '0.4s' }}
        >
          <Link
            href="/create"
            className="btn-primary w-full sm:w-56 py-4 text-[10px] sm:text-[11px] tracking-[0.2em] uppercase font-black transition-all flex items-center justify-center gap-3"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5v14"/>
              <path d="M5 12h14"/>
            </svg>
            Create Vault
          </Link>

          <Link
            href="/decrypt"
            className="btn-secondary w-full sm:w-56 py-4 text-[10px] sm:text-[11px] tracking-[0.2em] uppercase font-black transition-all flex items-center justify-center gap-3"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
            Decrypt
          </Link>
        </div>

      </div>
    </div>
  );
}
