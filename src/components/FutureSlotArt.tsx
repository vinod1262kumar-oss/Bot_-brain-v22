import type {FutureSilhouetteKey} from '@/src/lib/characters';

interface FutureSlotArtProps {
  silhouetteKey: FutureSilhouetteKey;
  tintHex: string;
  accentHex: string;
}

export function FutureSlotArt({silhouetteKey, tintHex, accentHex}: FutureSlotArtProps) {
  const renderSilhouette = () => {
    switch (silhouetteKey) {
      case 'crested-archer':
        return (
          <g fill="#070E1C" stroke={accentHex} strokeWidth="1.4" strokeOpacity="0.65">
            <path d="M52 24 L60 12 L68 24 L74 34 Q60 40 46 34 Z" />
            <circle cx="60" cy="46" r="13" />
            <path d="M36 96 L44 64 L60 58 L76 64 L84 96 L78 134 L42 134 Z" />
            <path d="M88 30 Q108 75 88 126" fill="none" strokeWidth="2.4" />
            <line x1="88" y1="30" x2="88" y2="126" strokeWidth="1" />
          </g>
        );
      case 'twin-crown':
        return (
          <g fill="#070E1C" stroke={accentHex} strokeWidth="1.4" strokeOpacity="0.65">
            <path d="M40 36 L46 14 L56 29 L60 10 L64 29 L74 14 L80 36 Z" />
            <circle cx="60" cy="48" r="12" />
            <path d="M32 76 L60 62 L88 76 L82 134 L38 134 Z" />
            <path d="M32 76 L20 128 L38 134" fillOpacity="0.7" />
            <path d="M88 76 L100 128 L82 134" fillOpacity="0.7" />
          </g>
        );
      case 'lotus-sage':
        return (
          <g fill="#070E1C" stroke={accentHex} strokeWidth="1.4" strokeOpacity="0.65">
            <circle cx="60" cy="42" r="22" fill="none" strokeDasharray="3 4" />
            <path d="M52 34 Q60 14 68 34 Z" />
            <circle cx="60" cy="46" r="11" />
            <path d="M40 94 Q42 64 60 60 Q78 64 80 94 L94 128 L26 128 Z" />
            <path d="M34 128 Q60 112 86 128 Q60 142 34 128 Z" />
          </g>
        );
      case 'winged-guardian':
        return (
          <g fill="#070E1C" stroke={accentHex} strokeWidth="1.4" strokeOpacity="0.65">
            <path d="M46 68 L14 34 L20 68 L10 86 L40 94 Z" />
            <path d="M74 68 L106 34 L100 68 L110 86 L80 94 Z" />
            <circle cx="60" cy="46" r="12" />
            <path d="M42 66 L78 66 L74 134 L46 134 Z" />
            <polygon points="60,18 68,30 52,30" />
          </g>
        );
      case 'sun-halberd':
        return (
          <g fill="#070E1C" stroke={accentHex} strokeWidth="1.4" strokeOpacity="0.65">
            <circle cx="60" cy="46" r="24" fill="none" strokeWidth="1.2" />
            <circle cx="60" cy="46" r="12" />
            <path d="M38 66 L82 66 L78 134 L42 134 Z" />
            <line x1="94" y1="18" x2="94" y2="136" strokeWidth="2.4" />
            <path d="M94 16 L106 36 L94 52 L84 36 Z" />
          </g>
        );
      case 'moon-shield':
        return (
          <g fill="#070E1C" stroke={accentHex} strokeWidth="1.4" strokeOpacity="0.65">
            <path d="M60 16 A16 16 0 1 0 74 34 A12 12 0 1 1 60 16 Z" />
            <circle cx="60" cy="46" r="12" />
            <path d="M38 64 L82 64 L78 134 L42 134 Z" />
            <path d="M22 68 L50 62 L50 96 Q36 118 22 96 Z" />
          </g>
        );
      case 'storm-mace':
        return (
          <g fill="#070E1C" stroke={accentHex} strokeWidth="1.4" strokeOpacity="0.65">
            <path d="M50 30 L60 12 L70 30 Z" />
            <circle cx="60" cy="46" r="13" />
            <path d="M32 66 L88 66 L80 134 L40 134 Z" />
            <line x1="26" y1="40" x2="26" y2="128" strokeWidth="2.5" />
            <circle cx="26" cy="34" r="12" />
          </g>
        );
      case 'trident-sentinel':
        return (
          <g fill="#070E1C" stroke={accentHex} strokeWidth="1.4" strokeOpacity="0.65">
            <circle cx="60" cy="46" r="12" />
            <path d="M40 66 L80 66 L76 134 L44 134 Z" />
            <line x1="94" y1="20" x2="94" y2="134" strokeWidth="2.2" />
            <path d="M84 30 L84 44 L94 48 L104 44 L104 30" fill="none" strokeWidth="2.2" />
            <polygon points="94,14 98,26 90,26" />
          </g>
        );
      case 'serpent-helm':
        return (
          <g fill="#070E1C" stroke={accentHex} strokeWidth="1.4" strokeOpacity="0.65">
            <path d="M40 46 Q34 18 60 14 Q86 18 80 46 L72 56 L48 56 Z" />
            <path d="M46 34 Q60 24 74 34" fill="none" />
            <path d="M34 68 L86 68 L82 134 L38 134 Z" />
            <path d="M48 80 Q60 98 72 80" fill="none" />
          </g>
        );
      case 'astral-spear':
      default:
        return (
          <g fill="#070E1C" stroke={accentHex} strokeWidth="1.4" strokeOpacity="0.65">
            <polygon points="60,12 66,28 54,28" />
            <circle cx="60" cy="46" r="12" />
            <path d="M36 68 L60 60 L84 68 L74 134 L46 134 Z" />
            <line x1="22" y1="24" x2="98" y2="122" strokeWidth="1.8" strokeOpacity="0.55" />
            <circle cx="22" cy="24" r="4" fill={accentHex} fillOpacity="0.45" />
          </g>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 120 156"
      className="h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`fg-${silhouetteKey}`} cx="50%" cy="35%" r="65%">
          <stop offset="0%" stopColor={accentHex} stopOpacity="0.32" />
          <stop offset="65%" stopColor={tintHex} stopOpacity="0.95" />
          <stop offset="100%" stopColor="#050A16" stopOpacity="1" />
        </radialGradient>
      </defs>
      <rect width="120" height="156" fill={`url(#fg-${silhouetteKey})`} />
      {/* Subtle temple dais ring */}
      <ellipse cx="60" cy="134" rx="34" ry="8" fill="#050A16" stroke={accentHex} strokeOpacity="0.45" strokeWidth="1.2" />
      <ellipse cx="60" cy="134" rx="22" ry="4" fill="none" stroke={accentHex} strokeOpacity="0.3" strokeWidth="1" />
      {renderSilhouette()}
      {/* Subtle horizontal scan veil */}
      <rect width="120" height="156" fill="#050A16" fillOpacity="0.22" />
    </svg>
  );
}
