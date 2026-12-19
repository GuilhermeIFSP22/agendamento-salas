import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // App 100% autenticado e dinâmico: sem Cache Components/pré-renderização.
  turbopack: {
    root: import.meta.dirname,
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
}

export default nextConfig
