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

          // Production asset verification: ensure every non-aistudio file in public/assets
          // was copied completely into dist/assets without truncation, and validate GLB headers.
          const publicAssetsDir = path.resolve(rootDir, 'public/assets');
          const distPublicAssetsDir = path.resolve(distDir, 'assets');
          if (fs.existsSync(publicAssetsDir) && fs.existsSync(distPublicAssetsDir)) {
            const walkFiles = (dir: string, base = dir): string[] => {
              const out: string[] = [];
              for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                  if (full === path.join(publicAssetsDir, 'aistudio')) continue;
                  out.push(...walkFiles(full, base));
                } else {
                  out.push(path.relative(base, full).replace(/\\/g, '/'));
                }
              }
              return out;
            };

            const sourceFiles = walkFiles(publicAssetsDir);
            for (const rel of sourceFiles) {
              const srcFile = path.resolve(publicAssetsDir, rel);
              const dstFile = path.resolve(distPublicAssetsDir, rel);
              if (!fs.existsSync(dstFile)) {
                fs.mkdirSync(path.dirname(dstFile), {recursive: true});
                fs.copyFileSync(srcFile, dstFile);
              }
              const srcSize = fs.statSync(srcFile).size;
              const dstSize = fs.statSync(dstFile).size;
              if (srcSize !== dstSize) {
                throw new Error(
                  `[asset-verify] Build copy size mismatch for public/assets/${rel} (${srcSize} bytes) vs dist/assets/${rel} (${dstSize} bytes).`,
                );
              }
              if (/\.glb$/i.test(rel)) {
                const fd = fs.openSync(dstFile, 'r');
                const hdr = Buffer.alloc(12);
                try {
                  fs.readSync(fd, hdr, 0, 12, 0);
                } finally {
                  fs.closeSync(fd);
                }
                const magic = hdr.readUInt32LE(0);
                const version = hdr.readUInt32LE(4);
                const declaredLen = hdr.readUInt32LE(8);
                if (magic !== 0x46546c67 || version !== 2 || declaredLen !== dstSize) {
                  throw new Error(
                    `[asset-verify] Invalid or truncated GLB in dist/assets/${rel} (magic=0x${magic.toString(16)}, v=${version}, declared=${declaredLen}, actual=${dstSize}).`,
                  );
                }
              }
            }

            const requiredDeploymentAssets = [
              'characters/bhima.glb',
              'characters/bhima-card.png',
              'characters/bhima-art.png',
              'characters/bhima-front.png',
              'models/heroes/shri-ram.glb',
            ];
            const missingRequired = requiredDeploymentAssets.filter(
              (rel) => !fs.existsSync(path.resolve(distPublicAssetsDir, rel)),
            );
            if (missingRequired.length > 0) {
              const msg = `[asset-verify] Missing required deployment assets in workspace/dist: ${missingRequired.map((r) => `public/assets/${r}`).join(', ')}`;
              if (process.env.STRICT_ASSET_CHECK === 'true') {
                throw new Error(msg);
              }
              console.warn(`\n⚠️  ${msg}\n   (Set STRICT_ASSET_CHECK=true to fail build when required assets are absent from public/.)\n`);
            }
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
                test: /[\\/]node_modules[\\/](firebase|@firebase|idb)[\\/]/,
                priority: 10,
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
