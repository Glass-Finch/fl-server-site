/** @type {import('next').NextConfig} */
const nextConfig = {
  // Use Node.js runtime (not edge) for API routes
  experimental: {
    serverComponentsExternalPackages: [],
  },
};

module.exports = nextConfig;
