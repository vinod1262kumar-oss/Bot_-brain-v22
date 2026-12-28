import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Eye,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AssetManifestEntry,
  AssetManifestResponse,
} from '@/src/lib/assetManifest';
import {CHARACTER_ROSTER} from '@/src/lib/characters';
import {getIdToken} from '@/src/lib/firebase';
import {cn, formatBytes} from '@/src/lib/utils';

interface AssetManagerModalProps {
  open: boolean;
  initialHeroId: string;
  onClose: () => void;
  onManifestUpdated: (manifest: AssetManifestResponse) => void;
  onPreviewHeroModel: (heroId: string, entry?: AssetManifestEntry) => void;
}

export function AssetManagerModal({
  open,
  initialHeroId,
  onClose,
  onManifestUpdated,
  onPreviewHeroModel,
}: AssetManagerModalProps) {
  const [manifest, setManifest] = useState<AssetManifestResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedHeroId, setSelectedHeroId] = useState(initialHeroId || 'shri-ram');

  // Model upload state
  const [modelFiles, setModelFiles] = useState<File[]>([]);
  const [modelUploading, setModelUploading] = useState(false);
  const [modelProgress, setModelProgress] = useState(0);
  const [modelError, setModelError] = useState<string | null>(null);
  const modelInputRef = useRef<HTMLInputElement | null>(null);

  // Image upload state
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [imageProgress, setImageProgress] = useState(0);
  const [imageError, setImageError] = useState<string | null>(null);
  const [decodedImageInfo, setDecodedImageInfo] = useState<Record<string, {w: number; h: number} | 'error'>>({});
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && initialHeroId) {
      setSelectedHeroId(initialHeroId);
    }
  }, [open, initialHeroId]);

  const fetchManifest = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let headers: Record<string, string> = {};
      try {
        const token = await getIdToken();
        if (token) headers = {Authorization: `Bearer ${token}`};
      } catch {
        // Public built-in status still loads if user token is temporarily unavailable
      }
      const res = await fetch('/api/assets/manifest', {headers, cache: 'no-store'});
      const json = (await res.json().catch(() => ({}))) as AssetManifestResponse & {error?: string};
      if (!res.ok) {
        setError(json.error || `Failed to load asset manifest (HTTP ${res.status}).`);
        return;
      }
      setManifest(json);
      onManifestUpdated(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach asset manifest endpoint.');
    } finally {
      setLoading(false);
    }
  }, [onManifestUpdated]);

  useEffect(() => {
    if (open) {
      void fetchManifest();
    }
  }, [open, fetchManifest]);

  const uploadModelsWithProgress = async (filesToUpload: File[]) => {
    if (!filesToUpload.length) return;
    setModelUploading(true);
    setModelProgress(5);
    setModelError(null);
    setNotice(null);

    try {
      const token = await getIdToken();
      const formData = new FormData();
      formData.append('characterId', selectedHeroId);
      const relPaths = filesToUpload.map((f) => {
        const withRel = f as File & {webkitRelativePath?: string};
        return withRel.webkitRelativePath ? withRel.webkitRelativePath.replace(/^[^/]+\//, '') : f.name;
      });
      formData.append('relativePaths', JSON.stringify(relPaths));
      for (const f of filesToUpload) {
        formData.append('files', f, f.name);
      }

      const result = await new Promise<{entry: AssetManifestEntry; deduplicated: boolean}>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/assets/models/upload');
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            setModelProgress(Math.min(95, Math.round((ev.loaded / ev.total) * 100)));
          }
        };
        xhr.onload = () => {
          let parsed: {entry?: AssetManifestEntry; deduplicated?: boolean; error?: string} = {};
          try {
            parsed = JSON.parse(xhr.responseText || '{}');
          } catch {
            reject(new Error(`Server returned invalid response (HTTP ${xhr.status}).`));
            return;
          }
          if (xhr.status >= 200 && xhr.status < 300 && parsed.entry) {
            setModelProgress(100);
            resolve({entry: parsed.entry, deduplicated: Boolean(parsed.deduplicated)});
          } else {
            reject(new Error(parsed.error || `Model upload failed (HTTP ${xhr.status}).`));
          }
        };
        xhr.onerror = () => reject(new Error('Network error during 3D model upload.'));
        xhr.send(formData);
      });

      setNotice(
        result.deduplicated
          ? `Identical model already stored on server: ${result.entry.originalFileName}.`
          : `Uploaded & validated ${result.entry.originalFileName} (${formatBytes(result.entry.sizeBytes)}). ${result.entry.validationDetails}`,
      );
      setModelFiles([]);
      await fetchManifest();
      onPreviewHeroModel(selectedHeroId, result.entry);
    } catch (err) {
      setModelError(err instanceof Error ? err.message : 'Model upload failed.');
    } finally {
      setModelUploading(false);
    }
  };

  const uploadImageWithProgress = async (fileToUpload: File) => {
    setImageUploading(true);
    setImageProgress(5);
    setImageError(null);
    setNotice(null);

    try {
      const token = await getIdToken();
      const formData = new FormData();
      formData.append('characterId', selectedHeroId);
      formData.append('file', fileToUpload, fileToUpload.name);

      const result = await new Promise<{entry: AssetManifestEntry; deduplicated: boolean}>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/assets/images/upload');
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            setImageProgress(Math.min(95, Math.round((ev.loaded / ev.total) * 100)));
          }
        };
        xhr.onload = () => {
          let parsed: {entry?: AssetManifestEntry; deduplicated?: boolean; error?: string} = {};
          try {
            parsed = JSON.parse(xhr.responseText || '{}');
          } catch {
            reject(new Error(`Server returned invalid response (HTTP ${xhr.status}).`));
            return;
          }
          if (xhr.status >= 200 && xhr.status < 300 && parsed.entry) {
            setImageProgress(100);
            resolve({entry: parsed.entry, deduplicated: Boolean(parsed.deduplicated)});
          } else {
            reject(new Error(parsed.error || `Image upload failed (HTTP ${xhr.status}).`));
          }
        };
        xhr.onerror = () => reject(new Error('Network error during image upload.'));
        xhr.send(formData);
      });

      setNotice(
        result.deduplicated
          ? `Identical image already stored on server: ${result.entry.originalFileName}.`
          : `Uploaded & verified ${result.entry.originalFileName} (${formatBytes(result.entry.sizeBytes)}). ${result.entry.validationDetails}`,
      );
      setImageFile(null);
      await fetchManifest();
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setImageUploading(false);
    }
  };

  const handleDeleteCustom = async (assetId: string) => {
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/assets/custom/${encodeURIComponent(assetId)}`, {
        method: 'DELETE',
        headers: {Authorization: `Bearer ${token}`},
      });
      const json = (await res.json().catch(() => ({}))) as {error?: string};
      if (!res.ok) {
        setError(json.error || `Could not delete asset (HTTP ${res.status}).`);
        return;
      }
      setNotice('Custom uploaded asset removed from server storage.');
      await fetchManifest();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  if (!open) return null;

  const builtinStatus = manifest?.builtinHeroes.find((h) => h.characterId === selectedHeroId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="3D Model & Image Asset Manager"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#F5C451]/50 bg-[#0A1630] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#F5C451]/30 bg-[#081124] px-5 py-3.5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#F5C451]">
              3D Model & Image Asset Pipeline
            </h2>
            <p className="text-[11px] text-slate-300">
              Verified server storage for .glb, .gltf + external .bin/textures, PNG, JPEG, and WebP assets.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchManifest()}
              disabled={loading}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-600 bg-[#0F1D3A] px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:border-[#F5C451]/60"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Asset Manager"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-[#0F1D3A] text-slate-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error ? (
            <div className="rounded-xl border border-rose-400/60 bg-rose-950/70 px-4 py-2.5 text-xs font-semibold text-rose-100">
              {error}
            </div>
          ) : null}
          {notice ? (
            <div className="rounded-xl border border-emerald-400/60 bg-emerald-950/70 px-4 py-2.5 text-xs font-semibold text-emerald-100">
              {notice}
            </div>
          ) : null}

          {/* Upload Forms */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* 3D Model Uploader */}
            <div className="space-y-3 rounded-xl border border-[#F5C451]/35 bg-[#0F1D3A] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-200">
                  <Box className="h-4 w-4 text-[#F5C451]" aria-hidden="true" />
                  Upload 3D Model (.glb / .gltf)
                </h3>
                <span className="text-[10px] font-semibold text-slate-400">Max 50 MB / file</span>
              </div>

              <label className="block text-[11px] font-bold text-slate-300">
                Target Character ID
                <select
                  value={selectedHeroId}
                  onChange={(e) => setSelectedHeroId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-600 bg-[#081124] px-3 py-2 text-xs text-white"
                >
                  {CHARACTER_ROSTER.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.id})
                    </option>
                  ))}
                </select>
              </label>

              <input
                ref={modelInputRef}
                type="file"
                multiple
                accept=".glb,.gltf,.bin,.png,.jpg,.jpeg,.webp"
                onChange={(e) => {
                  const list = Array.from(e.target.files || []);
                  e.target.value = '';
                  setModelError(null);
                  setModelFiles(list);
                }}
                className="hidden"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => modelInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#F5C451]/60 bg-[#081124] px-3 py-2 text-xs font-bold text-[#F5C451] hover:bg-[#14254A]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Choose .glb or .gltf + textures
                </button>
                <button
                  type="button"
                  disabled={!modelFiles.length || modelUploading}
                  onClick={() => void uploadModelsWithProgress(modelFiles)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-extrabold',
                    modelFiles.length && !modelUploading
                      ? 'cursor-pointer border-[#F5C451] bg-[#F5C451] text-[#081124]'
                      : 'cursor-not-allowed border-slate-700 bg-slate-800 text-slate-400',
                  )}
                >
                  {modelUploading ? `Uploading ${modelProgress}%` : 'Upload & Validate'}
                </button>
              </div>

              {modelFiles.length > 0 ? (
                <ul className="space-y-1 rounded-lg border border-slate-700 bg-[#081124] p-2.5 text-[11px] text-slate-200">
                  {modelFiles.map((f) => (
                    <li key={`${f.name}-${f.size}`} className="flex justify-between gap-2">
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0 text-slate-400 tabular-nums">{formatBytes(f.size)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-slate-400">
                  For .gltf models with external buffers or textures, select the .gltf plus its .bin and PNG/JPEG/WebP files together.
                </p>
              )}

              {modelUploading ? (
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-[#F5C451] transition-all"
                    style={{width: `${modelProgress}%`}}
                  />
                </div>
              ) : null}

              {modelError ? (
                <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-400/60 bg-rose-950/70 px-3 py-2 text-[11px] text-rose-100">
                  <span>{modelError}</span>
                  {modelFiles.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => void uploadModelsWithProgress(modelFiles)}
                      className="shrink-0 cursor-pointer rounded border border-amber-300 bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-[#081124]"
                    >
                      Retry
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Image / Texture Uploader */}
            <div className="space-y-3 rounded-xl border border-sky-400/35 bg-[#0F1D3A] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-sky-200">
                  <ImageIcon className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  Upload Image / Texture
                </h3>
                <span className="text-[10px] font-semibold text-slate-400">PNG · JPEG · WebP · Max 15 MB</span>
              </div>

              <input
                ref={imageInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  e.target.value = '';
                  setImageError(null);
                  setImageFile(f);
                }}
                className="hidden"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/60 bg-[#081124] px-3 py-2 text-xs font-bold text-sky-200 hover:bg-[#14254A]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Choose PNG / JPEG / WebP
                </button>
                <button
                  type="button"
                  disabled={!imageFile || imageUploading}
                  onClick={() => imageFile && void uploadImageWithProgress(imageFile)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-extrabold',
                    imageFile && !imageUploading
                      ? 'cursor-pointer border-sky-400 bg-sky-400 text-[#081124]'
                      : 'cursor-not-allowed border-slate-700 bg-slate-800 text-slate-400',
                  )}
                >
                  {imageUploading ? `Uploading ${imageProgress}%` : 'Upload Image'}
                </button>
              </div>

              {imageFile ? (
                <p className="rounded-lg border border-slate-700 bg-[#081124] px-3 py-2 text-[11px] text-slate-200">
                  Selected: <strong>{imageFile.name}</strong> ({formatBytes(imageFile.size)}) for{' '}
                  <span className="text-[#F5C451]">{selectedHeroId}</span>
                </p>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Server verifies binary signature, dimensions (up to 8192px), and preserves alpha transparency.
                </p>
              )}

              {imageUploading ? (
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-sky-400 transition-all"
                    style={{width: `${imageProgress}%`}}
                  />
                </div>
              ) : null}

              {imageError ? (
                <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-400/60 bg-rose-950/70 px-3 py-2 text-[11px] text-rose-100">
                  <span>{imageError}</span>
                  {imageFile ? (
                    <button
                      type="button"
                      onClick={() => void uploadImageWithProgress(imageFile)}
                      className="shrink-0 cursor-pointer rounded border border-amber-300 bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-[#081124]"
                    >
                      Retry
                    </button>
                  ) : null}
                </div>
              ) : null}

              {builtinStatus ? (
                <div className="rounded-lg border border-slate-700 bg-[#081124] p-2.5 text-[11px] text-slate-300">
                  <p className="font-bold text-amber-200">Built-in disk status for {selectedHeroId}:</p>
                  <p className="mt-0.5 break-all">
                    Model: <code>{builtinStatus.modelPath}</code> —{' '}
                    <span className={builtinStatus.modelStatus === 'ready' ? 'text-emerald-300' : 'text-rose-300'}>
                      {builtinStatus.modelStatus.toUpperCase()}
                    </span>
                    {builtinStatus.modelSizeBytes > 0 ? ` (${formatBytes(builtinStatus.modelSizeBytes)})` : ''}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">{builtinStatus.modelDetails}</p>
                </div>
              ) : null}
            </div>
          </div>

          {/* Custom Uploaded Assets */}
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
              Your Uploaded Assets ({manifest?.customAssets.length ?? 0})
            </h3>
            {!manifest?.customAssets.length ? (
              <p className="mt-2 rounded-xl border border-slate-700/80 bg-[#0F1D3A] px-4 py-4 text-xs text-slate-400">
                No custom models or images uploaded yet. Uploaded files persist across page reloads on server storage.
              </p>
            ) : (
              <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
                {manifest.customAssets.map((entry) => {
                  const decode = decodedImageInfo[entry.assetId];
                  return (
                    <div
                      key={entry.assetId}
                      className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-700 bg-[#0F1D3A] p-3 text-xs"
                    >
                      <div className="flex items-start gap-3">
                        {entry.kind === 'image' && entry.publicUrl ? (
                          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-600 bg-[#081124]">
                            {decode === 'error' ? (
                              <div className="flex h-full w-full items-center justify-center text-[9px] text-rose-300">
                                Failed
                              </div>
                            ) : (
                              <img
                                src={entry.publicUrl}
                                alt={entry.originalFileName}
                                className="h-full w-full object-contain"
                                onLoad={(ev) => {
                                  const img = ev.currentTarget;
                                  setDecodedImageInfo((prev) => ({
                                    ...prev,
                                    [entry.assetId]: {w: img.naturalWidth, h: img.naturalHeight},
                                  }));
                                }}
                                onError={() => {
                                  setDecodedImageInfo((prev) => ({...prev, [entry.assetId]: 'error'}));
                                }}
                              />
                            )}
                          </div>
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#F5C451]/40 bg-[#081124] text-[#F5C451]">
                            <Box className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-white">{entry.originalFileName}</p>
                          <p className="text-[11px] text-slate-300">
                            {entry.characterId} · {entry.format.toUpperCase()} · {formatBytes(entry.sizeBytes)}
                          </p>
                          <p className="mt-0.5 text-[10px] text-emerald-300">{entry.validationDetails}</p>
                          {decode && decode !== 'error' ? (
                            <p className="text-[10px] text-sky-300">Decoded in browser: {decode.w}×{decode.h}</p>
                          ) : decode === 'error' ? (
                            <p className="text-[10px] text-rose-300">Browser failed to decode image from {entry.publicUrl}</p>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 border-t border-slate-700/70 pt-2">
                        {entry.kind === 'model' ? (
                          <button
                            type="button"
                            onClick={() => {
                              onPreviewHeroModel(entry.characterId, entry);
                              onClose();
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#F5C451] bg-[#F5C451] px-2.5 py-1 text-[11px] font-extrabold text-[#081124]"
                          >
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            Preview in 3D Viewer
                          </button>
                        ) : entry.publicUrl ? (
                          <a
                            href={entry.publicUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/60 bg-[#081124] px-2.5 py-1 text-[11px] font-bold text-sky-200"
                          >
                            Open URL
                          </a>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void handleDeleteCustom(entry.assetId)}
                          className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-400/50 bg-rose-950/60 px-2 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-900/70"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Built-in Server Asset Verification Table */}
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
              Built-in Hero Disk Status ({manifest?.builtinHeroes.length ?? 0} heroes)
            </h3>
            <div className="mt-2 overflow-x-auto rounded-xl border border-slate-700 bg-[#081124]">
              <table className="w-full min-w-[600px] text-left text-[11px]">
                <thead className="border-b border-slate-700 bg-[#0F1D3A] text-slate-300">
                  <tr>
                    <th className="px-3 py-2">Hero</th>
                    <th className="px-3 py-2">3D Model Path</th>
                    <th className="px-3 py-2">Model Status</th>
                    <th className="px-3 py-2">Portrait Card</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {(manifest?.builtinHeroes || []).map((row) => (
                    <tr key={row.characterId} className="hover:bg-[#0F1D3A]/60">
                      <td className="px-3 py-2 font-bold text-white">{row.characterId}</td>
                      <td className="px-3 py-2 font-mono text-[10px] text-slate-300">{row.modelPath}</td>
                      <td className="px-3 py-2">
                        {row.modelStatus === 'ready' ? (
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Verified ({formatBytes(row.modelSizeBytes)})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-bold text-rose-300">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            {row.modelStatus === 'missing' ? 'Missing on disk' : 'Invalid'}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {row.cardImageStatus === 'ready' ? (
                          <span className="font-bold text-emerald-300">Present</span>
                        ) : (
                          <span className="font-bold text-rose-300">Missing</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
