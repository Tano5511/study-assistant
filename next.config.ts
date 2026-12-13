import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {
    turbo: {
      resolveAlias: {
        // Fix para onnxruntime-node en Turbopack
        'onnxruntime-node': 'onnxruntime-node',
      },
    },
  },
  webpack: (config, { isServer }) => {
    // Fix para onnxruntime-node
    if (isServer) {
      config.externals = [...config.externals, 'onnxruntime-node'];
    }

    // Ignorar archivos .node en client bundle
    config.module.rules.push({
      test: /\.node$/,
      use: 'ignore-loader',
    });

    return config;
  },
  // Permitir imágenes locales en public/
  images: {
    remotePatterns: [],
  },
};

export default nextConfig;