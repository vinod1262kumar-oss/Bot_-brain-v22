import {useRef, useState} from 'react';
import {Download} from 'lucide-react';
import {RetroButton} from '@/src/components/ui/Primitives';
import type {VisualExplorationCard, VisualSceneTheme} from '@/src/lib/types';

interface VisualPosterProps {
  card: VisualExplorationCard;
  subject: string;
}

const VALID_THEMES: VisualSceneTheme[] = [
  'space',
  'nature',
  'physics',
  'biology',
  'chemistry',
  'earth',
  'tech',
  'math',
  'history',
  'general',
];

function inferTheme(card: VisualExplorationCard, subject: string): VisualSceneTheme {
  const candidate = (card.sceneTheme || '').toLowerCase() as VisualSceneTheme;
  if (VALID_THEMES.includes(candidate)) return candidate;
  const hay = `${subject} ${card.title} ${card.summary}`.toLowerCase();
  if (/space|planet|star|black hole|galaxy|moon|orbit|astronomy|rocket/.test(hay)) return 'space';
  if (/plant|photosynthesis|leaf|forest|animal|nature|rainbow|rain|flower|tree/.test(hay)) return 'nature';
  if (/atom|molecule|chemical|reaction|acid|element|chemistry/.test(hay)) return 'chemistry';
  if (/cell|dna|blood|heart|body|biology|brain|microbe/.test(hay)) return 'biology';
  if (/volcano|earth|quake|ocean|weather|climate|rock|mountain|geography/.test(hay)) return 'earth';
  if (/computer|code|robot|ai|circuit|internet|tech|software/.test(hay)) return 'tech';
  if (/fraction|equation|triangle|angle|algebra|geometry|math|number/.test(hay)) return 'math';
  if (/history|ancient|empire|war|century|king|civilization/.test(hay)) return 'history';
  if (/force|energy|gravity|airplane|flight|light|wave|magnet|electric|physics/.test(hay)) return 'physics';
  return 'general';
}

const THEME_PALETTES: Record<
  VisualSceneTheme,
  {bg: string; band: string; accent: string; accent2: string; badgeBg: string}
> = {
  space: {bg: '#DCEEFF', band: '#C6DFFF', accent: '#F5B726', accent2: '#FFE194', badgeBg: '#FFF4D6'},
  nature: {bg: '#DCF4E3', band: '#C3EAD0', accent: '#F5B726', accent2: '#93C5FD', badgeBg: '#FFF4D6'},
  physics: {bg: '#FFEBD6', band: '#FBD9B8', accent: '#D97706', accent2: '#93C5FD', badgeBg: '#FFFFFF'},
  biology: {bg: '#DCF4E3', band: '#BFE8CC', accent: '#FB923C', accent2: '#FCA5A5', badgeBg: '#FFFFFF'},
  chemistry: {bg: '#FFE194', band: '#F8CE6E', accent: '#93C5FD', accent2: '#FCA5A5', badgeBg: '#FFFFFF'},
  earth: {bg: '#FCECC2', band: '#F4DC9E', accent: '#FB923C', accent2: '#86EFAC', badgeBg: '#FFFFFF'},
  tech: {bg: '#DCEEFF', band: '#C2E0FF', accent: '#F5B726', accent2: '#86EFAC', badgeBg: '#FFFFFF'},
  math: {bg: '#FFD2D5', band: '#FABAC0', accent: '#FFE194', accent2: '#93C5FD', badgeBg: '#FFFFFF'},
  history: {bg: '#FCECC2', band: '#F2DDA8', accent: '#FB923C', accent2: '#FCA5A5', badgeBg: '#FFFFFF'},
  general: {bg: '#FFF4D6', band: '#FCE5A8', accent: '#D97706', accent2: '#93C5FD', badgeBg: '#FFFFFF'},
};

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = next;
    }
  }
  if (current) {
    const leftover = words.slice(lines.join(' ').split(/\s+/).filter(Boolean).length).join(' ');
    const last = leftover.length > maxChars ? `${leftover.slice(0, maxChars - 1)}…` : leftover;
    lines.push(last);
  }
  return lines.slice(0, maxLines);
}

function renderSceneArtwork(theme: VisualSceneTheme, accent: string, accent2: string) {
  switch (theme) {
    case 'space':
      return (
        <g>
          {/* Orbit rings & ringed planet */}
          <ellipse cx="775" cy="185" rx="115" ry="34" transform="rotate(-16 775 185)" fill="none" stroke="#1E1D1B" strokeWidth="3" strokeDasharray="8 6" />
          <circle cx="775" cy="185" r="56" fill={accent} stroke="#1E1D1B" strokeWidth="3.5" />
          <path d="M726 172 Q775 198 824 172" fill="none" stroke="#1E1D1B" strokeWidth="2.5" opacity="0.35" />
          <circle cx="660" cy="112" r="18" fill={accent2} stroke="#1E1D1B" strokeWidth="3" />
          <circle cx="880" cy="118" r="10" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="2.5" />
          <path d="M625 225 l6 12 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2z" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="892" cy="245" r="6" fill={accent} stroke="#1E1D1B" strokeWidth="2" />
        </g>
      );
    case 'nature':
      return (
        <g>
          {/* Rainbow arc + sun + leaves */}
          <path d="M640 250 A120 120 0 0 1 880 250" fill="none" stroke="#FCA5A5" strokeWidth="14" />
          <path d="M654 250 A106 106 0 0 1 866 250" fill="none" stroke="#FFE194" strokeWidth="14" />
          <path d="M668 250 A92 92 0 0 1 852 250" fill="none" stroke="#86EFAC" strokeWidth="14" />
          <path d="M682 250 A78 78 0 0 1 838 250" fill="none" stroke="#93C5FD" strokeWidth="14" />
          <path d="M640 250 A120 120 0 0 1 880 250" fill="none" stroke="#1E1D1B" strokeWidth="3" />
          <circle cx="655" cy="115" r="32" fill={accent} stroke="#1E1D1B" strokeWidth="3" />
          <path d="M845 245 C845 200 885 180 905 180 C905 215 880 245 845 245 Z" fill="#86EFAC" stroke="#1E1D1B" strokeWidth="3" />
          <rect x="615" y="238" width="290" height="22" rx="11" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="3" />
        </g>
      );
    case 'physics':
      return (
        <g>
          {/* Stylized plane & airflow streamlines */}
          <path d="M625 140 Q725 110 895 145" fill="none" stroke="#1E1D1B" strokeWidth="2.5" strokeDasharray="7 6" />
          <path d="M625 190 Q745 160 900 190" fill="none" stroke={accent2} strokeWidth="5" strokeLinecap="round" />
          <path d="M635 235 Q745 220 895 232" fill="none" stroke="#1E1D1B" strokeWidth="2.5" strokeDasharray="7 6" />
          <g transform="translate(710 142) rotate(-8)">
            <path d="M0 32 L135 20 Q158 22 152 34 L12 46 Z" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="3" strokeLinejoin="round" />
            <path d="M46 28 L86 0 L102 2 L76 26 Z" fill={accent} stroke="#1E1D1B" strokeWidth="3" strokeLinejoin="round" />
            <path d="M10 34 L-4 12 L10 12 L24 31 Z" fill={accent2} stroke="#1E1D1B" strokeWidth="3" strokeLinejoin="round" />
            <circle cx="96" cy="30" r="4" fill="#1E1D1B" />
            <circle cx="114" cy="29" r="4" fill="#1E1D1B" />
          </g>
        </g>
      );
    case 'chemistry':
      return (
        <g>
          {/* Atom orbits & flask */}
          <ellipse cx="770" cy="180" rx="95" ry="34" fill="none" stroke="#1E1D1B" strokeWidth="3" />
          <ellipse cx="770" cy="180" rx="95" ry="34" transform="rotate(60 770 180)" fill="none" stroke="#1E1D1B" strokeWidth="3" />
          <ellipse cx="770" cy="180" rx="95" ry="34" transform="rotate(120 770 180)" fill="none" stroke="#1E1D1B" strokeWidth="3" />
          <circle cx="770" cy="180" r="22" fill={accent2} stroke="#1E1D1B" strokeWidth="3" />
          <circle cx="865" cy="180" r="10" fill={accent} stroke="#1E1D1B" strokeWidth="2.5" />
          <circle cx="722" cy="98" r="10" fill="#86EFAC" stroke="#1E1D1B" strokeWidth="2.5" />
          <circle cx="722" cy="262" r="10" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="2.5" />
        </g>
      );
    case 'biology':
      return (
        <g>
          {/* Stylized cell & organelles */}
          <circle cx="770" cy="182" r="88" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="3.5" />
          <circle cx="770" cy="182" r="76" fill="#EEFBF2" stroke="#86EFAC" strokeWidth="3" strokeDasharray="8 6" />
          <circle cx="755" cy="176" r="28" fill={accent2} stroke="#1E1D1B" strokeWidth="3" />
          <circle cx="755" cy="176" r="10" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="2.5" />
          <rect x="795" y="135" width="38" height="20" rx="10" transform="rotate(28 814 145)" fill={accent} stroke="#1E1D1B" strokeWidth="2.5" />
          <rect x="780" y="210" width="42" height="18" rx="9" transform="rotate(-18 801 219)" fill="#93C5FD" stroke="#1E1D1B" strokeWidth="2.5" />
          <circle cx="712" cy="222" r="10" fill="#FFE194" stroke="#1E1D1B" strokeWidth="2.5" />
        </g>
      );
    case 'earth':
      return (
        <g>
          {/* Volcano / mountain & globe */}
          <path d="M635 256 L720 132 L780 132 L865 256 Z" fill="#C49A6C" stroke="#1E1D1B" strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M720 132 Q750 156 780 132 L795 162 Q750 178 705 162 Z" fill="#FB923C" stroke="#1E1D1B" strokeWidth="3" />
          <circle cx="745" cy="96" r="20" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="3" />
          <circle cx="775" cy="84" r="24" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="3" />
          <circle cx="812" cy="98" r="16" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="3" />
          <circle cx="655" cy="128" r="18" fill={accent2} stroke="#1E1D1B" strokeWidth="3" />
        </g>
      );
    case 'math':
      return (
        <g>
          <polygon points="710,248 790,104 870,248" fill={accent} stroke="#1E1D1B" strokeWidth="3.5" strokeLinejoin="round" />
          <circle cx="705" cy="145" r="34" fill={accent2} stroke="#1E1D1B" strokeWidth="3" />
          <rect x="815" y="108" width="52" height="52" rx="10" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="3" />
          <text x="841" y="143" textAnchor="middle" fontFamily="Fredoka, sans-serif" fontSize="28" fontWeight="700" fill="#1E1D1B">π</text>
          <text x="705" y="155" textAnchor="middle" fontFamily="Fredoka, sans-serif" fontSize="26" fontWeight="700" fill="#1E1D1B">+</text>
        </g>
      );
    case 'tech':
      return (
        <g>
          <rect x="702" y="114" width="136" height="132" rx="22" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="3.5" />
          <rect x="728" y="140" width="84" height="80" rx="14" fill={accent} stroke="#1E1D1B" strokeWidth="3" />
          <circle cx="754" cy="176" r="7" fill="#1E1D1B" />
          <circle cx="786" cy="176" r="7" fill="#1E1D1B" />
          <path d="M754 196 Q770 208 786 196" fill="none" stroke="#1E1D1B" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="665" y1="150" x2="702" y2="150" stroke="#1E1D1B" strokeWidth="3.5" />
          <line x1="665" y1="205" x2="702" y2="205" stroke="#1E1D1B" strokeWidth="3.5" />
          <line x1="838" y1="150" x2="875" y2="150" stroke="#1E1D1B" strokeWidth="3.5" />
          <line x1="838" y1="205" x2="875" y2="205" stroke="#1E1D1B" strokeWidth="3.5" />
          <circle cx="659" cy="150" r="8" fill={accent2} stroke="#1E1D1B" strokeWidth="2.5" />
          <circle cx="881" cy="205" r="8" fill="#86EFAC" stroke="#1E1D1B" strokeWidth="2.5" />
        </g>
      );
    case 'history':
      return (
        <g>
          {/* Classic scroll & column emblem */}
          <rect x="690" y="108" width="160" height="145" rx="16" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="3.5" />
          <rect x="674" y="100" width="192" height="24" rx="12" fill={accent} stroke="#1E1D1B" strokeWidth="3" />
          <rect x="674" y="236" width="192" height="24" rx="12" fill={accent} stroke="#1E1D1B" strokeWidth="3" />
          <line x1="720" y1="150" x2="820" y2="150" stroke="#1E1D1B" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="720" y1="178" x2="820" y2="178" stroke="#1E1D1B" strokeWidth="3" strokeLinecap="round" opacity="0.55" />
          <line x1="720" y1="204" x2="795" y2="204" stroke="#1E1D1B" strokeWidth="3" strokeLinecap="round" opacity="0.55" />
        </g>
      );
    default:
      return (
        <g>
          {/* Classic lightbulb & sparkles */}
          <circle cx="770" cy="156" r="56" fill={accent} stroke="#1E1D1B" strokeWidth="3.5" />
          <rect x="742" y="206" width="56" height="38" rx="10" fill="#FFFFFF" stroke="#1E1D1B" strokeWidth="3.5" />
          <line x1="744" y1="224" x2="796" y2="224" stroke="#1E1D1B" strokeWidth="3" />
          <path d="M770 68 v16 M688 156 h16 M836 156 h16 M712 98 l12 12 M828 98 l-12 12" stroke="#1E1D1B" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="755" cy="142" r="10" fill="#FFFFFF" opacity="0.7" />
        </g>
      );
  }
}

export function VisualPoster({card, subject}: VisualPosterProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [downloading, setDownloading] = useState(false);

  const theme = inferTheme(card, subject);
  const palette = THEME_PALETTES[theme];
  const titleLines = wrapText(card.title, 26, 2);
  const takeawayLines = wrapText(card.keyTakeaway || card.summary, 44, 2);
  const nodes = (card.diagramNodes || []).slice(0, 4);

  const handleDownloadPng = () => {
    const svg = svgRef.current;
    if (!svg || downloading) return;
    setDownloading(true);
    try {
      const serializer = new XMLSerializer();
      const source = serializer.serializeToString(svg);
      const svgBlob = new Blob([source], {type: 'image/svg+xml;charset=utf-8'});
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 1920;
        canvas.height = 960;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = palette.bg;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const pngUrl = canvas.toDataURL('image/png');
          const link = document.createElement('a');
          const safeSlug = card.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'visual';
          link.href = pngUrl;
          link.download = `bot-brain-${safeSlug}.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
        URL.revokeObjectURL(url);
        setDownloading(false);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        setDownloading(false);
      };
      img.src = url;
    } catch {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl border-[1.5px] border-[#1E1D1B] bg-white shadow-[0_4px_0_rgba(30,29,27,0.08)]">
        <svg
          ref={svgRef}
          viewBox="0 0 960 480"
          role="img"
          aria-label={`Illustrated visual learning poster for ${card.title}`}
          className="block h-auto w-full"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Background */}
          <rect x="0" y="0" width="960" height="480" fill={palette.bg} />
          <path d="M0 300 Q240 270 480 296 T960 286 L960 480 L0 480 Z" fill={palette.band} />
          <circle cx="88" cy="410" r="68" fill="#FFFFFF" opacity="0.28" />
          <circle cx="910" cy="42" r="54" fill="#FFFFFF" opacity="0.3" />

          {/* Subject badge */}
          <rect x="44" y="40" width={Math.max(120, Math.min(280, subject.length * 10 + 44))} height="34" rx="12" fill={palette.badgeBg} stroke="#1E1D1B" strokeWidth="2.5" />
          <text x="64" y="62" fontFamily="Nunito, system-ui, sans-serif" fontSize="14" fontWeight="800" fill="#B45309">
            {subject.toUpperCase().slice(0, 24)}
          </text>

          {/* Title */}
          {titleLines.map((line, idx) => (
            <text
              key={idx}
              x="44"
              y={128 + idx * 46}
              fontFamily="Fredoka, Nunito, system-ui, sans-serif"
              fontSize="40"
              fontWeight="700"
              fill="#1E1D1B"
            >
              {line}
            </text>
          ))}

          {/* Key takeaway */}
          {takeawayLines.map((line, idx) => (
            <text
              key={idx}
              x="44"
              y={128 + titleLines.length * 46 + 10 + idx * 24}
              fontFamily="Nunito, system-ui, sans-serif"
              fontSize="17"
              fontWeight="700"
              fill="#45413B"
            >
              {line}
            </text>
          ))}

          {/* Bespoke Theme Artwork */}
          {renderSceneArtwork(theme, palette.accent, palette.accent2)}

          {/* Bottom 4-step Visual Strip inside poster */}
          {nodes.map((node, idx) => {
            const boxX = 44 + idx * 222;
            const label = node.label.length > 18 ? `${node.label.slice(0, 17)}…` : node.label;
            const detailLines = wrapText(node.detail, 24, 2);
            const nodeColors = ['#FFFFFF', '#FFF8E6', '#FFFFFF', '#FFF8E6'];
            return (
              <g key={idx}>
                <rect x={boxX} y="328" width="204" height="106" rx="16" fill={nodeColors[idx % nodeColors.length]} stroke="#1E1D1B" strokeWidth="2.5" />
                <circle cx={boxX + 26} cy="354" r="13" fill="#FFE194" stroke="#1E1D1B" strokeWidth="2" />
                <text x={boxX + 26} y="359" textAnchor="middle" fontFamily="Fredoka, sans-serif" fontSize="13" fontWeight="700" fill="#1E1D1B">
                  {idx + 1}
                </text>
                <text x={boxX + 48} y="359" fontFamily="Fredoka, Nunito, system-ui, sans-serif" fontSize="15" fontWeight="700" fill="#1E1D1B">
                  {label}
                </text>
                {detailLines.map((line, lIdx) => (
                  <text key={lIdx} x={boxX + 16} y={388 + lIdx * 18} fontFamily="Nunito, system-ui, sans-serif" fontSize="12.5" fontWeight="700" fill="#45413B">
                    {line}
                  </text>
                ))}
                {idx < nodes.length - 1 ? (
                  <path d={`M${boxX + 206} 381 h12 m-5 -5 l5 5 -5 5`} fill="none" stroke="#1E1D1B" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                ) : null}
              </g>
            );
          })}

          {/* Subtle watermark */}
          <text x="916" y="460" textAnchor="end" fontFamily="Fredoka, Nunito, system-ui, sans-serif" fontSize="13" fontWeight="700" fill="#5C5851">
            Bot_ brain
          </text>
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-xs font-semibold text-[#5C5851]">
          Illustrated concept poster generated for {subject}
        </p>
        <RetroButton variant="secondary" size="sm" onClick={handleDownloadPng} disabled={downloading}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {downloading ? 'Saving PNG...' : 'Download Image (PNG)'}
        </RetroButton>
      </div>
    </div>
  );
}
