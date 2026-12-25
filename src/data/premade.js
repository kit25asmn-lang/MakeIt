/**
 * Curated pre-made MakeIt embroidered hoodies and oversized T-shirts.
 * Prices are computed dynamically from live storeSettings / SQLite pricing rules
 * via computeMultiSlotPrice() so admin price changes apply everywhere automatically.
 */

export const PREMADE_DROPS = [
  {
    id: 'PM-H01',
    name: 'Dragon Coil Heavy Hoodie',
    garmentId: 'hoodie',
    colorId: 'black',
    defaultView: 'back',
    tag: 'Bestseller',
    subtitle: 'Left chest peaks + full-back emerald dragon',
    slotDesigns: {
      'left-chest': 'MI-001',
      'center-chest': null,
      'back-print': 'MI-013',
    },
  },
  {
    id: 'PM-H02',
    name: 'Kathmandu Oni Hoodie',
    garmentId: 'hoodie',
    colorId: 'charcoal',
    defaultView: 'back',
    tag: 'Double-sided',
    subtitle: 'KTM 44600 chest crest + crimson oni back',
    slotDesigns: {
      'left-chest': 'MI-020',
      'center-chest': null,
      'back-print': 'MI-007',
    },
  },
  {
    id: 'PM-H03',
    name: 'Tape Deck Retro Hoodie',
    garmentId: 'hoodie',
    colorId: 'off-white',
    defaultView: 'front',
    tag: 'Studio pick',
    subtitle: 'Oversized center-chest cassette stitch',
    slotDesigns: {
      'left-chest': null,
      'center-chest': 'MI-025',
      'back-print': null,
    },
  },
  {
    id: 'PM-H04',
    name: 'Himalayan Pine Minimal Hoodie',
    garmentId: 'hoodie',
    colorId: 'forest',
    defaultView: 'front',
    tag: 'Clean chest',
    subtitle: 'Minimal Himalayan contour left-chest crest',
    slotDesigns: {
      'left-chest': 'MI-001',
      'center-chest': null,
      'back-print': null,
    },
  },
  {
    id: 'PM-T01',
    name: 'KTM 44600 Boxy Tee',
    garmentId: 'tshirt',
    colorId: 'black',
    defaultView: 'back',
    tag: 'Bestseller',
    subtitle: 'KTM postal badge front + full-back dragon',
    slotDesigns: {
      'left-chest': 'MI-020',
      'center-chest': null,
      'back-print': 'MI-013',
    },
  },
  {
    id: 'PM-T02',
    name: 'Crimson Oni Oversized Tee',
    garmentId: 'tshirt',
    colorId: 'off-white',
    defaultView: 'front',
    tag: 'New drop',
    subtitle: 'Bold center-chest Japanese oni embroidery',
    slotDesigns: {
      'left-chest': null,
      'center-chest': 'MI-007',
      'back-print': null,
    },
  },
  {
    id: 'PM-T03',
    name: 'Monarch Thread Boxy Tee',
    garmentId: 'tshirt',
    colorId: 'charcoal',
    defaultView: 'back',
    tag: 'Double-sided',
    subtitle: 'Subtle left chest + oversized back butterfly',
    slotDesigns: {
      'left-chest': 'MI-034',
      'center-chest': null,
      'back-print': 'MI-034',
    },
  },
  {
    id: 'PM-T04',
    name: 'Everest Ridge Clean Tee',
    garmentId: 'tshirt',
    colorId: 'forest',
    defaultView: 'front',
    tag: 'Everyday blank',
    subtitle: '280 GSM pine tee with crisp chest contour',
    slotDesigns: {
      'left-chest': 'MI-001',
      'center-chest': null,
      'back-print': null,
    },
  },
];
