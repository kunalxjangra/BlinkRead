import { NextApiRequest, NextApiResponse } from 'next';

export function applySecureHeaders(res: NextApiResponse) {
  // HARDENED: No 'unsafe-eval' (prevents XSS eval attacks)
  // HARDENED: No external domains in img-src (prevents IP leaks to Google)
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self';"
  );
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // HARDENED: Prevent caching of encrypted vault data anywhere
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  // HARDENED: Prevent DNS prefetch leaks
  res.setHeader('X-DNS-Prefetch-Control', 'off');
}
