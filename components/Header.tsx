'use client';

export default function Header() {
  return (
    <header className="text-center w-full animate-fadeIn flex flex-col items-center justify-center -translate-y-10 sm:-translate-y-16">
      <div className="flex flex-col items-center justify-center w-full px-4">
        <h1 className="header-title gradient-text tracking-[0.1em] text-[clamp(3rem,12vw,14rem)] leading-none font-black uppercase drop-shadow-2xl">
          BLINKREAD
        </h1>
        <p className="text-zinc-500 text-[clamp(6px,1.5vw,9px)] font-bold uppercase tracking-[0.4em] opacity-60 mt-2 sm:mt-3 text-center max-w-xs sm:max-w-none">
          Quantum-Secure Ephemeral Vault
        </p>
      </div>
    </header>
  );
}