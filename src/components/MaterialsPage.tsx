import React, {useEffect, useRef, useState} from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Eye,
  FileImage,
  FileText,
  MessageSquare,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ConfirmDialog,
  CustomSubjectAdder,
  EmptyState,
  ErrorBanner,
  INPUT_CLASS,
  LoadingSpinner,
  RetroButton,
  RetroCard,
} from '@/src/components/ui/Primitives';
import {useToast} from '@/src/components/ui/ToastProvider';
import {
  OperationType,
  db,
  getFriendlyFirestoreMessage,
  getIdToken,
  handleFirestoreError,
  isNetworkOrOfflineError,
} from '@/src/lib/firebase';
import type {StudyMaterialRecord, UserProfile} from '@/src/lib/types';
import {
  VALIDATION_LIMITS,
  computeNextStreak,
  formatBytes,
  formatShortDate,
  getDateKey,
  mergeSubjectOptions,
  toDateOrNull,
} from '@/src/lib/utils';

interface MaterialsPageProps {
  profile: UserProfile;
  materials: StudyMaterialRecord[];
  loading: boolean;
  onAskAboutMaterial: (materialId: string) => void;
  onAddCustomSubject: (subject: string) => Promise<{ok: boolean; error?: string}>;
  onRefreshData: () => Promise<void>;
}

const ACCEPTED_EXTENSIONS = '.pdf,.png,.jpg,.jpeg,.webp,.txt,.md';

export function MaterialsPage({
  profile,
  materials,
  loading,
  onAskAboutMaterial,
  onAddCustomSubject,
  onRefreshData,
}: MaterialsPageProps) {
  const {showToast} = useToast();
  const [subject, setSubject] = useState<string>(profile.preferredSubjects[0] || 'General');
  const [showSubjectAdder, setShowSubjectAdder] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [materialToDelete, setMaterialToDelete] = useState<StudyMaterialRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [previewMaterial, setPreviewMaterial] = useState<StudyMaterialRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const subjectOptions = mergeSubjectOptions([
    ...profile.preferredSubjects,
    ...(subject ? [subject] : []),
  ]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const validateClientFile = (file: File): string | null => {
    if (file.size === 0) {
      return 'The selected file is empty.';
    }
    if (file.size > VALIDATION_LIMITS.maxUploadBytes) {
      return 'File is too large. Please choose a file under 5 MB.';
    }
    const lower = file.name.toLowerCase();
    const okExt =
      lower.endsWith('.pdf') ||
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp') ||
      lower.endsWith('.txt') ||
      lower.endsWith('.md');
    if (!okExt) {
      return 'Unsupported format. Please upload PDF, PNG, JPG, WEBP, TXT, or MD files.';
    }
    return null;
  };

  const uploadWithProgress = (file: File, token: string): Promise<{
    materialId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storageExt: string;
    subject: string;
    previewText: string;
    status: 'ready';
  }> => {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('subject', subject);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/materials/upload');
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const pct = Math.min(95, Math.round((event.loaded / event.total) * 100));
          setUploadProgress(pct);
        }
      };

      xhr.onload = () => {
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
        } catch {
          reject(new Error('Received an invalid response from the server during upload.'));
          return;
        }
        if (xhr.status >= 200 && xhr.status < 300 && typeof parsed.materialId === 'string') {
          setUploadProgress(100);
          resolve(
            parsed as {
              materialId: string;
              fileName: string;
              mimeType: string;
              sizeBytes: number;
              storageExt: string;
              subject: string;
              previewText: string;
              status: 'ready';
            },
          );
        } else {
          reject(
            new Error(
              typeof parsed.error === 'string'
                ? parsed.error
                : 'Upload failed. Please check the file and try again.',
            ),
          );
        }
      };

      xhr.onerror = () => {
        reject(new Error('Network error during upload. Please try again.'));
      };

      xhr.send(formData);
    });
  };

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    await runMaterialUpload(file);
  };

  const [lastFailedFile, setLastFailedFile] = useState<File | null>(null);

  const runMaterialUpload = async (file: File) => {
    setError(null);
    setSuccessMsg(null);
    setLastFailedFile(null);

    const validationError = validateClientFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setUploading(true);
    setUploadProgress(5);

    try {
      const token = await getIdToken();
      const uploaded = await uploadWithProgress(file, token);

      try {
        await setDoc(doc(db, 'users', profile.uid, 'materials', uploaded.materialId), {
          ownerId: profile.uid,
          fileName: uploaded.fileName.slice(0, 200),
          mimeType: uploaded.mimeType.slice(0, 100),
          sizeBytes: uploaded.sizeBytes,
          subject: uploaded.subject.slice(0, 60),
          storageExt: uploaded.storageExt.slice(0, 12),
          previewText: (uploaded.previewText || '').slice(0, 4000),
          status: 'ready',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Log real activity and award small learning reward
        const today = getDateKey();
        const nextStreak = computeNextStreak(profile.lastActiveDate, profile.streakDays);
        const nextLongest = Math.max(profile.longestStreak, nextStreak);

        await addDoc(collection(db, 'users', profile.uid, 'activities'), {
          ownerId: profile.uid,
          type: 'material_upload',
          title: `Uploaded ${uploaded.fileName}`.slice(0, VALIDATION_LIMITS.activityTitleMax),
          subject: uploaded.subject.slice(0, VALIDATION_LIMITS.subjectMax),
          topic: '',
          dateKey: today,
          xpEarned: 0,
          coinsEarned: 0,
          referenceId: uploaded.materialId,
          createdAt: serverTimestamp(),
        });

        await updateDoc(doc(db, 'users', profile.uid), {
          totalXp: profile.totalXp,
          coins: profile.coins,
          streakDays: nextStreak,
          longestStreak: nextLongest,
          lastActiveDate: today,
          updatedAt: serverTimestamp(),
        });

        setSuccessMsg(`"${uploaded.fileName}" uploaded! Open it in AI Tutor to earn +15 XP for an AI-assisted study session.`);
        showToast({
          key: `material-upload-${uploaded.materialId}`,
          variant: 'success',
          title: 'Study material uploaded',
          description: `"${uploaded.fileName}" is ready in your private library.`,
        });
        await onRefreshData();
      } catch (fsErr) {
        const msg = getFriendlyFirestoreMessage(fsErr);
        if (isNetworkOrOfflineError(fsErr)) {
          setError(msg);
        } else {
          try {
            handleFirestoreError(fsErr, OperationType.CREATE, `users/${profile.uid}/materials/${uploaded.materialId}`);
          } catch {
            setError(msg);
          }
        }
        showToast({
          key: 'material-upload-fs-error',
          variant: 'error',
          title: 'Could not save material metadata',
          description: msg,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setError(msg);
      setLastFailedFile(file);
      showToast({
        key: 'material-upload-error',
        variant: 'error',
        title: 'Upload failed',
        description: msg,
      });
    } finally {
      setUploading(false);
      setTimeout(() => setUploadProgress(0), 600);
    }
  };

  const handleOpenPreview = async (material: StudyMaterialRecord) => {
    setPreviewMaterial(material);
    setPreviewError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    if (material.mimeType.startsWith('text/')) {
      return;
    }

    setPreviewLoading(true);
    try {
      const token = await getIdToken();
      const response = await fetch(`/api/materials/${encodeURIComponent(material.id)}/file`, {
        headers: {Authorization: `Bearer ${token}`},
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {error?: string};
        setPreviewError(data.error || 'Could not open this study material.');
        return;
      }
      const blob = await response.blob();
      setPreviewUrl(URL.createObjectURL(blob));
    } catch {
      setPreviewError('Network error while loading this file preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const closePreview = () => {
    setPreviewMaterial(null);
    setPreviewError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!materialToDelete) return;
    setDeleting(true);
    setError(null);
    try {
      const token = await getIdToken();
      const deleteRes = await fetch(`/api/materials/${encodeURIComponent(materialToDelete.id)}`, {
        method: 'DELETE',
        headers: {Authorization: `Bearer ${token}`},
      });
      if (!deleteRes.ok && deleteRes.status !== 404) {
        const data = (await deleteRes.json().catch(() => ({}))) as {error?: string};
        throw new Error(data.error || 'Could not delete the uploaded file from the server.');
      }
      await deleteDoc(doc(db, 'users', profile.uid, 'materials', materialToDelete.id));
      const removedName = materialToDelete.fileName;
      setSuccessMsg(`Removed "${removedName}".`);
      showToast({
        key: `material-deleted-${materialToDelete.id}`,
        variant: 'info',
        title: 'Study material removed',
        description: `"${removedName}" was permanently deleted.`,
      });
      setMaterialToDelete(null);
      await onRefreshData();
    } catch (err) {
      const msg = err instanceof Error && !('code' in err) ? err.message : getFriendlyFirestoreMessage(err);
      setError(msg);
      showToast({
        key: 'material-delete-error',
        variant: 'error',
        title: 'Could not remove material',
        description: msg,
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Upload Card */}
      <RetroCard tone="butter" className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-[#1E1D1B]">
              Upload Private Study Material
            </h2>
            <p className="text-xs leading-relaxed text-[#45413B]">
              Supported formats: PDF, PNG, JPG, WEBP, TXT, and MD (max 5 MB per file). Files remain private to your account.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="upload-subject" className="block text-xs font-extrabold text-[#1E1D1B]">
                  Subject
                </label>
                <button
                  type="button"
                  onClick={() => setShowSubjectAdder((prev) => !prev)}
                  className="cursor-pointer text-[11px] font-extrabold text-[#B45309] hover:underline"
                >
                  {showSubjectAdder ? 'Close' : '+ New subject'}
                </button>
              </div>
              <select
                id="upload-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                disabled={uploading}
                className={INPUT_CLASS}
              >
                {subjectOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_EXTENSIONS}
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
              disabled={uploading}
            />

            <RetroButton
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              {uploading ? 'Uploading...' : 'Choose File'}
            </RetroButton>
          </div>
        </div>

        {showSubjectAdder ? (
          <div className="mt-3 rounded-xl border-[1.5px] border-dashed border-[#D6BA73] bg-white p-3">
            <CustomSubjectAdder
              compact
              existingSubjects={profile.preferredSubjects}
              onAdd={async (newSubject) => {
                const res = await onAddCustomSubject(newSubject);
                if (res.ok) {
                  setSubject(newSubject);
                  setShowSubjectAdder(false);
                }
                return res;
              }}
            />
          </div>
        ) : null}

        {uploading ? (
          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-xs font-bold text-[#1E1D1B]">
              <span>Uploading and validating file...</span>
              <span className="tabular-nums">{uploadProgress}%</span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full border-[1.5px] border-[#1E1D1B] bg-white">
              <div
                className="h-full rounded-full bg-[#D97706] transition-all duration-150"
                style={{width: `${uploadProgress}%`}}
              />
            </div>
          </div>
        ) : null}
      </RetroCard>

      {error ? (
        <div className="space-y-2">
          <ErrorBanner message={error} onDismiss={() => {setError(null); setLastFailedFile(null);}} />
          {lastFailedFile ? (
            <RetroButton
              variant="secondary"
              size="sm"
              disabled={uploading}
              onClick={() => void runMaterialUpload(lastFailedFile)}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Retry upload ({lastFailedFile.name})
            </RetroButton>
          ) : null}
        </div>
      ) : null}
      {successMsg ? (
        <div className="rounded-xl border-[1.5px] border-[#166534] bg-[#DCF4E3] px-4 py-3 text-sm font-bold text-[#14532D]">
          {successMsg}
        </div>
      ) : null}

      {/* Materials Library */}
      {loading ? (
        <LoadingSpinner label="Loading your study materials..." className="py-12" />
      ) : materials.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="No study materials yet"
          description="Upload your class notes, PDF worksheets, or textbook photos here. Once uploaded, you can open them anytime or ask the AI Tutor questions directly about them."
          action={
            <RetroButton size="sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              Upload first document
            </RetroButton>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {materials.map((mat) => {
            const isImage = mat.mimeType.startsWith('image/');
            return (
              <RetroCard key={mat.id} tone="white" className="flex flex-col justify-between p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#DCEEFF] text-[#1D4ED8]">
                    {isImage ? (
                      <FileImage className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-display text-base font-semibold text-[#1E1D1B]">
                      {mat.fileName}
                    </h3>
                    <p className="mt-0.5 text-xs font-semibold text-[#5C5851] tabular-nums">
                      {mat.subject} · {formatBytes(mat.sizeBytes)} ·{' '}
                      {formatShortDate(toDateOrNull(mat.createdAt))}
                    </p>
                    <p className="mt-1 text-[11px] font-bold text-[#15803D]">
                      {mat.status === 'ready' ? 'Ready for AI Tutor' : 'Needs re-upload'}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-dashed border-[#C8C2B7] pt-3">
                  <RetroButton
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleOpenPreview(mat)}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Open
                  </RetroButton>
                  <RetroButton
                    size="sm"
                    onClick={() => onAskAboutMaterial(mat.id)}
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    Ask AI Tutor
                  </RetroButton>
                  <RetroButton
                    variant="danger"
                    size="sm"
                    className="ml-auto"
                    onClick={() => setMaterialToDelete(mat)}
                    aria-label={`Delete ${mat.fileName}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </RetroButton>
                </div>
              </RetroCard>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      {previewMaterial ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1D1B]/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={closePreview}
        >
          <RetroCard
            tone="white"
            className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate font-display text-lg font-semibold text-[#1E1D1B]">
                  {previewMaterial.fileName}
                </h3>
                <p className="text-xs text-[#5C5851] tabular-nums">
                  {previewMaterial.subject} · {formatBytes(previewMaterial.sizeBytes)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <RetroButton
                  size="sm"
                  onClick={() => {
                    const id = previewMaterial.id;
                    closePreview();
                    onAskAboutMaterial(id);
                  }}
                >
                  Ask AI Tutor
                </RetroButton>
                <button
                  type="button"
                  onClick={closePreview}
                  aria-label="Close preview"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-[#5C5851] hover:bg-white hover:text-[#1E1D1B]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#FAF8F4] p-4">
              {previewLoading ? (
                <LoadingSpinner label="Loading file preview..." className="py-16" />
              ) : previewError ? (
                <ErrorBanner message={previewError} />
              ) : previewMaterial.mimeType.startsWith('text/') ? (
                <pre className="whitespace-pre-wrap rounded-xl border-[1.5px] border-[#1E1D1B] bg-white p-4 font-mono text-xs leading-relaxed text-[#1E1D1B]">
                  {previewMaterial.previewText || 'No text preview available.'}
                </pre>
              ) : previewUrl && previewMaterial.mimeType.startsWith('image/') ? (
                <img
                  src={previewUrl}
                  alt={previewMaterial.fileName}
                  onError={() =>
                    setPreviewError(
                      `The browser could not decode "${previewMaterial.fileName}". The image may be corrupted or incomplete — please re-upload it.`,
                    )
                  }
                  className="mx-auto max-h-[65vh] rounded-xl border-[1.5px] border-[#1E1D1B] bg-white object-contain"
                />
              ) : previewUrl && previewMaterial.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewMaterial.fileName}
                  src={previewUrl}
                  className="h-[65vh] w-full rounded-xl border-[1.5px] border-[#1E1D1B] bg-white"
                />
              ) : (
                <p className="py-12 text-center text-sm text-[#5C5851]">
                  Preview is unavailable for this file. You can still ask the AI Tutor questions about it.
                </p>
              )}
            </div>
          </RetroCard>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(materialToDelete)}
        title="Remove study material?"
        description={
          materialToDelete
            ? `"${materialToDelete.fileName}" will be permanently removed from your private library.`
            : ''
        }
        confirmLabel="Remove"
        danger
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setMaterialToDelete(null)}
      />
    </div>
  );
}
