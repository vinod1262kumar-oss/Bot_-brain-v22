import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const rootDir = import.meta.dirname ?? path.resolve('.');
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." still resolve in production builds, and excludes
      // unreferenced AI Studio reference screenshots (public/assets/aistudio) from dist/.
      {
        name: 'copy-unbundled-src-assets-and-prune-unused',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const unusedAiStudioDir = path.resolve(distDir, 'assets/aistudio');
          if (fs.existsSync(unusedAiStudioDir)) {
            fs.rmSync(unusedAiStudioDir, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-is)[\\/]/,
                priority: 50,
              },
              {
                name: 'three-core',
                test: /[\\/]node_modules[\\/]three[\\/](build|src)[\\/]/,
                priority: 40,
              },
              {
                name: 'three-addons',
                test: /[\\/]node_modules[\\/]three[\\/]examples[\\/]/,
                priority: 30,
                includeDependenciesRecursively: false,
              },
              {
                name: 'charts-vendor',
                test: /[\\/]node_modules[\\/](recharts|recharts-scale|d3-[^\\/]+|victory-vendor|es-toolkit|react-redux|@reduxjs[\\/]toolkit|use-sync-external-store|decimal\.js-light|eventemitter3|react-smooth|immer|reselect|tiny-invariant)[\\/]/,
                priority: 20,
                includeDependenciesRecursively: false,
              },
              {
                name: 'firebase-vendor',
                test: /[\\/]node_modules[\\/](firebase|@firebase)[\\/]/,
                priority: 10,
                includeDependenciesRecursively: false,
              },
            ],
          },
        },
      },
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
