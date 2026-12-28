/**
 * Curated MakeIt streetwear & football jersey collections.
 * Every piece uses a real machine-ready embroidery pack backed by
 * pyembroidery-validated .PES, .DST, .JEF, and .EXP files downloadable in /studio-admin.
 */

export const PREMADE_DROPS = [
  // --- Football Jerseys (4) ---
  {
    id: 'PM-J01',
    name: 'Pitch 01 Ryuu Kit',
    garmentId: 'jersey',
    colorId: 'black',
    defaultView: 'front',
    tag: 'Matchday',
    subtitle: 'Seoul Taegeuk crest on left chest with full-back Ryuu dragon',
    slotDesigns: {
      'left-chest': 'MI-KR-01',
      'center-chest': null,
      'back-print': 'MI-CN-01',
    },
  },
  {
    id: 'PM-J02',
    name: 'Chalk 02 Bushido Kit',
    garmentId: 'jersey',
    colorId: 'off-white',
    defaultView: 'front',
    tag: 'New kit',
    subtitle: 'Japanese Bushido brush crest paired with Baekho tiger back',
    slotDesigns: {
      'left-chest': 'MI-TY-01',
      'center-chest': null,
      'back-print': 'MI-KR-02',
    },
  },
  {
    id: 'PM-J03',
    name: 'Seoul 03 Bonghwang Kit',
    garmentId: 'jersey',
    colorId: 'charcoal',
    defaultView: 'front',
    tag: 'Limited',
    subtitle: 'Royal gold twin Bonghwang phoenix center crest on jacquard mesh',
    slotDesigns: {
      'left-chest': null,
      'center-chest': 'MI-KR-03',
      'back-print': null,
    },
  },
  {
    id: 'PM-J04',
    name: 'Tokyo 04 Wave Kit',
    garmentId: 'jersey',
    colorId: 'forest',
    defaultView: 'back',
    tag: 'Double-sided',
    subtitle: 'Tokyo street box crest with Great Wave Kanagawa full back',
    slotDesigns: {
      'left-chest': 'MI-TY-03',
      'center-chest': null,
      'back-print': 'MI-AN-11',
    },
  },

  // --- Heavyweight Hoodies (4) ---
  {
    id: 'PM-H01',
    name: 'Ryuu Dragon Heavy Hoodie',
    garmentId: 'hoodie',
    colorId: 'black',
    defaultView: 'back',
    tag: 'Bestseller',
    subtitle: 'Seoul Taegeuk left chest with full-back crimson dragon',
    slotDesigns: {
      'left-chest': 'MI-KR-01',
      'center-chest': null,
      'back-print': 'MI-CN-01',
    },
  },
  {
    id: 'PM-H02',
    name: 'Baekho White Tiger Hoodie',
    garmentId: 'hoodie',
    colorId: 'charcoal',
    defaultView: 'back',
    tag: 'Korean drop',
    subtitle: 'Korean royal seal left chest with Baekho white tiger back',
    slotDesigns: {
      'left-chest': 'MI-KR-06',
      'center-chest': null,
      'back-print': 'MI-KR-02',
    },
  },
  {
    id: 'PM-H03',
    name: 'Fenghuang Phoenix Hoodie',
    garmentId: 'hoodie',
    colorId: 'off-white',
    defaultView: 'front',
    tag: 'Chinese drop',
    subtitle: 'Oversized center-chest crimson and gold fire phoenix',
    slotDesigns: {
      'left-chest': null,
      'center-chest': 'MI-CN-03',
      'back-print': null,
    },
  },
  {
    id: 'PM-H04',
    name: 'Cyber Emerald Dragon Hoodie',
    garmentId: 'hoodie',
    colorId: 'forest',
    defaultView: 'back',
    tag: 'Anime drop',
    subtitle: 'Imperial banner crest chest with full-back cyber dragon',
    slotDesigns: {
      'left-chest': 'MI-CN-05',
      'center-chest': null,
      'back-print': 'MI-AN-01',
    },
  },

  // --- Oversized T-Shirts (4) ---
  {
    id: 'PM-T01',
    name: 'Shadow Panther Boxy Tee',
    garmentId: 'tshirt',
    colorId: 'black',
    defaultView: 'front',
    tag: 'Bestseller',
    subtitle: 'Korean shadow panther stitched across center chest',
    slotDesigns: {
      'left-chest': null,
      'center-chest': 'MI-KR-08',
      'back-print': null,
    },
  },
  {
    id: 'PM-T02',
    name: 'Ronin Katana Oversized Tee',
    garmentId: 'tshirt',
    colorId: 'off-white',
    defaultView: 'front',
    tag: 'Anime drop',
    subtitle: 'Crossed samurai katana blades over crimson rising sun',
    slotDesigns: {
      'left-chest': null,
      'center-chest': 'MI-AN-03',
      'back-print': null,
    },
  },
  {
    id: 'PM-T03',
    name: 'Shibuya Koi Boxy Tee',
    garmentId: 'tshirt',
    colorId: 'charcoal',
    defaultView: 'back',
    tag: 'Double-sided',
    subtitle: 'Sakura Hanafuda left chest with full-back koi wave',
    slotDesigns: {
      'left-chest': 'MI-AN-06',
      'center-chest': null,
      'back-print': 'MI-AN-04',
    },
  },
  {
    id: 'PM-T04',
    name: 'Aero Wing Flame Tee',
    garmentId: 'tshirt',
    colorId: 'forest',
    defaultView: 'front',
    tag: 'Street drop',
    subtitle: 'Kinetic cobalt wings and crimson lightning crest',
    slotDesigns: {
      'left-chest': null,
      'center-chest': 'MI-AN-05',
      'back-print': null,
    },
  },
];
