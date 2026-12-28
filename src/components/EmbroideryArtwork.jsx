import { memo } from 'react';

const LIGHT_THREADS = new Set(['#F5F5F2', '#E2E8F0', '#CBD5E1', '#D6D3D1', '#FFFFFF']);

function resolveColors(colors, onLightFabric) {
  if (!onLightFabric) return colors;
  return colors.map((hex, i) => {
    const upper = hex.toUpperCase();
    if (LIGHT_THREADS.has(upper)) {
      return i === 0 ? '#121316' : '#334155';
    }
    return hex;
  });
}

function renderFrame(frame, accent, stroke) {
  switch (frame) {
    case 'ring':
      return (
        <circle
          cx="50"
          cy="50"
          r="44"
          fill="none"
          stroke={accent}
          strokeWidth="2.2"
          strokeDasharray="4 2.5"
          opacity="0.88"
        />
      );
    case 'corner':
      return (
        <g fill="none" stroke={accent} strokeWidth="2.6" strokeLinecap="square" opacity="0.9">
          <path d="M10 22 V10 H22" />
          <path d="M78 10 H90 V22" />
          <path d="M10 78 V90 H22" />
          <path d="M78 90 H90 V78" />
        </g>
      );
    case 'badge':
      return (
        <rect
          x="7"
          y="7"
          width="86"
          height="86"
          rx="12"
          fill="none"
          stroke={stroke}
          strokeWidth="2.2"
          strokeDasharray="6 2.5"
          opacity="0.78"
        />
      );
    case 'stamp':
      return (
        <g fill="none" stroke={accent} strokeWidth="2" opacity="0.85">
          <rect x="8" y="8" width="84" height="84" rx="4" />
          <rect x="12.5" y="12.5" width="75" height="75" rx="2" strokeDasharray="3 3" />
        </g>
      );
    case 'bar':
      return (
        <g stroke={accent} strokeWidth="3" strokeLinecap="round" opacity="0.88">
          <line x1="16" y1="10" x2="84" y2="10" />
          <line x1="16" y1="90" x2="84" y2="90" />
        </g>
      );
    default:
      return null;
  }
}

function renderMotif(motif, [c1, c2, c3]) {
  switch (motif) {
    /* ---------- MINIMAL ---------- */
    case 'himalaya':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 72 L34 34 L48 53 L64 25 L88 72 Z" stroke={c1} strokeWidth="4" />
          <path d="M34 34 L39 45 L45 41" stroke={c2} strokeWidth="2.8" />
          <path d="M64 25 L57 42 L65 39 L72 46" stroke={c2} strokeWidth="3" />
          <path d="M14 79 H86" stroke={c2} strokeWidth="3.2" strokeDasharray="6 3" />
          <circle cx="28" cy="24" r="5" stroke={c3} strokeWidth="2.6" />
        </g>
      );
    case 'crane':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 56 L46 44 L78 24 L58 54 L84 62 L52 64 L36 78 L42 57 Z" stroke={c1} strokeWidth="3.4" />
          <path d="M46 44 L58 54" stroke={c2} strokeWidth="3" />
          <circle cx="72" cy="28" r="2.6" fill={c2} />
          <path d="M22 72 Q42 68 62 74" stroke={c3} strokeWidth="2.2" strokeDasharray="3 3" />
        </g>
      );
    case 'pagoda':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1="50" y1="14" x2="50" y2="25" stroke={c1} strokeWidth="3.2" />
          <path d="M34 34 Q50 24 66 34" stroke={c1} strokeWidth="3.6" />
          <path d="M26 50 Q50 38 74 50" stroke={c2} strokeWidth="3.8" />
          <path d="M18 67 Q50 53 82 67" stroke={c1} strokeWidth="4" />
          <rect x="37" y="34" width="26" height="10" stroke={c3} strokeWidth="2.6" />
          <rect x="31" y="50" width="38" height="12" stroke={c3} strokeWidth="2.6" />
          <rect x="26" y="67" width="48" height="14" stroke={c2} strokeWidth="3" />
          <line x1="50" y1="67" x2="50" y2="81" stroke={c1} strokeWidth="3" />
        </g>
      );
    case 'bonsai':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M46 72 C46 58 38 56 42 46 C46 38 58 38 56 29" stroke={c2} strokeWidth="4.4" />
          <path d="M43 52 L28 45" stroke={c2} strokeWidth="3.2" />
          <path d="M51 44 L68 41" stroke={c2} strokeWidth="3.2" />
          <ellipse cx="56" cy="26" rx="18" ry="8" fill={c1} opacity="0.22" stroke={c1} strokeWidth="3" />
          <ellipse cx="28" cy="42" rx="14" ry="7" fill={c1} opacity="0.22" stroke={c1} strokeWidth="3" />
          <ellipse cx="70" cy="40" rx="13" ry="6.5" fill={c1} opacity="0.22" stroke={c1} strokeWidth="3" />
          <path d="M28 73 H72 L66 84 H34 Z" stroke={c3} strokeWidth="3.4" />
        </g>
      );
    case 'lunar':
      return (
        <g strokeLinecap="round">
          <circle cx="22" cy="50" r="8" fill={c1} />
          <path d="M41 42 A8 8 0 1 1 41 58 A5.5 8 0 1 0 41 42 Z" fill={c2} />
          <circle cx="58" cy="50" r="8" fill="none" stroke={c1} strokeWidth="3" />
          <path d="M77 42 A8 8 0 1 0 77 58 A5.5 8 0 1 1 77 42 Z" fill={c2} />
          <line x1="14" y1="70" x2="86" y2="70" stroke={c3} strokeWidth="2.4" strokeDasharray="4 4" />
          <line x1="26" y1="30" x2="74" y2="30" stroke={c3} strokeWidth="2.4" strokeDasharray="4 4" />
        </g>
      );
    case 'knot':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M32 22 L68 58 L50 76 L22 48 L50 20 L78 48 L60 66 L32 38"
            stroke={c1}
            strokeWidth="4"
          />
          <path
            d="M68 22 L32 58 L50 76 L78 48"
            stroke={c2}
            strokeWidth="3.2"
          />
          <circle cx="50" cy="48" r="5" fill={c3} />
        </g>
      );

    /* ---------- ANIME ---------- */
    case 'oni':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path d="M24 34 L16 14 L34 26 Z" fill={c3} stroke={c2} strokeWidth="2.4" />
          <path d="M76 34 L84 14 L66 26 Z" fill={c3} stroke={c2} strokeWidth="2.4" />
          <path
            d="M24 34 Q50 22 76 34 L79 62 Q68 84 50 86 Q32 84 21 62 Z"
            fill={c1}
            fillOpacity="0.22"
            stroke={c1}
            strokeWidth="4"
          />
          <path d="M31 46 L45 52 L33 56 Z" fill={c3} />
          <path d="M69 46 L55 52 L67 56 Z" fill={c3} />
          <path d="M34 68 Q50 61 66 68 Q50 79 34 68 Z" fill="none" stroke={c2} strokeWidth="3.2" />
          <path d="M40 66 L43 74 M60 66 L57 74" stroke={c2} strokeWidth="3" />
        </g>
      );
    case 'koi':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M30 24 C56 18 76 36 68 58 C62 72 44 78 30 72 C42 66 48 56 44 45 C40 36 32 34 30 24 Z"
            fill={c1}
            fillOpacity="0.26"
            stroke={c1}
            strokeWidth="3.8"
          />
          <path d="M30 72 L18 82 L26 66 L16 60 Z" fill={c2} stroke={c2} strokeWidth="2.2" />
          <path d="M56 36 C68 32 76 38 78 44" stroke={c2} strokeWidth="3" />
          <circle cx="43" cy="30" r="2.8" fill={c2} />
          <path d="M18 32 Q36 12 64 16" stroke={c3} strokeWidth="2.6" strokeDasharray="5 3" />
          <path d="M38 86 Q66 86 82 64" stroke={c3} strokeWidth="2.6" strokeDasharray="5 3" />
        </g>
      );
    case 'kitsune':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 44 L18 16 L40 32 L50 29 L60 32 L82 16 L78 44 L66 74 L50 86 L34 74 Z" fill={c1} fillOpacity="0.16" stroke={c1} strokeWidth="3.6" />
          <path d="M26 24 L34 33 M74 24 L66 33" stroke={c2} strokeWidth="3.4" />
          <path d="M32 52 L45 56 L36 60 Z" fill={c2} />
          <path d="M68 52 L55 56 L64 60 Z" fill={c2} />
          <path d="M50 38 L50 68" stroke={c3} strokeWidth="2.6" strokeDasharray="4 3" />
          <path d="M42 71 Q50 77 58 71" fill="none" stroke={c2} strokeWidth="3" />
        </g>
      );
    case 'ramen':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 52 H80 C80 72 68 82 50 82 C32 82 20 72 20 52 Z" fill={c2} fillOpacity="0.22" stroke={c2} strokeWidth="3.8" />
          <path d="M26 62 H74" stroke={c3} strokeWidth="2.6" strokeDasharray="4 3" />
          <path d="M34 48 C34 36 42 36 42 26 M50 48 C50 34 58 34 58 22 M64 48 C64 38 70 38 70 28" stroke={c1} strokeWidth="3.2" />
          <line x1="30" y1="22" x2="84" y2="34" stroke={c3} strokeWidth="3.4" />
          <line x1="28" y1="29" x2="82" y2="39" stroke={c3} strokeWidth="3.4" />
        </g>
      );
    case 'katana':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 82 L78 22 L84 18 L80 28 L24 84 Z" fill={c1} fillOpacity="0.24" stroke={c1} strokeWidth="3.4" />
          <line x1="24" y1="64" x2="38" y2="78" stroke={c3} strokeWidth="4.2" />
          <circle cx="30" cy="30" r="6" fill={c2} />
          <circle cx="66" cy="64" r="5" fill={c2} />
          <circle cx="52" cy="24" r="3.5" fill={c2} />
          <circle cx="74" cy="48" r="3.5" fill={c2} />
        </g>
      );
    case 'mecha-eye':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 50 Q50 20 88 50 Q50 80 12 50 Z" stroke={c2} strokeWidth="3.8" />
          <circle cx="50" cy="50" r="15" stroke={c1} strokeWidth="3.6" fill={c1} fillOpacity="0.2" />
          <circle cx="50" cy="50" r="6" fill={c3} />
          <line x1="50" y1="18" x2="50" y2="28" stroke={c1} strokeWidth="3" />
          <line x1="50" y1="72" x2="50" y2="82" stroke={c1} strokeWidth="3" />
          <line x1="16" y1="50" x2="28" y2="50" stroke={c3} strokeWidth="2.8" />
          <line x1="72" y1="50" x2="84" y2="50" stroke={c3} strokeWidth="2.8" />
        </g>
      );

    /* ---------- STREET ---------- */
    case 'dragon':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M22 76 C14 54 34 52 46 60 C60 68 82 60 76 42 C72 28 50 32 42 22 C36 16 54 14 68 20"
            stroke={c1}
            strokeWidth="5.4"
          />
          <path
            d="M22 76 C14 54 34 52 46 60 C60 68 82 60 76 42"
            stroke={c2}
            strokeWidth="2.2"
            strokeDasharray="4 4"
          />
          <circle cx="64" cy="20" r="3.2" fill={c3} />
          <path d="M70 18 L82 14 M70 23 L84 24" stroke={c2} strokeWidth="2.8" />
        </g>
      );
    case 'melt-smile':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M20 48 A30 30 0 1 1 80 48 V64 C80 72 72 72 72 64 V58 C72 52 64 52 64 62 V76 C64 84 54 84 54 74 V64 C54 58 46 58 46 66 V72 C46 80 36 80 36 70 V60 C36 54 28 54 28 62 V66 C28 73 20 73 20 64 Z"
            fill={c1}
            fillOpacity="0.24"
            stroke={c1}
            strokeWidth="3.8"
          />
          <path d="M36 36 L44 44 M44 36 L36 44" stroke={c2} strokeWidth="3.4" />
          <path d="M56 36 L64 44 M64 36 L56 44" stroke={c2} strokeWidth="3.4" />
          <path d="M34 54 Q50 66 66 54" fill="none" stroke={c3} strokeWidth="3.4" />
        </g>
      );
    case 'bolt':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M56 12 L24 54 H48 L42 88 L76 44 H52 Z"
            fill={c1}
            fillOpacity="0.28"
            stroke={c2}
            strokeWidth="4"
          />
          <path d="M52 24 L34 48 H50 L46 74" fill="none" stroke={c3} strokeWidth="2.4" strokeDasharray="4 3" />
        </g>
      );
    case 'barbed-heart':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M50 80 C24 62 16 44 22 30 C28 18 44 20 50 32 C56 20 72 18 78 30 C84 44 76 62 50 80 Z"
            fill={c1}
            fillOpacity="0.24"
            stroke={c1}
            strokeWidth="4"
          />
          <path d="M12 56 L88 38" stroke={c2} strokeWidth="3.2" />
          <path d="M30 46 L36 56 M36 44 L30 58 M62 38 L68 48 M68 36 L62 50" stroke={c3} strokeWidth="2.6" />
        </g>
      );
    case 'web-star':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1="50" y1="12" x2="50" y2="88" stroke={c3} strokeWidth="2.2" />
          <line x1="12" y1="50" x2="88" y2="50" stroke={c3} strokeWidth="2.2" />
          <line x1="22" y1="22" x2="78" y2="78" stroke={c3} strokeWidth="2.2" />
          <line x1="78" y1="22" x2="22" y2="78" stroke={c3} strokeWidth="2.2" />
          <polygon points="50,18 59,41 82,50 59,59 50,82 41,59 18,50 41,41" fill={c2} fillOpacity="0.26" stroke={c1} strokeWidth="3.6" />
          <circle cx="50" cy="50" r="6" fill={c2} />
        </g>
      );
    case 'skate-deck':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x="36" y="12" width="28" height="76" rx="14" fill={c2} fillOpacity="0.2" stroke={c1} strokeWidth="3.8" />
          <line x1="36" y1="32" x2="64" y2="32" stroke={c2} strokeWidth="3" />
          <line x1="36" y1="68" x2="64" y2="68" stroke={c2} strokeWidth="3" />
          <circle cx="50" cy="50" r="8" stroke={c3} strokeWidth="3.2" />
          <circle cx="45" cy="24" r="1.8" fill={c1} />
          <circle cx="55" cy="24" r="1.8" fill={c1} />
          <circle cx="45" cy="76" r="1.8" fill={c1} />
          <circle cx="55" cy="76" r="1.8" fill={c1} />
        </g>
      );

    /* ---------- TYPOGRAPHY ---------- */
    case 'type-makeit':
      return (
        <g>
          <rect x="10" y="28" width="80" height="44" rx="4" fill={c2} fillOpacity="0.2" stroke={c2} strokeWidth="3.2" />
          <text x="50" y="57" textAnchor="middle" fill={c1} fontSize="22" fontWeight="800" fontFamily="Bricolage Grotesque, sans-serif" letterSpacing="-0.5">
            MakeIt
          </text>
          <line x1="18" y1="64" x2="82" y2="64" stroke={c3} strokeWidth="2.2" strokeDasharray="4 3" />
        </g>
      );
    case 'type-ktm':
      return (
        <g>
          <rect x="12" y="20" width="76" height="60" rx="6" fill="none" stroke={c1} strokeWidth="3.4" />
          <line x1="12" y1="54" x2="88" y2="54" stroke={c2} strokeWidth="2.6" />
          <text x="50" y="45" textAnchor="middle" fill={c1} fontSize="23" fontWeight="800" fontFamily="Bricolage Grotesque, sans-serif">
            KTM
          </text>
          <text x="50" y="71" textAnchor="middle" fill={c3} fontSize="14" fontWeight="700" fontFamily="Instrument Sans, sans-serif" letterSpacing="1.5">
            44600
          </text>
        </g>
      );
    case 'type-signal':
      return (
        <g>
          <text x="50" y="44" textAnchor="middle" fill={c1} fontSize="22" fontWeight="800" fontFamily="Bricolage Grotesque, sans-serif">
            ZERO
          </text>
          <text x="50" y="68" textAnchor="middle" fill={c2} fontSize="20" fontWeight="800" fontFamily="Bricolage Grotesque, sans-serif">
            SIGNAL
          </text>
          <line x1="16" y1="51" x2="84" y2="51" stroke={c3} strokeWidth="3.2" />
        </g>
      );
    case 'type-friday':
      return (
        <g>
          <circle cx="50" cy="50" r="38" fill={c3} fillOpacity="0.14" stroke={c1} strokeWidth="3.2" strokeDasharray="5 2.5" />
          <text x="50" y="45" textAnchor="middle" fill={c2} fontSize="13" fontWeight="700" fontFamily="Instrument Sans, sans-serif">
            STITCHED
          </text>
          <text x="50" y="64" textAnchor="middle" fill={c1} fontSize="19" fontWeight="800" fontFamily="Bricolage Grotesque, sans-serif">
            FRIDAY
          </text>
        </g>
      );
    case 'type-loading':
      return (
        <g>
          <text x="50" y="43" textAnchor="middle" fill={c2} fontSize="16" fontWeight="800" fontFamily="Bricolage Grotesque, sans-serif">
            99%
          </text>
          <rect x="16" y="51" width="68" height="14" rx="3" fill="none" stroke={c2} strokeWidth="2.8" />
          <rect x="20" y="55" width="54" height="6" rx="1.5" fill={c1} />
          <text x="50" y="79" textAnchor="middle" fill={c3} fontSize="10" fontWeight="700" fontFamily="Instrument Sans, sans-serif">
            STILL LOADING
          </text>
        </g>
      );
    case 'type-norush':
      return (
        <g>
          <path d="M16 32 H84 M16 68 H84" stroke={c1} strokeWidth="3" strokeLinecap="round" />
          <text x="50" y="57" textAnchor="middle" fill={c2} fontSize="18" fontWeight="800" fontFamily="Bricolage Grotesque, sans-serif">
            No Rush
          </text>
          <circle cx="50" cy="21" r="4" fill={c3} />
          <circle cx="50" cy="79" r="4" fill={c3} />
        </g>
      );

    /* ---------- RETRO ---------- */
    case 'cassette':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x="12" y="24" width="76" height="52" rx="6" fill={c3} fillOpacity="0.16" stroke={c2} strokeWidth="3.6" />
          <rect x="22" y="33" width="56" height="24" rx="3" stroke={c1} strokeWidth="2.8" />
          <circle cx="37" cy="45" r="6.5" stroke={c2} strokeWidth="3" />
          <circle cx="63" cy="45" r="6.5" stroke={c2} strokeWidth="3" />
          <path d="M28 76 L34 65 H66 L72 76" stroke={c1} strokeWidth="3" />
        </g>
      );
    case 'retro-sun':
      return (
        <g strokeLinecap="round">
          <path d="M22 56 A28 28 0 0 1 78 56 Z" fill={c2} fillOpacity="0.34" stroke={c1} strokeWidth="3.6" />
          <line x1="16" y1="62" x2="84" y2="62" stroke={c1} strokeWidth="3.4" />
          <line x1="22" y1="70" x2="78" y2="70" stroke={c2} strokeWidth="3.2" />
          <line x1="30" y1="78" x2="70" y2="78" stroke={c3} strokeWidth="3" />
        </g>
      );
    case 'pixel-heart':
      return (
        <g fill={c1} stroke={c2} strokeWidth="1.6">
          <rect x="26" y="26" width="12" height="12" />
          <rect x="38" y="26" width="12" height="12" />
          <rect x="52" y="26" width="12" height="12" />
          <rect x="64" y="26" width="12" height="12" />
          <rect x="18" y="38" width="66" height="14" />
          <rect x="26" y="52" width="50" height="12" />
          <rect x="36" y="64" width="30" height="12" />
          <rect x="46" y="76" width="10" height="10" fill={c3} />
        </g>
      );
    case 'crt-tv':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1="36" y1="16" x2="48" y2="28" stroke={c2} strokeWidth="3.2" />
          <line x1="64" y1="16" x2="52" y2="28" stroke={c2} strokeWidth="3.2" />
          <rect x="14" y="28" width="72" height="52" rx="10" fill={c3} fillOpacity="0.16" stroke={c2} strokeWidth="3.6" />
          <rect x="23" y="37" width="44" height="34" rx="5" stroke={c1} strokeWidth="3" />
          <circle cx="38" cy="50" r="2.6" fill={c1} />
          <circle cx="52" cy="50" r="2.6" fill={c1} />
          <path d="M36 60 Q45 66 54 60" stroke={c1} strokeWidth="2.8" />
          <circle cx="76" cy="44" r="3" fill={c1} />
          <circle cx="76" cy="56" r="3" fill={c2} />
        </g>
      );
    case 'vinyl':
      return (
        <g fill="none">
          <circle cx="50" cy="50" r="36" stroke={c1} strokeWidth="3.8" />
          <circle cx="50" cy="50" r="26" stroke={c1} strokeWidth="1.8" strokeDasharray="10 6" opacity="0.75" />
          <circle cx="50" cy="50" r="14" fill={c2} fillOpacity="0.88" stroke={c3} strokeWidth="2.6" />
          <circle cx="50" cy="50" r="4" fill="#141517" />
        </g>
      );
    case 'checker-flame':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M50 14 C64 28 74 42 72 60 C70 76 60 84 50 84 C36 84 26 74 28 56 C30 42 40 38 38 26 C44 30 48 22 50 14 Z"
            fill={c2}
            fillOpacity="0.28"
            stroke={c3}
            strokeWidth="3.8"
          />
          <rect x="38" y="54" width="12" height="12" fill={c1} />
          <rect x="50" y="66" width="12" height="12" fill={c1} />
          <rect x="50" y="54" width="12" height="12" fill={c2} />
          <rect x="38" y="66" width="12" height="12" fill={c2} />
        </g>
      );

    /* ---------- ABSTRACT ---------- */
    case 'globe':
      return (
        <g fill="none">
          <circle cx="50" cy="50" r="35" stroke={c2} strokeWidth="3.6" />
          <ellipse cx="50" cy="50" rx="18" ry="35" stroke={c1} strokeWidth="2.8" />
          <line x1="15" y1="50" x2="85" y2="50" stroke={c1} strokeWidth="2.8" />
          <path d="M21 32 Q50 40 79 32" stroke={c3} strokeWidth="2.4" />
          <path d="M21 68 Q50 60 79 68" stroke={c3} strokeWidth="2.4" />
        </g>
      );
    case 'contour-face':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M32 22 C44 16 68 18 68 40 C68 58 58 76 46 80 C34 84 26 70 30 56"
            stroke={c1}
            strokeWidth="3.6"
          />
          <path d="M52 24 L48 54 L60 54" stroke={c2} strokeWidth="3.4" />
          <circle cx="40" cy="40" r="3.4" fill={c1} />
          <circle cx="60" cy="40" r="3.4" fill={c1} />
          <path d="M40 66 Q50 72 60 65" stroke={c3} strokeWidth="3" />
        </g>
      );
    case 'spiral':
      return (
        <g fill="none" strokeLinecap="round">
          <path
            d="M50 50 C50 44 58 44 58 51 C58 60 44 62 41 52 C37 40 53 31 64 38 C76 46 72 68 56 74 C36 81 20 64 23 44 C26 24 48 14 68 22"
            stroke={c1}
            strokeWidth="4.4"
          />
          <path
            d="M50 50 C50 44 58 44 58 51 C58 60 44 62 41 52"
            stroke={c2}
            strokeWidth="2.4"
            strokeDasharray="3 3"
          />
        </g>
      );
    case 'butterfly':
      return (
        <g strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M50 46 C36 22 14 22 18 44 C20 56 36 56 48 52 C34 58 24 72 34 80 C44 86 50 70 50 56 Z"
            fill={c1}
            fillOpacity="0.28"
            stroke={c2}
            strokeWidth="3.2"
          />
          <path
            d="M50 46 C64 22 86 22 82 44 C80 56 64 56 52 52 C66 58 76 72 66 80 C56 86 50 70 50 56 Z"
            fill={c3}
            fillOpacity="0.28"
            stroke={c2}
            strokeWidth="3.2"
          />
          <line x1="50" y1="26" x2="50" y2="76" stroke={c2} strokeWidth="3.8" />
        </g>
      );
    case 'wave':
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M14 68 C22 40 42 22 64 28 C78 32 76 50 62 50 C52 50 50 40 58 38"
            stroke={c1}
            strokeWidth="4.8"
          />
          <path d="M16 78 C36 62 60 66 84 74" stroke={c2} strokeWidth="3.6" />
          <path d="M24 58 C38 42 54 44 68 58" stroke={c3} strokeWidth="2.8" strokeDasharray="5 3" />
        </g>
      );
    case 'prism':
    default:
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="50,14 84,78 16,78" fill={c2} fillOpacity="0.2" stroke={c1} strokeWidth="3.8" />
          <polygon points="50,30 68,68 32,68" stroke={c3} strokeWidth="3" />
          <line x1="50" y1="14" x2="50" y2="78" stroke={c2} strokeWidth="2.4" strokeDasharray="4 3" />
        </g>
      );
  }
}

function EmbroideryArtworkComponent({
  design,
  onLightFabric = false,
  className = 'w-full h-full',
  withRelief = true,
}) {
  if (!design) return null;

  // Production swap-in hook: render real embroidery PNG/SVG when assetUrl is supplied
  if (design.assetUrl) {
    return (
      <img
        src={design.assetUrl}
        alt={design.name}
        loading="lazy"
        decoding="async"
        className={`${className} object-contain ${withRelief ? 'embroidery-relief' : ''}`}
      />
    );
  }

  const palette = resolveColors(design.colors, onLightFabric);

  return (
    <svg
      viewBox="0 0 100 100"
      className={`${className} ${withRelief ? 'embroidery-relief' : ''}`}
      role="img"
      aria-label={`${design.name} embroidery design`}
    >
      {renderFrame(design.frame, palette[1], palette[0])}
      {renderMotif(design.motif, palette)}
    </svg>
  );
}

export const EmbroideryArtwork = memo(EmbroideryArtworkComponent);
