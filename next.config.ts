import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The engine package exports TypeScript source, so Next.js must compile it with the app.
  transpilePackages: ['@muntu/engine'],
  // Browser code gets only the backend URL and the publishable key.
  // Both are safe to expose. Never add service_role access or secrets here.
  env: {
    AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
  },
};

export default nextConfig;
