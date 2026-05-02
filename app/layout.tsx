import { Inter, Outfit, Space_Grotesk, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import DotsBackground from '../components/DotsBackground';
import ErrorBoundary from '../components/ErrorBoundary';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const outfit = Outfit({ subsets: ['latin'], variable: '--font-outfit' });
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space' });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${inter.variable} ${outfit.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}>
      <head>
        <title>BlinkRead | Ultra-Premium Secret Vault</title>
        <meta name="description" content="Secure, zero-knowledge secret sharing with a futuristic touch." />
      </head>
      <body className="antialiased">
        <DotsBackground />
        <ErrorBoundary>
          <main className="relative w-full min-h-screen flex items-center justify-center overflow-hidden">
            <div className="w-full relative z-10 flex flex-col items-center justify-center text-center">
              {children}
            </div>
          </main>
        </ErrorBoundary>
      </body>
    </html>
  );
}
