/** @type {import('next').NextConfig} */

// Fix [LOW]: Validate NEXT_PUBLIC_APP_URL at build/startup time.
// This prevents misconfigured deployments from generating wrong share links.
if (process.env.NEXT_PUBLIC_APP_URL) {
  try {
    const parsed = new URL(process.env.NEXT_PUBLIC_APP_URL);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Protocol must be http or https');
    }
    if (!parsed.hostname || parsed.hostname === 'localhost' && process.env.NODE_ENV === 'production') {
      console.warn('[BlinkRead] WARNING: NEXT_PUBLIC_APP_URL is set to localhost in production. Share links will be broken.');
    }
  } catch (e) {
    throw new Error(
      `[BlinkRead] NEXT_PUBLIC_APP_URL is invalid: "${process.env.NEXT_PUBLIC_APP_URL}". ` +
      `Must be a full URL like https://yourdomain.com — Error: ${e.message}`
    );
  }
} else if (process.env.NODE_ENV === 'production') {
  console.warn('[BlinkRead] WARNING: NEXT_PUBLIC_APP_URL is not set. Share links will use relative paths which may break in some environments.');
}

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
          { key: 'X-DNS-Prefetch-Control', value: 'off' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
