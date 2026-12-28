/**
 * Isolated headless Node.js subprocess worker wrapping @lilo/engine (GPL-3.0-only).
 * Runs under Node 26 native TypeScript stripping with a lightweight module hook
 * for extensionless .ts imports and JSON imports inside tools/lilo/engine/src/.
 *
 * Usage:
 *   node backend/workers/lilo_bridge.mjs --list-threads
 *   node backend/workers/lilo_bridge.mjs < job_payload.json
 */

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const LILO_ENGINE_DIR = path.join(PROJECT_ROOT, "tools", "lilo", "engine");
const LILO_SRC_DIR = path.join(LILO_ENGINE_DIR, "src");
const LILO_BUNDLE_PATH = path.join(LILO_ENGINE_DIR, "node_modules", ".makeit-lilo-bundle.mjs");

// Compile @lilo/engine (TypeScript + ESM deps) once via esbuild into tools/lilo/engine/node_modules
// so vtracer-wasm and @matthewjacobson/str8 resolve cleanly from tools/lilo/engine/node_modules.
function ensureLiloBundle() {
  const watchedFiles = [
    path.join(LILO_SRC_DIR, "index.ts"),
    path.join(LILO_SRC_DIR, "autodigitize", "cleanup.ts"),
    path.join(LILO_SRC_DIR, "autodigitize", "trace.ts"),
  ];
  if (existsSync(LILO_BUNDLE_PATH)) {
    try {
      const bundleMtime = statSync(LILO_BUNDLE_PATH).mtimeMs;
      const isFresh = watchedFiles.every((f) => !existsSync(f) || bundleMtime >= statSync(f).mtimeMs);
      if (isFresh) return LILO_BUNDLE_PATH;
    } catch {
      // Rebuild below
    }
  }
  const rootRequire = createRequire(path.join(PROJECT_ROOT, "package.json"));
  const esbuild = rootRequire("esbuild");
  esbuild.buildSync({
    stdin: {
      contents: `
        export * from "./src/index.ts";
        export { initVtracerNode } from "./src/node.ts";
      `,
      resolveDir: LILO_ENGINE_DIR,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node22",
    mainFields: ["module", "main"],
    external: [
      "vtracer-wasm",
      "vtracer-wasm/*",
      "@matthewjacobson/str8",
      "opentype.js",
    ],
    outfile: LILO_BUNDLE_PATH,
    logLevel: "silent",
  });
  return LILO_BUNDLE_PATH;
}

const bundleUrl = pathToFileURL(ensureLiloBundle()).href;
const engine = await import(bundleUrl);
const liloNode = engine;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function encodePng(width, height, rgba) {
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  const parts = [
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 6 })),
    pngChunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/**
 * Renders a realistic cylinder-shaded stitch simulation directly from the StitchPlan
 * onto a TRANSPARENT RGBA PNG so it overlays seamlessly onto dark or light garments.
 */
function renderTransparentStitchPreview(plan, maxCanvasPx = 880) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of plan.stitches) {
    if (s.type !== "stitch") continue;
    if (s.x < x0) x0 = s.x;
    if (s.y < y0) y0 = s.y;
    if (s.x > x1) x1 = s.x;
    if (s.y > y1) y1 = s.y;
  }
  if (!Number.isFinite(x0)) {
    return encodePng(2, 2, new Uint8Array(16));
  }

  const padMm = 2.0;
  x0 -= padMm;
  y0 -= padMm;
  x1 += padMm;
  y1 += padMm;

  const spanMm = Math.max(1, x1 - x0, y1 - y0);
  const ppm = Math.max(4, Math.min(12, maxCanvasPx / spanMm));
  const w = Math.max(4, Math.ceil((x1 - x0) * ppm));
  const h = Math.max(4, Math.ceil((y1 - y0) * ppm));

  // Float premultiplied-style working buffer for crisp thread blending over alpha
  const img = new Float32Array(w * h * 4);
  const rPx = Math.max(0.9, (0.42 / 2) * ppm);
  const Lx = -0.55;
  const Ly = -0.83;
  const shadowOff = 0.12 * ppm;

  let prev = null;
  for (const s of plan.stitches) {
    if (s.type === "colorChange") continue;
    const p = [(s.x - x0) * ppm, (s.y - y0) * ppm];
    if (s.type !== "stitch") {
      prev = p;
      continue;
    }
    const a = prev;
    prev = p;
    if (!a) continue;

    const dx = p[0] - a[0];
    const dy = p[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-5) continue;
    const ux = dx / len;
    const uy = dy / len;

    const margin = rPx * 1.5 + shadowOff + 1;
    const minX = Math.max(0, Math.floor(Math.min(a[0], p[0]) - margin));
    const maxX = Math.min(w - 1, Math.ceil(Math.max(a[0], p[0]) + margin));
    const minY = Math.max(0, Math.floor(Math.min(a[1], p[1]) - margin));
    const maxY = Math.min(h - 1, Math.ceil(Math.max(a[1], p[1]) + margin));
    if (minX > maxX || minY > maxY) continue;

    const base = engine.hexToRgb(plan.threads[s.threadIndex]?.hex ?? "#ffffff");
    const across = Math.abs(ux * Ly - uy * Lx);
    const sheen = 0.84 + 0.34 * across;

    let nx = -uy;
    let ny = ux;
    if (nx * Lx + ny * Ly < 0) {
      nx = -nx;
      ny = -ny;
    }

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const t = clamp01(((px - a[0]) * ux + (py - a[1]) * uy) / len);
        const cx = a[0] + dx * t;
        const cy = a[1] + dy * t;
        const d = Math.hypot(px - cx, py - cy);
        const idx = (y * w + x) * 4;

        // Soft cast shadow onto previously sewn threads or fabric
        const sx = px - (cx - Lx * shadowOff);
        const sy = py - (cy - Ly * shadowOff);
        const sd = Math.hypot(sx, sy);
        if (sd < rPx * 1.45 && d > rPx - 0.45) {
          const sa = 0.32 * (1 - sd / (rPx * 1.45));
          const dstA = img[idx + 3];
          const outA = sa + dstA * (1 - sa);
          if (outA > 1e-4) {
            img[idx] = (img[idx] * dstA * (1 - sa)) / outA;
            img[idx + 1] = (img[idx + 1] * dstA * (1 - sa)) / outA;
            img[idx + 2] = (img[idx + 2] * dstA * (1 - sa)) / outA;
            img[idx + 3] = outA;
          }
        }

        const cover = clamp01(rPx - d + 0.55);
        if (cover <= 0) continue;

        const tt = Math.min(1, d / rPx);
        const height = Math.sqrt(1 - tt * tt);
        const lateral = ((px - cx) * nx + (py - cy) * ny) / rPx;
        const diffuse = 0.56 + 0.44 * (0.65 * height + 0.35 * clamp01(0.5 + 0.5 * lateral));
        const spec = Math.pow(clamp01(height * (0.55 + 0.45 * lateral)), 6) * across * 0.38;
        const lit = diffuse * sheen;
        const lift = 28 * height * (0.4 + 0.6 * across) * clamp01(0.3 + 0.7 * lateral);

        const sr = Math.min(255, base[0] * lit + 255 * spec + lift);
        const sg = Math.min(255, base[1] * lit + 255 * spec + lift);
        const sb = Math.min(255, base[2] * lit + 255 * spec + lift);

        const dstA = img[idx + 3];
        const outA = cover + dstA * (1 - cover);
        if (outA > 1e-4) {
          img[idx] = (sr * cover + img[idx] * dstA * (1 - cover)) / outA;
          img[idx + 1] = (sg * cover + img[idx + 1] * dstA * (1 - cover)) / outA;
          img[idx + 2] = (sb * cover + img[idx + 2] * dstA * (1 - cover)) / outA;
          img[idx + 3] = outA;
        }
      }
    }
  }

  const outBytes = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    outBytes[j] = Math.min(255, Math.max(0, Math.round(img[j])));
    outBytes[j + 1] = Math.min(255, Math.max(0, Math.round(img[j + 1])));
    outBytes[j + 2] = Math.min(255, Math.max(0, Math.round(img[j + 2])));
    outBytes[j + 3] = Math.min(255, Math.max(0, Math.round(img[j + 3] * 255)));
  }
  return encodePng(w, h, outBytes);
}

async function main() {
  if (process.argv.includes("--list-threads")) {
    const catalogue = engine.getCatalogue("brother-embroidery");
    const threads = catalogue.threads.map((t) => ({
      code: t.code,
      name: t.name,
      hex: t.hex,
      brand: t.brand,
      line: t.line,
    }));
    process.stdout.write(JSON.stringify({ catalogueId: catalogue.id, label: catalogue.label, threads }));
    return;
  }

  const stdinChunks = [];
  for await (const chunk of process.stdin) stdinChunks.push(chunk);
  const rawInput = Buffer.concat(stdinChunks).toString("utf8").trim();
  if (!rawInput) {
    throw new Error("Expected JSON job specification on stdin.");
  }

  const job = JSON.parse(rawInput);
  const outputDir = job.outputDir;
  mkdirSync(outputDir, { recursive: true });

  await liloNode.initVtracerNode();

  const hoop = {
    name: job.hoopName || "Custom Placement Hoop",
    widthMm: Number(job.hoopWidthMm || 280),
    heightMm: Number(job.hoopHeightMm || 280),
  };

  const maxColors = Math.max(2, Math.min(12, Math.round(Number(job.maxColors || 8))));
  const targetW = job.widthMm ? Number(job.widthMm) : 95;
  // Preserve fine anime/streetwear outlines, eyes, and white borders instead of dropping them as specks
  const minRegionMm2 =
    job.minRegionMm2 != null
      ? Number(job.minRegionMm2)
      : targetW <= 125
      ? 0.55
      : 0.90;
  const simplifyMm = job.simplifyMm != null ? Number(job.simplifyMm) : 0.12;

  const digitizeOptions = {
    colors: maxColors,
    catalogueId: "brother-embroidery",
    widthMm: job.widthMm ? Number(job.widthMm) : undefined,
    heightMm: job.heightMm ? Number(job.heightMm) : undefined,
    minRegionMm2,
    simplifyMm,
    minSatinWidthMm: 0.85,
    removeBackground: Boolean(job.removeBackground ?? false),
    hoop,
    quality: "premium",
    fabric: "knit",
  };

  let autoResult;
  if (job.inputType === "svg") {
    const svgText = readFileSync(job.inputPath, "utf8");
    autoResult = await engine.autoDigitizeSvg(svgText, digitizeOptions);
  } else {
    const rgbaBuf = readFileSync(job.rgbaPath);
    const width = Number(job.imageWidth);
    const height = Number(job.imageHeight);
    if (!width || !height || rgbaBuf.length !== width * height * 4) {
      throw new Error(`Invalid raw RGBA buffer dimensions (${width}x${height}, bytes=${rgbaBuf.length}).`);
    }
    autoResult = await engine.autoDigitize(
      { width, height, data: new Uint8ClampedArray(rgbaBuf.buffer, rgbaBuf.byteOffset, rgbaBuf.byteLength) },
      digitizeOptions,
    );
  }

  const design = autoResult.design;
  if (!design.objects || design.objects.length === 0) {
    throw new Error(
      "Auto-digitization produced 0 stitch regions. Try higher contrast, larger target dimensions, or simpler artwork.",
    );
  }

  // Apply customer thread color overrides snapped to real Brother Embroidery spools
  const overrides = job.threadOverrides || {};
  const brotherPalette = engine.getCatalogue("brother-embroidery").threads;

  design.threads = design.threads.map((thread, idx) => {
    const override = overrides[String(idx)] || overrides[thread.id];
    if (!override) return thread;
    const overrideHex = typeof override === "string" ? override : override.hex;
    if (!overrideHex || !/^#[0-9a-fA-F]{6}$/.test(overrideHex)) return thread;

    // Match exact code if supplied, otherwise snap to nearest Brother spool while keeping selected hex
    const byCode =
      typeof override === "object" && override.code
        ? brotherPalette.find((p) => p.code === String(override.code))
        : null;
    const matched = byCode || engine.nearestThread(engine.hexToRgb(overrideHex), brotherPalette).thread;

    return {
      ...thread,
      brand: matched.brand,
      line: matched.line,
      code: matched.code,
      name: (typeof override === "object" && override.name) || matched.name,
      hex: overrideHex.toLowerCase(),
    };
  });

  const formats = Array.isArray(job.formats) && job.formats.length > 0 ? job.formats : ["pes", "dst", "jef", "exp"];
  const label = (job.label || "MAKEIT").slice(0, 8);
  const files = {};

  // Compute and validate the StitchPlan ONCE (instead of repeating 4x per export format)
  const rawPlan = engine.designToStitchPlan(design);
  const { plan: validatedPlan, warnings } = engine.validateForMachine(rawPlan, hoop, {
    quality: design.sewing?.quality,
    design,
  });
  const placedPlan = engine.applyOrigin(validatedPlan, engine.CENTER_ORIGIN);
  const stats = engine.planStats(placedPlan);

  if (!stats || stats.stitchCount === 0) {
    throw new Error("Stitch planning produced 0 stitches. Try larger artwork dimensions or higher contrast.");
  }

  for (const fmt of formats) {
    const ext = String(fmt).toLowerCase();
    const bytes = engine.writeEmbroidery(placedPlan, ext, { label });
    const outFile = path.join(outputDir, `design.${ext}`);
    writeFileSync(outFile, bytes);
    files[ext] = outFile;
  }

  const primaryExport = { plan: placedPlan, warnings, stats };

  // Render crisp transparent realistic stitch simulation PNG directly from the real StitchPlan
  const previewPngPath = path.join(outputDir, "stitch_preview.png");
  const previewBytes = renderTransparentStitchPreview(primaryExport.plan, 900);
  writeFileSync(previewPngPath, previewBytes);

  // Also save traced SVG if available (useful for Ink/Stitch cross-export)
  let tracedSvgPath = null;
  if (autoResult.svg) {
    tracedSvgPath = path.join(outputDir, "traced.svg");
    writeFileSync(tracedSvgPath, autoResult.svg, "utf8");
  }

  const uniqueThreads = [];
  const seenKey = new Set();
  for (let i = 0; i < design.threads.length; i++) {
    const t = design.threads[i];
    const k = `${i}:${t.id}`;
    if (!seenKey.has(k)) {
      seenKey.add(k);
      uniqueThreads.push({
        index: i,
        id: t.id,
        brand: t.brand,
        line: t.line,
        code: t.code,
        name: t.name,
        hex: t.hex,
      });
    }
  }

  const output = {
    ok: true,
    engine: "lilo",
    files,
    previewPngPath,
    tracedSvgPath,
    stats: {
      stitchCount: primaryExport.stats.stitchCount,
      jumpCount: primaryExport.stats.jumpCount,
      trimCount: primaryExport.stats.trimCount,
      colorChanges: primaryExport.stats.colorChanges,
      threadCount: uniqueThreads.length,
      widthMm: Math.round(primaryExport.stats.widthMm * 100) / 100,
      heightMm: Math.round(primaryExport.stats.heightMm * 100) / 100,
      estimatedMinutes: Math.round((primaryExport.stats.estimatedSeconds / 60) * 10) / 10,
    },
    threads: uniqueThreads,
    warnings: primaryExport.warnings.map((w) => ({
      code: w.code,
      message: w.message,
    })),
  };

  process.stdout.write(JSON.stringify(output));
}

main().catch((err) => {
  process.stderr.write(
    JSON.stringify({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }) + "\n",
  );
  process.exit(1);
});
