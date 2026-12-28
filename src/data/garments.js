export const GARMENTS = {
  tshirt: {
    id: 'tshirt',
    name: 'Oversized T-shirt',
    shortName: 'T-shirt',
    price: 1499,
    fabric: '280 GSM combed cotton',
    fitNote: 'Drop shoulder, wide boxy cut, thick ribbed collar',
    sizeChart: {
      S: { chestCm: 54, lengthCm: 69, shoulderCm: 51 },
      M: { chestCm: 57, lengthCm: 72, shoulderCm: 54 },
      L: { chestCm: 60, lengthCm: 75, shoulderCm: 57 },
      XL: { chestCm: 64, lengthCm: 78, shoulderCm: 60 },
    },
  },
  hoodie: {
    id: 'hoodie',
    name: 'Heavyweight Hoodie',
    shortName: 'Hoodie',
    price: 2899,
    fabric: '440 GSM loopback fleece',
    fitNote: 'Structured double hood, kangaroo pocket, heavyweight cuffs',
    sizeChart: {
      S: { chestCm: 58, lengthCm: 67, shoulderCm: 55 },
      M: { chestCm: 61, lengthCm: 70, shoulderCm: 58 },
      L: { chestCm: 64, lengthCm: 73, shoulderCm: 61 },
      XL: { chestCm: 68, lengthCm: 76, shoulderCm: 64 },
    },
  },
  jersey: {
    id: 'jersey',
    name: 'Matchday Football Jersey',
    shortName: 'Football Jersey',
    price: 2199,
    fabric: '230 GSM jacquard mesh',
    fitNote: 'Boxy pitch silhouette, striped ribbed V-neck collar, drop shoulder',
    sizeChart: {
      S: { chestCm: 55, lengthCm: 70, shoulderCm: 50 },
      M: { chestCm: 58, lengthCm: 73, shoulderCm: 53 },
      L: { chestCm: 61, lengthCm: 76, shoulderCm: 56 },
      XL: { chestCm: 65, lengthCm: 79, shoulderCm: 59 },
    },
  },
};

export const GARMENT_LIST = [GARMENTS.tshirt, GARMENTS.hoodie, GARMENTS.jersey];

export const COLORS = [
  {
    id: 'black',
    name: 'Pitch Black',
    hex: '#141517',
    shadeHex: '#0A0B0D',
    highlightHex: '#282A2F',
    stitchBorder: 'rgba(255,255,255,0.14)',
    isDark: true,
  },
  {
    id: 'off-white',
    name: 'Off-White',
    hex: '#ECEAE2',
    shadeHex: '#DDD9CE',
    highlightHex: '#F7F6F1',
    stitchBorder: 'rgba(0,0,0,0.12)',
    isDark: false,
  },
  {
    id: 'charcoal',
    name: 'Charcoal',
    hex: '#383B42',
    shadeHex: '#27292E',
    highlightHex: '#4E525B',
    stitchBorder: 'rgba(255,255,255,0.16)',
    isDark: true,
  },
  {
    id: 'forest',
    name: 'Forest Green',
    hex: '#1D3B2F',
    shadeHex: '#13271F',
    highlightHex: '#2D5444',
    stitchBorder: 'rgba(255,255,255,0.16)',
    isDark: true,
  },
];

export const SIZES = ['S', 'M', 'L', 'XL'];

export const MAX_EMBROIDERY_SLOTS = 3;

export const PLACEMENTS = [
  {
    id: 'left-chest',
    name: 'Left chest',
    roleLabel: 'Classic logo spot',
    sizeSpec: '9 x 9 cm',
    description: 'Wearer’s left chest where streetwear logos sit',
    view: 'front',
    extraPrice: 0,
    addonPrice: 200,
    defaultDesignId: 'MI-KR-01',
  },
  {
    id: 'center-chest',
    name: 'Center chest',
    roleLabel: 'Front centerpiece',
    sizeSpec: '20 x 20 cm',
    description: 'Centered mid-chest front stitch',
    view: 'front',
    extraPrice: 0,
    addonPrice: 250,
    defaultDesignId: 'MI-AN-03',
  },
  {
    id: 'back-print',
    name: 'Back print',
    roleLabel: 'Full-back graphic',
    sizeSpec: '28 x 28 cm',
    description: 'Large high-density embroidery across the back',
    view: 'back',
    extraPrice: 200,
    addonPrice: 350,
    defaultDesignId: 'MI-CN-01',
  },
];

export const SLEEVE_PLACEMENTS = [
  {
    id: 'left-sleeve',
    name: 'Left sleeve',
    roleLabel: 'Sleeve crest',
    sizeSpec: '8 x 8 cm',
    description: 'Outer left sleeve streetwear badge or calligraphy stitch',
    view: 'left-sleeve',
    extraPrice: 200,
    addonPrice: 200,
    defaultDesignId: 'MI-TY-01',
  },
  {
    id: 'right-sleeve',
    name: 'Right sleeve',
    roleLabel: 'Sleeve crest',
    sizeSpec: '8 x 8 cm',
    description: 'Outer right sleeve streetwear badge or calligraphy stitch',
    view: 'right-sleeve',
    extraPrice: 200,
    addonPrice: 200,
    defaultDesignId: 'MI-TY-03',
  },
];

export const ALL_PLACEMENTS = [...PLACEMENTS, ...SLEEVE_PLACEMENTS];

export const PAYMENT_METHODS = [
  {
    id: 'esewa',
    name: 'eSewa',
    detail: 'Instant wallet verification on order confirmation',
  },
  {
    id: 'khalti',
    name: 'Khalti',
    detail: 'Pay via Khalti wallet or linked Nepal bank',
  },
  {
    id: 'cod',
    name: 'Cash on delivery',
    detail: 'Pay in cash when your weekend drop arrives',
  },
];

export function formatNPR(amount) {
  return `NPR ${Number(amount).toLocaleString('en-IN')}`;
}

export function getColorById(id) {
  return COLORS.find((c) => c.id === id) || COLORS[0];
}

export function getPlacementById(id) {
  return ALL_PLACEMENTS.find((p) => p.id === id) || PLACEMENTS[0];
}

export const DEFAULT_STORE_SETTINGS = {
  tshirtPrice: 1499,
  tshirtFabric: '280 GSM combed cotton',
  hoodiePrice: 2899,
  hoodieFabric: '440 GSM loopback fleece',
  jerseyPrice: 2199,
  jerseyFabric: '230 GSM jacquard mesh',
  extraChestPrice: 250,
  backSoloPrice: 200,
  backAddonPrice: 350,
  deliveryFee: 150,
  freeDeliveryThreshold: 2500,
  announcementOverride: '',
};

export function buildLiveGarments(settings = DEFAULT_STORE_SETTINGS) {
  return {
    tshirt: {
      ...GARMENTS.tshirt,
      price: Number(settings.tshirtPrice) || GARMENTS.tshirt.price,
      fabric: settings.tshirtFabric?.trim() || GARMENTS.tshirt.fabric,
    },
    hoodie: {
      ...GARMENTS.hoodie,
      price: Number(settings.hoodiePrice) || GARMENTS.hoodie.price,
      fabric: settings.hoodieFabric?.trim() || GARMENTS.hoodie.fabric,
    },
    jersey: {
      ...GARMENTS.jersey,
      price: Number(settings.jerseyPrice) || GARMENTS.jersey.price,
      fabric: settings.jerseyFabric?.trim() || GARMENTS.jersey.fabric,
    },
  };
}

export function buildLivePlacements(settings = DEFAULT_STORE_SETTINGS) {
  const extraChest = Number(settings.extraChestPrice ?? 250);
  const backSolo = Number(settings.backSoloPrice ?? 200);
  const backAddon = Number(settings.backAddonPrice ?? 350);

  return PLACEMENTS.map((p) => {
    if (p.id === 'center-chest') return { ...p, addonPrice: extraChest };
    if (p.id === 'left-chest') return { ...p, addonPrice: extraChest };
    if (p.id === 'back-print') return { ...p, extraPrice: backSolo, addonPrice: backAddon };
    return p;
  });
}

export function buildAllLivePlacements(settings = DEFAULT_STORE_SETTINGS) {
  return [...buildLivePlacements(settings), ...SLEEVE_PLACEMENTS];
}

export function computeItemPrice(garmentId, placementId, settings = DEFAULT_STORE_SETTINGS) {
  const garments = buildLiveGarments(settings);
  const placements = buildAllLivePlacements(settings);
  const garment = garments[garmentId] || garments.hoodie;
  const placement = placements.find((p) => p.id === placementId) || placements[0];
  return garment.price + (placement.extraPrice || 0);
}

/**
 * Computes total garment price in NPR for active front, back, and optional sleeve placements.
 */
export function computeMultiSlotPrice(garmentId, slotDesigns, settings = DEFAULT_STORE_SETTINGS) {
  const garments = buildLiveGarments(settings);
  const garment = garments[garmentId] || garments.hoodie;
  const activeCoreIds = PLACEMENTS.map((p) => p.id).filter((id) => Boolean(slotDesigns?.[id]));
  const activeSleeveIds = SLEEVE_PLACEMENTS.map((p) => p.id).filter((id) => Boolean(slotDesigns?.[id]));
  const sleeveTotal = activeSleeveIds.length * 200;

  if (activeCoreIds.length === 0) return garment.price + sleeveTotal;
  if (activeCoreIds.length === 1) {
    return computeItemPrice(garmentId, activeCoreIds[0], settings) + sleeveTotal;
  }

  let total = garment.price + sleeveTotal;
  const hasFront = activeCoreIds.includes('left-chest') || activeCoreIds.includes('center-chest');
  const frontCount =
    (activeCoreIds.includes('left-chest') ? 1 : 0) + (activeCoreIds.includes('center-chest') ? 1 : 0);

  if (frontCount === 2) {
    total += Number(settings.extraChestPrice ?? 250);
  }
  if (activeCoreIds.includes('back-print')) {
    total += hasFront
      ? Number(settings.backAddonPrice ?? 350)
      : Number(settings.backSoloPrice ?? 200);
  }

  return total;
}
