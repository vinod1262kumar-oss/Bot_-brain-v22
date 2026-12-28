export type AssetKind = 'model' | 'image';
export type AssetFormat = 'glb' | 'gltf' | 'png' | 'jpg' | 'webp';
export type AssetUploadStatus = 'ready' | 'error' | 'missing';
export type AssetValidationStatus = 'valid' | 'invalid' | 'pending';

export interface AssetTextureRef {
  uri: string;
  mimeType?: string;
  sizeBytes?: number;
  resolvedUrl?: string;
  embedded?: boolean;
  present: boolean;
}

export interface AssetValidationReport {
  format: AssetFormat | 'unknown';
  meshCount?: number;
  skinnedMeshCount?: number;
  boneCount?: number;
  materialCount?: number;
  animationNames?: string[];
  textureRefs?: AssetTextureRef[];
  bufferRefs?: Array<{uri: string; embedded?: boolean; present: boolean; sizeBytes?: number}>;
  width?: number;
  height?: number;
  hasAlpha?: boolean;
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  warnings?: string[];
  errors?: string[];
}

export interface AssetManifestEntry {
  assetId: string;
  characterId: string;
  kind: AssetKind;
  format: AssetFormat;
  source: 'builtin' | 'custom';
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256?: string;
  modelUrl?: string;
  previewImageUrl?: string;
  publicUrl?: string;
  textureRefs: string[];
  animationRefs: string[];
  companionFiles?: Array<{name: string; url: string; mimeType: string; sizeBytes: number}>;
  uploadStatus: AssetUploadStatus;
  validationStatus: AssetValidationStatus;
  validationDetails: string;
  validationReport?: AssetValidationReport;
  ownerId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BuiltinHeroAssetStatus {
  characterId: string;
  modelPath: string;
  modelUrl: string;
  modelStatus: AssetUploadStatus;
  modelValidationStatus: AssetValidationStatus;
  modelSizeBytes: number;
  modelDetails: string;
  animations: string[];
  previewImagePath: string;
  previewImageStatus: AssetUploadStatus;
  cardImagePath: string;
  cardImageStatus: AssetUploadStatus;
  artImagePath: string;
  artImageStatus: AssetUploadStatus;
  customModel?: AssetManifestEntry | null;
  customImage?: AssetManifestEntry | null;
}

export interface AssetManifestResponse {
  version: number;
  generatedAt: string;
  limits: {
    maxModelBytes: number;
    maxImageBytes: number;
    maxTextureDimension: number;
    maxBundleFiles: number;
  };
  builtinHeroes: BuiltinHeroAssetStatus[];
  customAssets: AssetManifestEntry[];
}
