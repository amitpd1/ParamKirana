import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const currentDir = dirname(fileURLToPath(import.meta.url));
const isStandalone = process.env['NEXT_OUTPUT_STANDALONE'] === 'true';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@paramkirana/shared'],
  ...(isStandalone
    ? {
        output: 'standalone',
        outputFileTracingRoot: join(currentDir, '../..'),
      }
    : {}),
};

export default nextConfig;
