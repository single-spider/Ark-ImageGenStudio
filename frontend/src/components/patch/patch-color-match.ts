export type ColorMatchMode = 'off' | 'lab' | 'mkl' | 'poisson';

// sRGB <-> Linear RGB LUTs for fast pixel loops
const SRGB_TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linToSrgbByte(v: number): number {
  const c = v <= 0 ? 0 : v >= 1 ? 1 : v;
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

// Linear sRGB -> OKLab (Björn Ottosson)
function linRgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = Math.cbrt(Math.max(0, 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b));
  const m = Math.cbrt(Math.max(0, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b));
  const s = Math.cbrt(Math.max(0, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b));
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinRgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

type Mat3 = [number, number, number, number, number, number, number, number, number];

function mat3Mul(A: Mat3, B: Mat3): Mat3 {
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6],
    A[0] * B[1] + A[1] * B[4] + A[2] * B[7],
    A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
    A[3] * B[0] + A[4] * B[3] + A[5] * B[6],
    A[3] * B[1] + A[4] * B[4] + A[5] * B[7],
    A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
    A[6] * B[0] + A[7] * B[3] + A[8] * B[6],
    A[6] * B[1] + A[7] * B[4] + A[8] * B[7],
    A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
  ];
}

/** Symmetric 3x3 eigendecomposition via Jacobi rotations: A = V * diag(d) * V^T */
function symEig3(A: Mat3): { vals: [number, number, number]; vecs: Mat3 } {
  const a: Mat3 = [...A];
  const v: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const pairs: [number, number][] = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];
  for (let iter = 0; iter < 15; iter++) {
    let maxOff = 0;
    for (const [p, q] of pairs) {
      const apq = a[p * 3 + q];
      if (Math.abs(apq) > maxOff) maxOff = Math.abs(apq);
      if (Math.abs(apq) < 1e-11) continue;
      const app = a[p * 3 + p];
      const aqq = a[q * 3 + q];
      const tau = (aqq - app) / (2 * apq);
      const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
      const c = 1 / Math.sqrt(1 + t * t);
      const s = t * c;

      a[p * 3 + p] = app - t * apq;
      a[q * 3 + q] = aqq + t * apq;
      a[p * 3 + q] = 0;
      a[q * 3 + p] = 0;
      const r = 3 - p - q;
      const arp = a[r * 3 + p];
      const arq = a[r * 3 + q];
      a[r * 3 + p] = c * arp - s * arq;
      a[p * 3 + r] = a[r * 3 + p];
      a[r * 3 + q] = s * arp + c * arq;
      a[q * 3 + r] = a[r * 3 + q];

      for (let i = 0; i < 3; i++) {
        const vip = v[i * 3 + p];
        const viq = v[i * 3 + q];
        v[i * 3 + p] = c * vip - s * viq;
        v[i * 3 + q] = s * vip + c * viq;
      }
    }
    if (maxOff < 1e-10) break;
  }
  return { vals: [a[0], a[4], a[8]], vecs: v };
}

function symMatPow3(A: Mat3, power: number): Mat3 {
  const { vals, vecs: V } = symEig3(A);
  const d0 = Math.pow(Math.max(1e-6, vals[0]), power);
  const d1 = Math.pow(Math.max(1e-6, vals[1]), power);
  const d2 = Math.pow(Math.max(1e-6, vals[2]), power);
  // V * diag(d) * V^T
  const out: Mat3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[i * 3 + j] =
        V[i * 3 + 0] * d0 * V[j * 3 + 0] +
        V[i * 3 + 1] * d1 * V[j * 3 + 1] +
        V[i * 3 + 2] * d2 * V[j * 3 + 2];
    }
  }
  return out;
}

interface BBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function findMaskBBox(maskData: Uint8ClampedArray, w: number, h: number, pad: number): BBox | null {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y += 2) {
    const row = y * w * 4;
    for (let x = 0; x < w; x += 2) {
      if (maskData[row + x * 4 + 3] > 2) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return {
    x0: Math.max(0, minX - pad),
    y0: Math.max(0, minY - pad),
    x1: Math.min(w - 1, maxX + pad + 1),
    y1: Math.min(h - 1, maxY + pad + 1),
  };
}

/** Collect border-ring pixel offsets (4-byte indices) where source & patch share the seam. */
function collectBorderRingIndices(
  patchData: Uint8ClampedArray,
  maskData: Uint8ClampedArray,
  w: number,
  h: number,
  box: BBox,
): number[] {
  const ring: number[] = [];
  const bw = box.x1 - box.x0 + 1;
  const bh = box.y1 - box.y0 + 1;
  const step = Math.max(1, Math.floor(Math.max(bw, bh) / 320));
  const offsets = [6, 14, 24];

  for (let y = box.y0; y <= box.y1; y += step) {
    for (let x = box.x0; x <= box.x1; x += step) {
      const idx = (y * w + x) * 4;
      if (patchData[idx + 3] < 200) continue;
      // Ignore pure-black blackout border pixels in patch
      if (patchData[idx] + patchData[idx + 1] + patchData[idx + 2] < 8) continue;

      const ma = maskData[idx + 3];
      let isBorder = ma > 16 && ma < 240;
      if (!isBorder && ma >= 240) {
        for (let k = 0; k < offsets.length; k++) {
          const r = offsets[k];
          if (
            (x - r >= 0 && maskData[(y * w + (x - r)) * 4 + 3] < 128) ||
            (x + r < w && maskData[(y * w + (x + r)) * 4 + 3] < 128) ||
            (y - r >= 0 && maskData[((y - r) * w + x) * 4 + 3] < 128) ||
            (y + r < h && maskData[((y + r) * w + x) * 4 + 3] < 128)
          ) {
            isBorder = true;
            break;
          }
        }
      }
      if (isBorder) ring.push(idx);
    }
  }

  // Fallback: if mask covers entire image with no border, sample interior
  if (ring.length < 48) {
    ring.length = 0;
    const fstep = Math.max(2, Math.floor(Math.max(bw, bh) / 140));
    for (let y = box.y0; y <= box.y1; y += fstep) {
      for (let x = box.x0; x <= box.x1; x += fstep) {
        const idx = (y * w + x) * 4;
        if (maskData[idx + 3] > 64 && patchData[idx + 3] >= 200) {
          ring.push(idx);
        }
      }
    }
  }
  return ring;
}

function applyLabBorderMatch(
  srcData: Uint8ClampedArray,
  patchData: Uint8ClampedArray,
  maskData: Uint8ClampedArray,
  w: number,
  h: number,
  box: BBox,
  strength: number,
): void {
  const ring = collectBorderRingIndices(patchData, maskData, w, h, box);
  if (ring.length < 16) return;

  let sL = 0, sA = 0, sB = 0;
  let pL = 0, pA = 0, pB = 0;
  const n = ring.length;

  const sArr = new Float32Array(n * 3);
  const pArr = new Float32Array(n * 3);

  for (let i = 0; i < n; i++) {
    const idx = ring[i];
    const [sl, sa, sb] = linRgbToOklab(SRGB_TO_LIN[srcData[idx]], SRGB_TO_LIN[srcData[idx + 1]], SRGB_TO_LIN[srcData[idx + 2]]);
    const [pl, pa, pb] = linRgbToOklab(SRGB_TO_LIN[patchData[idx]], SRGB_TO_LIN[patchData[idx + 1]], SRGB_TO_LIN[patchData[idx + 2]]);
    sArr[i * 3] = sl; sArr[i * 3 + 1] = sa; sArr[i * 3 + 2] = sb;
    pArr[i * 3] = pl; pArr[i * 3 + 1] = pa; pArr[i * 3 + 2] = pb;
    sL += sl; sA += sa; sB += sb;
    pL += pl; pA += pa; pB += pb;
  }

  const msL = sL / n, msA = sA / n, msB = sB / n;
  const mpL = pL / n, mpA = pA / n, mpB = pB / n;

  let vsL = 0, vsA = 0, vsB = 0;
  let vpL = 0, vpA = 0, vpB = 0;
  for (let i = 0; i < n; i++) {
    const dsl = sArr[i * 3] - msL, dsa = sArr[i * 3 + 1] - msA, dsb = sArr[i * 3 + 2] - msB;
    const dpl = pArr[i * 3] - mpL, dpa = pArr[i * 3 + 1] - mpA, dpb = pArr[i * 3 + 2] - mpB;
    vsL += dsl * dsl; vsA += dsa * dsa; vsB += dsb * dsb;
    vpL += dpl * dpl; vpA += dpa * dpa; vpB += dpb * dpb;
  }

  const kL = Math.max(0.65, Math.min(1.55, Math.sqrt(vsL / n) / Math.max(1e-4, Math.sqrt(vpL / n))));
  const kA = Math.max(0.65, Math.min(1.55, Math.sqrt(vsA / n) / Math.max(1e-4, Math.sqrt(vpA / n))));
  const kB = Math.max(0.65, Math.min(1.55, Math.sqrt(vsB / n) / Math.max(1e-4, Math.sqrt(vpB / n))));

  for (let y = box.y0; y <= box.y1; y++) {
    const row = y * w * 4;
    for (let x = box.x0; x <= box.x1; x++) {
      const idx = row + x * 4;
      if (maskData[idx + 3] === 0 || patchData[idx + 3] === 0) continue;
      const [L, a, b] = linRgbToOklab(SRGB_TO_LIN[patchData[idx]], SRGB_TO_LIN[patchData[idx + 1]], SRGB_TO_LIN[patchData[idx + 2]]);
      const nL = L + ((L - mpL) * kL + msL - L) * strength;
      const nA = a + ((a - mpA) * kA + msA - a) * strength;
      const nB = b + ((b - mpB) * kB + msB - b) * strength;
      const [lr, lg, lb] = oklabToLinRgb(nL, nA, nB);
      patchData[idx] = linToSrgbByte(lr);
      patchData[idx + 1] = linToSrgbByte(lg);
      patchData[idx + 2] = linToSrgbByte(lb);
    }
  }
}

function applyMklBorderMatch(
  srcData: Uint8ClampedArray,
  patchData: Uint8ClampedArray,
  maskData: Uint8ClampedArray,
  w: number,
  h: number,
  box: BBox,
  strength: number,
): void {
  const ring = collectBorderRingIndices(patchData, maskData, w, h, box);
  if (ring.length < 16) return;

  const n = ring.length;
  let msR = 0, msG = 0, msB = 0;
  let mpR = 0, mpG = 0, mpB = 0;

  for (let i = 0; i < n; i++) {
    const idx = ring[i];
    msR += SRGB_TO_LIN[srcData[idx]];
    msG += SRGB_TO_LIN[srcData[idx + 1]];
    msB += SRGB_TO_LIN[srcData[idx + 2]];
    mpR += SRGB_TO_LIN[patchData[idx]];
    mpG += SRGB_TO_LIN[patchData[idx + 1]];
    mpB += SRGB_TO_LIN[patchData[idx + 2]];
  }
  msR /= n; msG /= n; msB /= n;
  mpR /= n; mpG /= n; mpB /= n;

  const covS: Mat3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const covP: Mat3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];

  for (let i = 0; i < n; i++) {
    const idx = ring[i];
    const sr = SRGB_TO_LIN[srcData[idx]] - msR;
    const sg = SRGB_TO_LIN[srcData[idx + 1]] - msG;
    const sb = SRGB_TO_LIN[srcData[idx + 2]] - msB;
    covS[0] += sr * sr; covS[1] += sr * sg; covS[2] += sr * sb;
    covS[4] += sg * sg; covS[5] += sg * sb; covS[8] += sb * sb;

    const pr = SRGB_TO_LIN[patchData[idx]] - mpR;
    const pg = SRGB_TO_LIN[patchData[idx + 1]] - mpG;
    const pb = SRGB_TO_LIN[patchData[idx + 2]] - mpB;
    covP[0] += pr * pr; covP[1] += pr * pg; covP[2] += pr * pb;
    covP[4] += pg * pg; covP[5] += pg * pb; covP[8] += pb * pb;
  }

  const eps = 2e-4;
  for (let i = 0; i < 9; i++) {
    covS[i] /= n;
    covP[i] /= n;
  }
  covS[3] = covS[1]; covS[6] = covS[2]; covS[7] = covS[5];
  covP[3] = covP[1]; covP[6] = covP[2]; covP[7] = covP[5];
  covS[0] += eps; covS[4] += eps; covS[8] += eps;
  covP[0] += eps; covP[4] += eps; covP[8] += eps;

  // MKL transform: T = covP^(-1/2) * (covP^(1/2) * covS * covP^(1/2))^(1/2) * covP^(-1/2)
  const pHalf = symMatPow3(covP, 0.5);
  const pInvHalf = symMatPow3(covP, -0.5);
  const mid = mat3Mul(mat3Mul(pHalf, covS), pHalf);
  const midHalf = symMatPow3(mid, 0.5);
  const T = mat3Mul(mat3Mul(pInvHalf, midHalf), pInvHalf);

  for (let y = box.y0; y <= box.y1; y++) {
    const row = y * w * 4;
    for (let x = box.x0; x <= box.x1; x++) {
      const idx = row + x * 4;
      if (maskData[idx + 3] === 0 || patchData[idx + 3] === 0) continue;
      const r = SRGB_TO_LIN[patchData[idx]];
      const g = SRGB_TO_LIN[patchData[idx + 1]];
      const b = SRGB_TO_LIN[patchData[idx + 2]];
      const dr = r - mpR;
      const dg = g - mpG;
      const db = b - mpB;
      const tr = msR + T[0] * dr + T[1] * dg + T[2] * db;
      const tg = msG + T[3] * dr + T[4] * dg + T[5] * db;
      const tb = msB + T[6] * dr + T[7] * dg + T[8] * db;
      patchData[idx] = linToSrgbByte(r + (tr - r) * strength);
      patchData[idx + 1] = linToSrgbByte(g + (tg - g) * strength);
      patchData[idx + 2] = linToSrgbByte(b + (tb - b) * strength);
    }
  }
}

/**
 * Harmonic Membrane / Poisson Seam Correction:
 * Solves Laplace equation Δd = 0 inside the mask with Dirichlet boundary d = S - P
 * on a downscaled working grid (max 160px), then bilinearly upsamples and adds d to P.
 */
function applyPoissonSeamMatch(
  srcData: Uint8ClampedArray,
  patchData: Uint8ClampedArray,
  maskData: Uint8ClampedArray,
  w: number,
  h: number,
  box: BBox,
  strength: number,
): void {
  const bw = box.x1 - box.x0 + 1;
  const bh = box.y1 - box.y0 + 1;
  if (bw < 4 || bh < 4) return;

  const maxSide = 160;
  const scale = Math.min(1, maxSide / Math.max(bw, bh));
  const gw = Math.max(4, Math.round(bw * scale));
  const gh = Math.max(4, Math.round(bh * scale));
  const total = gw * gh;

  const interior = new Uint8Array(total);
  const dR = new Float32Array(total);
  const dG = new Float32Array(total);
  const dB = new Float32Array(total);

  let sumR = 0, sumG = 0, sumB = 0, bCount = 0;

  for (let gy = 0; gy < gh; gy++) {
    const sy = Math.min(h - 1, box.y0 + Math.round((gy / Math.max(1, gh - 1)) * (bh - 1)));
    for (let gx = 0; gx < gw; gx++) {
      const sx = Math.min(w - 1, box.x0 + Math.round((gx / Math.max(1, gw - 1)) * (bw - 1)));
      const idx = (sy * w + sx) * 4;
      const gi = gy * gw + gx;
      const ma = maskData[idx + 3];
      const pa = patchData[idx + 3];
      const isEdge = gx === 0 || gy === 0 || gx === gw - 1 || gy === gh - 1;

      if (!isEdge && ma >= 128) {
        interior[gi] = 1;
      } else if (pa >= 180 && patchData[idx] + patchData[idx + 1] + patchData[idx + 2] >= 8) {
        const dr = Math.max(-96, Math.min(96, srcData[idx] - patchData[idx]));
        const dg = Math.max(-96, Math.min(96, srcData[idx + 1] - patchData[idx + 1]));
        const db = Math.max(-96, Math.min(96, srcData[idx + 2] - patchData[idx + 2]));
        dR[gi] = dr;
        dG[gi] = dg;
        dB[gi] = db;
        sumR += dr;
        sumG += dg;
        sumB += db;
        bCount++;
      }
    }
  }

  if (bCount === 0) return;
  const avgR = sumR / bCount;
  const avgG = sumG / bCount;
  const avgB = sumB / bCount;

  // Warm-start interior cells and any invalid exterior cells with average border offset
  for (let i = 0; i < total; i++) {
    if (interior[i]) {
      dR[i] = avgR;
      dG[i] = avgG;
      dB[i] = avgB;
    } else if (dR[i] === 0 && dG[i] === 0 && dB[i] === 0) {
      dR[i] = avgR;
      dG[i] = avgG;
      dB[i] = avgB;
    }
  }

  // Successive Over-Relaxation (SOR) solver for Δd = 0
  const omega = 1.72;
  const invOmega = 1 - omega;
  for (let iter = 0; iter < 85; iter++) {
    for (let gy = 1; gy < gh - 1; gy++) {
      const row = gy * gw;
      for (let gx = 1; gx < gw - 1; gx++) {
        const gi = row + gx;
        if (!interior[gi]) continue;
        const nR = 0.25 * (dR[gi - 1] + dR[gi + 1] + dR[gi - gw] + dR[gi + gw]);
        const nG = 0.25 * (dG[gi - 1] + dG[gi + 1] + dG[gi - gw] + dG[gi + gw]);
        const nB = 0.25 * (dB[gi - 1] + dB[gi + 1] + dB[gi - gw] + dB[gi + gw]);
        dR[gi] = invOmega * dR[gi] + omega * nR;
        dG[gi] = invOmega * dG[gi] + omega * nG;
        dB[gi] = invOmega * dB[gi] + omega * nB;
      }
    }
  }

  // Bilinearly upsample smooth lighting residual and apply to patch pixels
  const invBw = (gw - 1) / Math.max(1, bw - 1);
  const invBh = (gh - 1) / Math.max(1, bh - 1);

  for (let y = box.y0; y <= box.y1; y++) {
    const fy = (y - box.y0) * invBh;
    const gy0 = Math.min(gh - 2, Math.floor(fy));
    const ty = fy - gy0;
    const row0 = gy0 * gw;
    const row1 = (gy0 + 1) * gw;
    const imgRow = y * w * 4;

    for (let x = box.x0; x <= box.x1; x++) {
      const idx = imgRow + x * 4;
      if (maskData[idx + 3] === 0 || patchData[idx + 3] === 0) continue;

      const fx = (x - box.x0) * invBw;
      const gx0 = Math.min(gw - 2, Math.floor(fx));
      const tx = fx - gx0;

      const i00 = row0 + gx0;
      const i10 = i00 + 1;
      const i01 = row1 + gx0;
      const i11 = i01 + 1;

      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const dr = (dR[i00] * w00 + dR[i10] * w10 + dR[i01] * w01 + dR[i11] * w11) * strength;
      const dg = (dG[i00] * w00 + dG[i10] * w10 + dG[i01] * w01 + dG[i11] * w11) * strength;
      const db = (dB[i00] * w00 + dB[i10] * w10 + dB[i01] * w01 + dB[i11] * w11) * strength;

      patchData[idx] = Math.max(0, Math.min(255, Math.round(patchData[idx] + dr)));
      patchData[idx + 1] = Math.max(0, Math.min(255, Math.round(patchData[idx + 1] + dg)));
      patchData[idx + 2] = Math.max(0, Math.min(255, Math.round(patchData[idx + 2] + db)));
    }
  }
}

/**
 * In-place color/lighting match on `patchCanvas` (drawn in source coordinates, before masking)
 * against `sourceCanvas` using `activeMask`.
 */
export function applyAutoColorMatch(
  sourceCanvas: HTMLCanvasElement,
  patchCanvas: HTMLCanvasElement,
  activeMask: HTMLCanvasElement,
  mode: ColorMatchMode,
  strengthPct: number,
): void {
  if (mode === 'off' || strengthPct <= 0) return;
  const strength = Math.max(0, Math.min(1, strengthPct / 100));
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const sctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const pctx = patchCanvas.getContext('2d', { willReadFrequently: true });
  const mctx = activeMask.getContext('2d', { willReadFrequently: true });
  if (!sctx || !pctx || !mctx) return;

  try {
    const maskImg = mctx.getImageData(0, 0, w, h);
    const box = findMaskBBox(maskImg.data, w, h, 24);
    if (!box) return;

    const srcImg = sctx.getImageData(0, 0, w, h);
    const patchImg = pctx.getImageData(0, 0, w, h);

    if (mode === 'lab') {
      applyLabBorderMatch(srcImg.data, patchImg.data, maskImg.data, w, h, box, strength);
    } else if (mode === 'mkl') {
      applyMklBorderMatch(srcImg.data, patchImg.data, maskImg.data, w, h, box, strength);
    } else if (mode === 'poisson') {
      applyPoissonSeamMatch(srcImg.data, patchImg.data, maskImg.data, w, h, box, strength);
    }

    pctx.putImageData(patchImg, 0, 0);
  } catch {
    // Gracefully skip pixel-level color match if canvas is CORS-tainted
  }
}
