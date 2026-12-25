import { GARMENTS, SIZES } from '../data/garments';

export function cmToFeetInches(cm) {
  const totalInches = Math.round(cm / 2.54);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return `${feet}' ${inches}"`;
}

/**
 * Computes a realistic streetwear size recommendation and 3D mannequin morph
 * factors from user height (cm), weight (kg), garment type, and optional size override.
 */
export function calculateFit({ heightCm, weightKg, garmentId, selectedSize = null }) {
  const garment = GARMENTS[garmentId] || GARMENTS.tshirt;

  // Estimate body chest circumference & ideal garment half-chest width for a relaxed streetwear drape
  const heightM = heightCm / 100;
  const bmi = weightKg / (heightM * heightM);

  // Approximate natural chest half-width (cm) from height and weight
  const bodyChestHalfCm = 41 + (weightKg - 50) * 0.24 + (heightCm - 165) * 0.1;

  // Streetwear target index combines stature and mass
  const sizeScore = (heightCm - 155) * 0.55 + (weightKg - 48) * 0.72;

  let recommendedSize = 'M';
  if (sizeScore < 18) {
    recommendedSize = 'S';
  } else if (sizeScore < 35) {
    recommendedSize = 'M';
  } else if (sizeScore < 53) {
    recommendedSize = 'L';
  } else {
    recommendedSize = 'XL';
  }

  const activeSize = selectedSize && SIZES.includes(selectedSize) ? selectedSize : recommendedSize;
  const specs = garment.sizeChart[activeSize];

  // Calculate chest ease (garment half-chest minus body half-chest)
  const chestEaseCm = Math.round((specs.chestCm - bodyChestHalfCm) * 10) / 10;

  const classifyEase = (ease) => {
    if (ease >= 12.5) {
      return {
        label: 'Boxy / Oversized',
        summary: 'Generous drop shoulder with wide airflow through the torso.',
        badgeColor: 'cobalt',
      };
    }
    if (ease >= 7.5) {
      return {
        label: 'Relaxed',
        summary: 'Clean modern drape with room to layer without swallowing your frame.',
        badgeColor: 'pine',
      };
    }
    return {
      label: 'Fitted',
      summary: 'Closer to the chest and shoulders with a neater hem line.',
      badgeColor: 'graphite',
    };
  };

  const activeFit = classifyEase(chestEaseCm);

  // Hem drop guidance relative to hip line
  const torsoRefCm = heightCm * 0.415;
  const lengthDiff = specs.lengthCm - torsoRefCm;
  let hemNote = 'Sits right at mid-hip';
  if (lengthDiff >= 4) {
    hemNote = 'Longline drop below the hip';
  } else if (lengthDiff <= -2.5) {
    hemNote = 'Slightly cropped at top of hip';
  }

  // Fit breakdown across all four sizes so users can compare S-XL directly
  const sizeMatrix = SIZES.map((sz) => {
    const s = garment.sizeChart[sz];
    const ease = Math.round((s.chestCm - bodyChestHalfCm) * 10) / 10;
    const fit = classifyEase(ease);
    return {
      size: sz,
      ...s,
      easeCm: ease,
      fitLabel: fit.label,
      isRecommended: sz === recommendedSize,
    };
  });

  // Normalized 3D morph parameters for Three.js figure + garment mesh
  const heightNorm = (heightCm - 170) / 25; // -0.8 to +1.12
  const weightNorm = (weightKg - 68) / 30; // -0.86 to +1.56
  const bmiNorm = Math.max(-0.5, Math.min(1.2, (bmi - 22) / 10));

  const sizeIdx = SIZES.indexOf(activeSize); // 0..3
  const garmentWidthScale = 0.92 + sizeIdx * 0.068 + (garmentId === 'hoodie' ? 0.05 : 0);
  const garmentLengthScale = 0.93 + sizeIdx * 0.055;
  const drapeRatio = Math.max(0.88, Math.min(1.28, 1 + (chestEaseCm - 9) * 0.02));

  return {
    recommendedSize,
    activeSize,
    specs,
    chestEaseCm,
    fitLabel: activeFit.label,
    fitSummary: activeFit.summary,
    hemNote,
    sizeMatrix,
    bodyMorph: {
      heightScale: 1 + heightNorm * 0.14,
      torsoWidth: 1 + bmiNorm * 0.24 + weightNorm * 0.08,
      torsoDepth: 1 + bmiNorm * 0.28 + weightNorm * 0.08,
      shoulderWidth: 1 + bmiNorm * 0.16 + heightNorm * 0.06,
      garmentWidthScale,
      garmentLengthScale,
      drapeRatio,
    },
  };
}
