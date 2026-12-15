/**
 * lensMaskEngine.js
 *
 * Extracts an accurate dual-lens aperture alpha mask from any eyeglass frame image
 * (SVG, transparent PNG, or background-removed uploaded photo).
 *
 * Strategy:
 * 1. Primary (Pixel Flood-Fill): Downsamples the front frame image, flood-fills
 *    semi-transparent / empty regions from the outer border to mark exterior space,
 *    and isolates enclosed interior lens holes (Left & Right) via connected-component analysis.
 * 2. Fallback (Parametric Optical Shape): If a frame is half-rim, rimless, or has
 *    pre-darkened opaque lenses, builds a clean shape-matched anatomical contour
 *    anchored to the frame's calibrated bridge and hinge ratios, subtracting solid rim pixels.
 */

const lensMaskCache = new Map();

/**
 * Generates an offscreen canvas containing ONLY the left & right lens apertures
 * (white `#FFFFFF` inside lens openings, transparent `alpha = 0` everywhere else).
 *
 * @param {HTMLImageElement|HTMLCanvasElement|ImageBitmap} frontImg
 * @param {Object|null} glass
 * @returns {HTMLCanvasElement|null}
 */
export function extractLensMask(frontImg, glass = null) {
    if (!frontImg) return null;

    const iw = frontImg.naturalWidth || frontImg.width || 0;
    const ih = frontImg.naturalHeight || frontImg.height || 0;
    if (iw === 0 || ih === 0) return null;

    const cacheKey = glass?.id
        ? `${glass.id}:${glass.shape || ''}:${glass.calibration?.normalizedBridgeOffsetX ?? ''}:${iw}x${ih}`
        : null;

    if (cacheKey && lensMaskCache.has(cacheKey)) {
        return lensMaskCache.get(cacheKey);
    }

    // Downsample onto analysis canvas for sub-millisecond hole extraction
    const w = 240;
    const h = Math.max(60, Math.round((240 * ih) / iw));

    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = w;
    probeCanvas.height = h;
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
    probeCtx.drawImage(frontImg, 0, 0, w, h);

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = w;
    maskCanvas.height = h;
    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });

    try {
        const imgData = probeCtx.getImageData(0, 0, w, h);
        const data = imgData.data;

        const detectedMask = detectEnclosedLensHoles(data, w, h);
        if (detectedMask) {
            const outImg = maskCtx.createImageData(w, h);
            const outData = outImg.data;
            for (let idx = 0; idx < w * h; idx++) {
                if (detectedMask[idx]) {
                    const p = idx * 4;
                    outData[p] = 255;
                    outData[p + 1] = 255;
                    outData[p + 2] = 255;
                    outData[p + 3] = 255;
                }
            }
            maskCtx.putImageData(outImg, 0, 0);

            // Dilate slightly by 1px behind rim, then punch out solid opaque rim pixels
            // so coatings meet the inner edge of the rim with zero gap and zero spillover
            const finalMask = refineMaskWithRim(maskCanvas, probeCanvas, w, h, true);
            if (cacheKey) lensMaskCache.set(cacheKey, finalMask);
            return finalMask;
        }
    } catch (err) {
        console.warn('Pixel lens mask extraction fallback triggered:', err);
    }

    // Parametric fallback for rimless / half-rim / pre-tinted frames
    drawParametricLensMask(maskCtx, w, h, glass);
    const finalMask = refineMaskWithRim(maskCanvas, probeCanvas, w, h, false);
    if (cacheKey) lensMaskCache.set(cacheKey, finalMask);
    return finalMask;
}

/**
 * Clears cached lens masks (useful when recalibrating or deleting a frame).
 */
export function clearLensMaskCache() {
    lensMaskCache.clear();
}

/**
 * Flood-fills from all image borders through semi-transparent pixels (`alpha < 185`).
 * Enclosed interior components above minimum optical area are returned as a mask byte array.
 */
function detectEnclosedLensHoles(data, w, h) {
    const total = w * h;
    const isOpen = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
        // Open space or translucent lens interior (alpha < 185)
        if (data[i * 4 + 3] < 185) {
            isOpen[i] = 1;
        }
    }

    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const enqueue = (idx) => {
        if (!visited[idx] && isOpen[idx]) {
            visited[idx] = 1;
            queue[tail++] = idx;
        }
    };

    // Seed flood-fill from outer perimeter
    for (let x = 0; x < w; x++) {
        enqueue(x);
        enqueue((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
        enqueue(y * w);
        enqueue(y * w + (w - 1));
    }

    while (head < tail) {
        const curr = queue[head++];
        const cx = curr % w;
        const cy = (curr - cx) / w;

        if (cx > 0) enqueue(curr - 1);
        if (cx < w - 1) enqueue(curr + 1);
        if (cy > 0) enqueue(curr - w);
        if (cy < h - 1) enqueue(curr + w);
    }

    // Collect connected interior components (isOpen && !visited)
    const components = [];
    const compVisited = new Uint8Array(total);
    const compQueue = new Int32Array(total);

    for (let start = 0; start < total; start++) {
        if (!isOpen[start] || visited[start] || compVisited[start]) continue;

        let cHead = 0;
        let cTail = 0;
        compVisited[start] = 1;
        compQueue[cTail++] = start;

        let minX = w, maxX = 0, minY = h, maxY = 0;
        let sumX = 0;

        while (cHead < cTail) {
            const idx = compQueue[cHead++];
            const x = idx % w;
            const y = (idx - x) / w;
            sumX += x;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;

            const neighbors = [
                x > 0 ? idx - 1 : -1,
                x < w - 1 ? idx + 1 : -1,
                y > 0 ? idx - w : -1,
                y < h - 1 ? idx + w : -1,
            ];
            for (let n = 0; n < 4; n++) {
                const nb = neighbors[n];
                if (nb >= 0 && isOpen[nb] && !visited[nb] && !compVisited[nb]) {
                    compVisited[nb] = 1;
                    compQueue[cTail++] = nb;
                }
            }
        }

        const area = cTail;
        const boxW = maxX - minX + 1;
        const boxH = maxY - minY + 1;
        // Filter out tiny artifacts or nose-pad cutouts; a real lens occupies substantial frame area
        if (area >= total * 0.025 && boxW >= w * 0.14 && boxH >= h * 0.25) {
            components.push({
                pixels: compQueue.slice(0, cTail),
                area,
                centerX: sumX / area,
            });
        }
    }

    // Ensure we have both left and right lens holes (on left & right sides of the frame)
    if (components.length < 2) return null;

    components.sort((a, b) => b.area - a.area);
    const topTwo = components.slice(0, 2);
    const leftComp = topTwo.find((c) => c.centerX < w * 0.48);
    const rightComp = topTwo.find((c) => c.centerX > w * 0.52);

    if (!leftComp || !rightComp) return null;

    const mask = new Uint8Array(total);
    for (let i = 0; i < leftComp.pixels.length; i++) mask[leftComp.pixels[i]] = 1;
    for (let i = 0; i < rightComp.pixels.length; i++) mask[rightComp.pixels[i]] = 1;
    return mask;
}

/**
 * Subtracts solid opaque rim pixels from the mask (and optionally expands 1px first
 * so the coating meets the frame rim seamlessly without edge gaps).
 */
function refineMaskWithRim(rawMaskCanvas, probeCanvas, w, h, expandFirst) {
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d', { willReadFrequently: true });

    if (expandFirst) {
        ctx.drawImage(rawMaskCanvas, -1, 0);
        ctx.drawImage(rawMaskCanvas, 1, 0);
        ctx.drawImage(rawMaskCanvas, 0, -1);
        ctx.drawImage(rawMaskCanvas, 0, 1);
    }
    ctx.drawImage(rawMaskCanvas, 0, 0);

    try {
        const probeData = probeCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
        const maskImg = ctx.getImageData(0, 0, w, h);
        const maskData = maskImg.data;

        for (let i = 0; i < w * h; i++) {
            const p = i * 4;
            const frameAlpha = probeData[p + 3];
            // Exclude solid rim pixels and smoothly feather across anti-aliased inner edges
            if (frameAlpha >= 205) {
                maskData[p + 3] = 0;
            } else if (frameAlpha >= 130) {
                const factor = (205 - frameAlpha) / 75;
                maskData[p + 3] = Math.round(maskData[p + 3] * factor);
            }
        }
        ctx.putImageData(maskImg, 0, 0);
    } catch {
        // Return un-subtracted mask if pixel read fails
    }

    return out;
}

/**
 * Fallback shape-based dual-lens generator using calibrated bridge/hinge anchors.
 */
function drawParametricLensMask(ctx, w, h, glass) {
    const shape = glass?.shape || 'RECTANGLE';
    const cal = glass?.calibration;

    const bridgeX = (0.5 + (cal?.normalizedBridgeOffsetX || 0)) * w;
    const bridgeY = (0.5 + (cal?.normalizedBridgeOffsetY || 0)) * h;
    const leftEdgeX = (cal?.hingeLeftRatio ?? 0.08) * w;
    const rightEdgeX = (cal?.hingeRightRatio ?? 0.92) * w;

    const leftLensW = Math.max(w * 0.25, (bridgeX - leftEdgeX) * 0.78);
    const rightLensW = Math.max(w * 0.25, (rightEdgeX - bridgeX) * 0.78);
    const leftCx = (leftEdgeX + bridgeX) / 2 - w * 0.01;
    const rightCx = (rightEdgeX + bridgeX) / 2 + w * 0.01;
    const cy = bridgeY + h * 0.02;
    const lensH = h * 0.70;

    ctx.fillStyle = '#FFFFFF';
    drawSingleLensContour(ctx, leftCx, cy, leftLensW, lensH, shape, 'LEFT');
    drawSingleLensContour(ctx, rightCx, cy, rightLensW, lensH, shape, 'RIGHT');
}

function drawSingleLensContour(ctx, cx, cy, lw, lh, shape, side) {
    const hw = lw / 2;
    const hh = lh / 2;

    ctx.beginPath();
    if (shape === 'ROUND') {
        const r = Math.min(hw, hh);
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
    } else if (shape === 'AVIATOR') {
        const dir = side === 'LEFT' ? -1 : 1;
        ctx.moveTo(cx - hw * 0.85, cy - hh * 0.85);
        ctx.quadraticCurveTo(cx, cy - hh * 1.02, cx + hw * 0.85, cy - hh * 0.85);
        ctx.quadraticCurveTo(cx + hw * (side === 'LEFT' ? 0.95 : 1.05), cy + hh * 0.35, cx + dir * hw * 0.12, cy + hh * 0.98);
        ctx.quadraticCurveTo(cx - hw * (side === 'LEFT' ? 1.05 : 0.95), cy + hh * 0.45, cx - hw * 0.85, cy - hh * 0.85);
        ctx.closePath();
    } else if (shape === 'CAT_EYE') {
        const lift = side === 'LEFT' ? -1 : 1;
        ctx.moveTo(cx - hw, cy - hh * (lift < 0 ? 1.0 : 0.65));
        ctx.quadraticCurveTo(cx, cy - hh * 0.9, cx + hw, cy - hh * (lift > 0 ? 1.0 : 0.65));
        ctx.quadraticCurveTo(cx + hw * 0.95, cy + hh * 0.75, cx, cy + hh * 0.88);
        ctx.quadraticCurveTo(cx - hw * 0.95, cy + hh * 0.75, cx - hw, cy - hh * (lift < 0 ? 1.0 : 0.65));
        ctx.closePath();
    } else if (shape === 'GEOMETRIC') {
        ctx.moveTo(cx - hw * 0.62, cy - hh * 0.88);
        ctx.lineTo(cx + hw * 0.62, cy - hh * 0.88);
        ctx.lineTo(cx + hw, cy);
        ctx.lineTo(cx + hw * 0.62, cy + hh * 0.88);
        ctx.lineTo(cx - hw * 0.62, cy + hh * 0.88);
        ctx.lineTo(cx - hw, cy);
        ctx.closePath();
    } else {
        // RECTANGLE / SQUARE rounded optical bevel
        const radius = shape === 'SQUARE' ? Math.min(hw, hh) * 0.28 : Math.min(hw, hh) * 0.36;
        ctx.roundRect(cx - hw, cy - hh, lw, lh, radius);
    }
    ctx.fill();
}
