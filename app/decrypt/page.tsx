'use client';

import RetrieveForm from '../../components/RetrieveForm';
import Link from 'next/link';
import styles from './decrypt.module.css';

export default function DecryptPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center py-12 w-full">
      <div className={styles.decryptContainer}>
        <Link 
          href="/"
          className={styles.backLink}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
          Back to Hub
        </Link>
        <RetrieveForm />
      </div>
    </div>
  );
}
