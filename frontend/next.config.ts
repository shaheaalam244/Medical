import type { NextConfig } from 'next';

const internalApiUrl = process.env.INTERNAL_API_URL || 'http://127.0.0.1:5200';

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || (process.env.NODE_ENV === 'development' ? '.next-dev' : '.next'),
  reactStrictMode: true,
  htmlLimitedBots: /.*/,
  logging: {
    incomingRequests: false,
  },
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
  async rewrites() {
    // Local dev proxy preserving full /api/v1/* path; in production Nginx handles /api/
    return [
      {
        source: '/api/:path*',
        destination: `${internalApiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
