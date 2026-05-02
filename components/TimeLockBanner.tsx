'use client';

import { useState, useEffect } from 'react';

export default function TimeLockBanner({ unlocksAt }: { unlocksAt: string }) {
  const [timeLeft, setTimeLeft] = useState<string>('');

  useEffect(() => {
    const target = new Date(unlocksAt).getTime();
    
    const updateTimer = () => {
      const now = Date.now();
      const diff = target - now;
      
      if (diff <= 0) {
        setTimeLeft('UNLOCKED - Please refresh');
        return;
      }
      
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      
      setTimeLeft(`${days}d ${hours}h ${minutes}m ${seconds}s`);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [unlocksAt]);

  return (
    <div className="main-card animate-fadeInUp text-center space-y-4">
      <div className="w-16 h-16 bg-white/[0.03] rounded-full flex items-center justify-center mx-auto mb-4 border border-white/[0.08] animate-pulse">
        🔒
      </div>
      <h2 className="text-xl font-bold text-white tracking-tight">TIME LOCKED</h2>
      <p className="text-zinc-400 text-sm">This secret is locked until the target time.</p>
      
      <div className="bg-white/[0.02] border border-white/5 rounded-xl p-5 mt-6">
        <div className="text-xs text-zinc-500 font-medium uppercase tracking-widest mb-2">Unlocks In</div>
        <div className="text-2xl font-mono text-indigo-400 font-bold tracking-widest gradient-text">
          {timeLeft}
        </div>
      </div>
    </div>
  );
}
