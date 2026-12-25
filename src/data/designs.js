/**
 * Centralized MakeIt Embroidery Vault (312 designs across 6 categories).
 *
 * Swapping in production embroidery assets:
 * Set `assetUrl` on any design entry (e.g. `/embroidery/MI-001.png` or a CDN URL).
 * The `EmbroideryArtwork` renderer automatically prefers `assetUrl` over the
 * built-in vector stitch artwork so real digitized embroidery previews can drop
 * in one by one or in bulk with zero component changes.
 */

export const DESIGN_CATEGORIES = [
  'All',
  'Studio examples',
  'Minimal',
  'Anime',
  'Street',
  'Typography',
  'Retro',
  'Abstract',
];

const FEATURED_SEEDS = [
  // MINIMAL (6 featured)
  {
    name: 'Himalayan Contour',
    category: 'Minimal',
    motif: 'himalaya',
    colors: ['#F5F5F2', '#1F4BFF', '#94A3B8'],
    stitchCount: 6800,
    tags: ['nepal', 'mountain', 'everest', 'linework', 'clean', 'photo'],
    assetUrl: '/embroidery/mi-001-himalaya.png',
  },
  {
    name: 'Single Line Crane',
    category: 'Minimal',
    motif: 'crane',
    colors: ['#F5F5F2', '#E11D48', '#CBD5E1'],
    stitchCount: 5400,
    tags: ['bird', 'origami', 'clean', 'zen'],
  },
  {
    name: 'Patan Spire',
    category: 'Minimal',
    motif: 'pagoda',
    colors: ['#F59E0B', '#F5F5F2', '#1F4BFF'],
    stitchCount: 7200,
    tags: ['kathmandu', 'nepal', 'temple', 'architecture'],
  },
  {
    name: 'Bonsai Silhouette',
    category: 'Minimal',
    motif: 'bonsai',
    colors: ['#34D399', '#D6D3D1', '#F5F5F2'],
    stitchCount: 6200,
    tags: ['tree', 'nature', 'botanical', 'calm'],
  },
  {
    name: 'Lunar Phase Stack',
    category: 'Minimal',
    motif: 'lunar',
    colors: ['#F5F5F2', '#60A5FA', '#94A3B8'],
    stitchCount: 4900,
    tags: ['moon', 'space', 'celestial', 'minimal'],
  },
  {
    name: 'Endless Knot',
    category: 'Minimal',
    motif: 'knot',
    colors: ['#FACC15', '#F5F5F2', '#FB7185'],
    stitchCount: 7600,
    tags: ['nepal', 'heritage', 'geometric', 'sacred'],
  },

  // ANIME (6 featured)
  {
    name: 'Chrome Oni',
    category: 'Anime',
    motif: 'oni',
    colors: ['#EF4444', '#F5F5F2', '#FACC15'],
    stitchCount: 15800,
    tags: ['mask', 'demon', 'japanese', 'tokyo', 'photo'],
    assetUrl: '/embroidery/mi-007-oni.png',
  },
  {
    name: 'Koi Drift',
    category: 'Anime',
    motif: 'koi',
    colors: ['#FB923C', '#F5F5F2', '#1F4BFF'],
    stitchCount: 14200,
    tags: ['fish', 'water', 'wave', 'japanese'],
  },
  {
    name: 'Cyber Kitsune',
    category: 'Anime',
    motif: 'kitsune',
    colors: ['#F5F5F2', '#EF4444', '#1F4BFF'],
    stitchCount: 14900,
    tags: ['fox', 'mask', 'spirit', 'mecha'],
  },
  {
    name: 'Midnight Ramen',
    category: 'Anime',
    motif: 'ramen',
    colors: ['#FBBF24', '#EF4444', '#F5F5F2'],
    stitchCount: 12400,
    tags: ['food', 'noodles', 'bowl', 'late night'],
  },
  {
    name: 'Katana Petal',
    category: 'Anime',
    motif: 'katana',
    colors: ['#E2E8F0', '#F472B6', '#1F4BFF'],
    stitchCount: 11800,
    tags: ['sword', 'sakura', 'blade', 'samurai'],
  },
  {
    name: 'Mecha Eye',
    category: 'Anime',
    motif: 'mecha-eye',
    colors: ['#38BDF8', '#F5F5F2', '#EF4444'],
    stitchCount: 13200,
    tags: ['cyberpunk', 'visor', 'robot', 'sci-fi'],
  },

  // STREET (6 featured)
  {
    name: 'Dragon Coil',
    category: 'Street',
    motif: 'dragon',
    colors: ['#10B981', '#FACC15', '#F5F5F2'],
    stitchCount: 17400,
    tags: ['serpent', 'bold', 'skate', 'graffiti', 'photo'],
    assetUrl: '/embroidery/mi-013-dragon.png',
  },
  {
    name: 'Acid Melt Smile',
    category: 'Street',
    motif: 'melt-smile',
    colors: ['#FACC15', '#1F4BFF', '#F5F5F2'],
    stitchCount: 10900,
    tags: ['smiley', 'drip', 'skate', 'underground'],
  },
  {
    name: 'High Voltage Bolt',
    category: 'Street',
    motif: 'bolt',
    colors: ['#3B82F6', '#FACC15', '#F5F5F2'],
    stitchCount: 8400,
    tags: ['lightning', 'electric', 'energy', 'punk'],
  },
  {
    name: 'Barbed Heart',
    category: 'Street',
    motif: 'barbed-heart',
    colors: ['#F43F5E', '#CBD5E1', '#F5F5F2'],
    stitchCount: 11600,
    tags: ['wire', 'y2k', 'grunge', 'love'],
  },
  {
    name: 'Webbed Star',
    category: 'Street',
    motif: 'web-star',
    colors: ['#F5F5F2', '#1F4BFF', '#94A3B8'],
    stitchCount: 10200,
    tags: ['spiderweb', 'y2k', 'chrome', 'star'],
  },
  {
    name: 'Kathmandu Skate Club',
    category: 'Street',
    motif: 'skate-deck',
    colors: ['#F5F5F2', '#EF4444', '#FACC15'],
    stitchCount: 12100,
    tags: ['nepal', 'ktm', 'skateboard', 'crew'],
  },

  // TYPOGRAPHY (6 featured)
  {
    name: 'MakeIt Stitch Mark',
    category: 'Typography',
    motif: 'type-makeit',
    colors: ['#F5F5F2', '#1F4BFF', '#94A3B8'],
    stitchCount: 9200,
    tags: ['brand', 'logo', 'wordmark', 'signature'],
  },
  {
    name: 'KTM 44600 Postal',
    category: 'Typography',
    motif: 'type-ktm',
    colors: ['#F5F5F2', '#EF4444', '#FACC15'],
    stitchCount: 8700,
    tags: ['kathmandu', 'nepal', 'zip', 'local', 'photo'],
    assetUrl: '/embroidery/mi-020-ktm-44600.png',
  },
  {
    name: 'Zero Signal',
    category: 'Typography',
    motif: 'type-signal',
    colors: ['#38BDF8', '#F5F5F2', '#1F4BFF'],
    stitchCount: 9600,
    tags: ['offline', 'genz', 'statement', 'bold'],
  },
  {
    name: 'Made on Friday',
    category: 'Typography',
    motif: 'type-friday',
    colors: ['#FACC15', '#F5F5F2', '#10B981'],
    stitchCount: 8900,
    tags: ['batch', 'weekend', 'drop', 'studio'],
  },
  {
    name: 'Still Loading 99%',
    category: 'Typography',
    motif: 'type-loading',
    colors: ['#A78BFA', '#F5F5F2', '#38BDF8'],
    stitchCount: 9100,
    tags: ['digital', 'humor', 'internet', 'clean'],
  },
  {
    name: 'No Rush Studio',
    category: 'Typography',
    motif: 'type-norush',
    colors: ['#FB923C', '#F5F5F2', '#FACC15'],
    stitchCount: 8300,
    tags: ['slow fashion', 'craft', 'heavyweight'],
  },

  // RETRO (6 featured)
  {
    name: '808 Mixtape Cassette',
    category: 'Retro',
    motif: 'cassette',
    colors: ['#F59E0B', '#F5F5F2', '#1F4BFF'],
    stitchCount: 13400,
    tags: ['music', 'tape', '90s', 'hiphop', 'photo'],
    assetUrl: '/embroidery/mi-025-cassette.png',
  },
  {
    name: 'Horizon Grid Sun',
    category: 'Retro',
    motif: 'retro-sun',
    colors: ['#FB7185', '#FACC15', '#38BDF8'],
    stitchCount: 12900,
    tags: ['synthwave', '80s', 'sunset', 'vapor'],
  },
  {
    name: 'Pixel Arcade Heart',
    category: 'Retro',
    motif: 'pixel-heart',
    colors: ['#EF4444', '#F5F5F2', '#F472B6'],
    stitchCount: 7900,
    tags: ['8bit', 'gaming', 'arcade', 'pixel'],
  },
  {
    name: 'CRT Static Smiley',
    category: 'Retro',
    motif: 'crt-tv',
    colors: ['#34D399', '#F5F5F2', '#1F4BFF'],
    stitchCount: 11800,
    tags: ['television', 'vhs', '90s', 'lofi'],
  },
  {
    name: 'Vinyl Groove 45',
    category: 'Retro',
    motif: 'vinyl',
    colors: ['#F5F5F2', '#EF4444', '#FACC15'],
    stitchCount: 10600,
    tags: ['record', 'music', 'dj', 'analog'],
  },
  {
    name: 'Checker Flag Flame',
    category: 'Retro',
    motif: 'checker-flame',
    colors: ['#F5F5F2', '#FB923C', '#EF4444'],
    stitchCount: 11400,
    tags: ['racing', 'motorsport', 'vintage', 'y2k'],
  },

  // ABSTRACT (6 featured)
  {
    name: 'Wireframe Globe',
    category: 'Abstract',
    motif: 'globe',
    colors: ['#38BDF8', '#F5F5F2', '#1F4BFF'],
    stitchCount: 10500,
    tags: ['world', 'grid', 'y2k', 'geometry'],
  },
  {
    name: 'Contour Face Study',
    category: 'Abstract',
    motif: 'contour-face',
    colors: ['#F5F5F2', '#FB923C', '#94A3B8'],
    stitchCount: 8600,
    tags: ['art', 'line', 'editorial', 'gallery'],
  },
  {
    name: 'Spiral Vortex',
    category: 'Abstract',
    motif: 'spiral',
    colors: ['#1F4BFF', '#F5F5F2', '#38BDF8'],
    stitchCount: 11200,
    tags: ['optical', 'hypnotic', 'curve', 'bold'],
  },
  {
    name: 'Chrome Butterfly',
    category: 'Abstract',
    motif: 'butterfly',
    colors: ['#C084FC', '#F5F5F2', '#38BDF8'],
    stitchCount: 13100,
    tags: ['wings', 'symmetry', 'y2k', 'iridescent', 'photo'],
    assetUrl: '/embroidery/mi-034-butterfly.png',
  },
  {
    name: 'Kinetic Wave Crest',
    category: 'Abstract',
    motif: 'wave',
    colors: ['#3B82F6', '#F5F5F2', '#60A5FA'],
    stitchCount: 12300,
    tags: ['ocean', 'flow', 'curve', 'movement'],
  },
  {
    name: 'Prism Fracture',
    category: 'Abstract',
    motif: 'prism',
    colors: ['#F5F5F2', '#F43F5E', '#FACC15'],
    stitchCount: 9800,
    tags: ['triangle', 'crystal', 'bauhaus', 'shapes'],
  },
];

// Curated studio thread palettes + edition prefixes to generate 312 distinct catalog entries
const EDITION_VARIANTS = [
  { suffix: 'Cobalt Edition', colors: ['#1F4BFF', '#F5F5F2', '#93C5FD'], frame: 'ring', stitchDelta: 900 },
  { suffix: 'Crimson Thread', colors: ['#EF4444', '#F5F5F2', '#FCA5A5'], frame: 'corner', stitchDelta: 650 },
  { suffix: 'Solar Gold', colors: ['#FACC15', '#F5F5F2', '#FB923C'], frame: 'badge', stitchDelta: 1100 },
  { suffix: 'Alpine Mint', colors: ['#10B981', '#F5F5F2', '#6EE7B7'], frame: 'stamp', stitchDelta: 800 },
  { suffix: 'Ultraviolet', colors: ['#8B5CF6', '#F5F5F2', '#38BDF8'], frame: 'bar', stitchDelta: 750 },
  { suffix: 'Monochrome Chalk', colors: ['#F5F5F2', '#94A3B8', '#CBD5E1'], frame: 'none', stitchDelta: -300 },
  { suffix: 'Ember Orange', colors: ['#F97316', '#FACC15', '#F5F5F2'], frame: 'ring', stitchDelta: 950 },
  { suffix: 'Electric Cyan', colors: ['#06B6D4', '#F5F5F2', '#1F4BFF'], frame: 'corner', stitchDelta: 600 },
];

const EXTRA_COLLECTIONS = [
  { prefix: 'Patan', colors: ['#F59E0B', '#EF4444', '#F5F5F2'], frame: 'badge' },
  { prefix: 'Thamel Night', colors: ['#38BDF8', '#F472B6', '#F5F5F2'], frame: 'ring' },
  { prefix: 'Pokhara Mist', colors: ['#34D399', '#93C5FD', '#F5F5F2'], frame: 'corner' },
  { prefix: 'Jhamsikhel', colors: ['#FB923C', '#F5F5F2', '#1F4BFF'], frame: 'stamp' },
];

function buildVault() {
  const list = [];
  let index = 1;

  const formatId = (num) => `MI-${String(num).padStart(3, '0')}`;

  // 1. Add all 36 signature handcrafted designs first (prioritizing the 6 real photo-stitch examples at the top of the catalog)
  for (const seed of FEATURED_SEEDS) {
    list.push({
      id: formatId(index),
      name: seed.name,
      category: seed.category,
      motif: seed.motif,
      colors: seed.colors,
      frame: 'none',
      stitchCount: seed.stitchCount,
      tags: seed.tags,
      featured: true,
      assetUrl: seed.assetUrl || null,
    });
    index += 1;
  }

  // Keep studio photo-stitch examples surfaced first while preserving stable IDs (MI-001..MI-036)
  list.sort((a, b) => Number(Boolean(b.assetUrl)) - Number(Boolean(a.assetUrl)));

  // 2. Add 7 distinct thread-edition variations for each of the 36 seeds (252 entries -> 288 total)
  for (let v = 0; v < 7; v += 1) {
    const edition = EDITION_VARIANTS[v];
    for (let s = 0; s < FEATURED_SEEDS.length; s += 1) {
      const seed = FEATURED_SEEDS[s];
      list.push({
        id: formatId(index),
        name: `${seed.name} (${edition.suffix})`,
        category: seed.category,
        motif: seed.motif,
        colors: edition.colors,
        frame: edition.frame,
        stitchCount: Math.max(4200, seed.stitchCount + edition.stitchDelta),
        tags: [...seed.tags, edition.suffix.toLowerCase()],
        featured: false,
        assetUrl: null,
      });
      index += 1;
    }
  }

  // 3. Add 24 Nepal-city studio special editions to reach 312 total designs (52 per category)
  for (let c = 0; c < EXTRA_COLLECTIONS.length; c += 1) {
    const col = EXTRA_COLLECTIONS[c];
    for (let k = 0; k < 6; k += 1) {
      // Pick 1 seed from each of the 6 categories
      const seed = FEATURED_SEEDS[k * 6 + (c % 6)];
      list.push({
        id: formatId(index),
        name: `${col.prefix} ${seed.name}`,
        category: seed.category,
        motif: seed.motif,
        colors: col.colors,
        frame: col.frame,
        stitchCount: seed.stitchCount + 1250,
        tags: [...seed.tags, col.prefix.toLowerCase(), 'nepal', 'limited'],
        featured: false,
        assetUrl: null,
      });
      index += 1;
    }
  }

  return list;
}

export const DESIGNS = buildVault();
export const DESIGN_COUNT = DESIGNS.length; // 312 designs

export function getDesignById(id) {
  return DESIGNS.find((d) => d.id === id) || DESIGNS[0];
}
