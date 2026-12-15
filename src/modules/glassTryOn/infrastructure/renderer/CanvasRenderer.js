import { RendererInterface } from './RendererInterface';
import { ARC_COATINGS, MIRROR_COATINGS } from '../../constants';

/**
 * Converts #RGB or #RRGGBB hex string to rgba(r, g, b, alpha).
 */
function hexToRgba(hex, alpha = 1) {
    if (!hex || typeof hex !== 'string') return `rgba(30, 41, 59, ${alpha})`;
    let clean = hex.replace('#', '').trim();
    if (clean.length === 3) {
        clean = clean.split('').map((c) => c + c).join('');
    }
    if (clean.length !== 6) return `rgba(30, 41, 59, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
        return `rgba(30, 41, 59, ${alpha})`;
    }
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/**
 * Computes projective normalized horizontal coordinate P(r) under depth taper k.
 * Preserves endpoints P(0)=0 and P(1)=1 while expanding the nearer side.
 */
function projectHorizontalRatio(r, k) {
    const clamped = Math.max(0, Math.min(1, r));
    return clamped + (k * 0.5) * clamped * (1 - clamped);
}

function isDrawable(el) {
    if (!el) return false;
    if (el instanceof HTMLImageElement) {
        return el.complete && el.naturalWidth > 0 && el.naturalHeight > 0;
    }
    if (el instanceof HTMLVideoElement) {
        return el.readyState >= 2 && el.videoWidth > 0 && el.videoHeight > 0;
    }
    return (el.width || 0) > 0 && (el.height || 0) > 0;
}

/**
 * CanvasRenderer.js
 * 
 * HTML5 2.5D/3D Canvas rendering engine for Virtual Glass Try-On.
 * Features:
 * - Studio Background Replacement (Pure White, Custom Colors, Uploaded Background Images)
 * - 3D Perspective Foreshortening (scaleX/scaleY) & Projective Trapezoidal Warping
 * - Dynamic Head & Cheek Occlusion for Far-Side Temple Arms on Head Turns
 * - Anatomical Nose-Bridge & Cheek Contact Shadows
 * - Calibrated optical bridge saddle & tilt correction
 * - Ophthalmic Lens Simulator (Tints, Photochromic UV, Mirror, Pose-Reactive ARC)
 */
export class CanvasRenderer extends RendererInterface {
    constructor() {
        super();
        this.canvas = null;
        this.ctx = null;
        this.dpr = 1;
        this.width = 640;
        this.height = 520;
        // Reusable offscreen buffers for zero-allocation 60 FPS compositing & 3D strip warping
        this._lensLayerCanvas = null;
        this._lensLayerCtx = null;
        this._frontCompositeCanvas = null;
        this._frontCompositeCtx = null;
        this._warpedFrameCanvas = null;
        this._warpedFrameCtx = null;
        this._personCutoutCanvas = null;
        this._personCutoutCtx = null;
    }

    initialize(targetCanvas, options = {}) {
        if (!targetCanvas) return;
        this.canvas = targetCanvas;
        this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
        this.dpr = window.devicePixelRatio || 1;
        this.width = options.width || 640;
        this.height = options.height || 520;

        this._resizeCanvas();
    }

    _resizeCanvas() {
        if (!this.canvas || !this.ctx) return;
        this.canvas.width = this.width * this.dpr;
        this.canvas.height = this.height * this.dpr;
        this.canvas.style.aspectRatio = `${this.width} / ${this.height}`;
        this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    setSize(width, height) {
        this.width = width;
        this.height = height;
        this._resizeCanvas();
    }

    clear() {
        if (!this.ctx) return;
        this.ctx.clearRect(0, 0, this.width, this.height);
    }

    _ensureBuffer(canvasProp, ctxProp, w, h) {
        if (!this[canvasProp]) {
            this[canvasProp] = document.createElement('canvas');
            this[ctxProp] = this[canvasProp].getContext('2d');
        }
        if (this[canvasProp].width !== w || this[canvasProp].height !== h) {
            this[canvasProp].width = w;
            this[canvasProp].height = h;
        }
        return { canvas: this[canvasProp], ctx: this[ctxProp] };
    }

    _getCoverRect(element) {
        const cw = this.width;
        const ch = this.height;
        const iw = element.videoWidth || element.naturalWidth || element.width || cw;
        const ih = element.videoHeight || element.naturalHeight || element.height || ch;

        const scale = Math.max(cw / iw, ch / ih);
        const nw = iw * scale;
        const nh = ih * scale;
        const ox = (cw - nw) / 2;
        const oy = (ch - nh) / 2;
        return { ox, oy, nw, nh };
    }

    /**
     * Render the studio backdrop, person/face layer, and 3D-projected glasses assembly.
     */
    render(faceElement, glassImageOrAssets, transformParams = {}) {
        if (!this.ctx || !this.canvas) return;

        this.ctx.save();
        this.clear();

        const bgConfig = transformParams.backgroundConfig;
        const bgImageElement = transformParams.bgImageElement;
        const personMaskCanvas = transformParams.personMaskCanvas;
        const hasCustomBg = bgConfig && bgConfig.mode !== 'ORIGINAL';

        // 1. Paint Studio Background (White, Custom Color, Uploaded Image, or Default Dark Studio)
        if (bgConfig?.mode === 'IMAGE' && isDrawable(bgImageElement)) {
            const { ox, oy, nw, nh } = this._getCoverRect(bgImageElement);
            this.ctx.drawImage(bgImageElement, ox, oy, nw, nh);
        } else if (hasCustomBg) {
            this.ctx.fillStyle = bgConfig.color || '#FFFFFF';
            this.ctx.fillRect(0, 0, this.width, this.height);
        } else {
            this.ctx.fillStyle = '#0F172A';
            this.ctx.fillRect(0, 0, this.width, this.height);
        }

        // 2. Draw Face / Live Video Stream (with Person Segmentation Cutout when Custom Background active)
        if (isDrawable(faceElement)) {
            if (hasCustomBg && isDrawable(personMaskCanvas)) {
                this._drawSegmentedPerson(faceElement, personMaskCanvas);
            } else {
                this._drawFace(faceElement);
            }
        }

        // 3. Optional Face Landmark Mesh Wireframe Overlay
        if (transformParams.showFaceMesh && transformParams.landmarks) {
            this._drawFaceMesh(transformParams.landmarks);
        }

        // 4. Draw 3D-Projected Glasses Assembly (Front Frame + Side Temple Arms + Simulated Lenses)
        if (glassImageOrAssets && transformParams.x !== undefined && transformParams.y !== undefined) {
            this._draw25DFrameAssembly(glassImageOrAssets, transformParams);
        }

        this.ctx.restore();
    }

    _drawFace(faceElement) {
        const { ox, oy, nw, nh } = this._getCoverRect(faceElement);
        this.ctx.drawImage(faceElement, ox, oy, nw, nh);
    }

    _drawSegmentedPerson(faceElement, personMaskCanvas) {
        const { canvas: cutCanvas, ctx: pCtx } = this._ensureBuffer(
            '_personCutoutCanvas',
            '_personCutoutCtx',
            this.width,
            this.height
        );

        const { ox, oy, nw, nh } = this._getCoverRect(faceElement);
        pCtx.save();
        pCtx.globalCompositeOperation = 'source-over';
        pCtx.clearRect(0, 0, this.width, this.height);
        pCtx.drawImage(faceElement, ox, oy, nw, nh);

        pCtx.globalCompositeOperation = 'destination-in';
        pCtx.imageSmoothingEnabled = true;
        pCtx.imageSmoothingQuality = 'high';
        pCtx.drawImage(personMaskCanvas, ox, oy, nw, nh);
        pCtx.restore();

        this.ctx.drawImage(cutCanvas, 0, 0, this.width, this.height);
    }

    _drawFaceMesh(landmarks) {
        if (!Array.isArray(landmarks) || landmarks.length === 0) return;

        this.ctx.save();
        this.ctx.fillStyle = 'rgba(99, 102, 241, 0.80)';
        this.ctx.strokeStyle = 'rgba(99, 102, 241, 0.30)';
        this.ctx.lineWidth = 1;

        landmarks.forEach((pt) => {
            if (!pt) return;
            this.ctx.beginPath();
            this.ctx.arc(pt.x, pt.y, 1.8, 0, Math.PI * 2);
            this.ctx.fill();
        });

        this.ctx.restore();
    }

    /**
     * Builds the masked ophthalmic lens overlay (tint, photochromic, mirror, ARC glare)
     * in the exact pixel coordinate space of `lensMask`.
     */
    _buildLensOverlayCanvas(lensMask, lensConfig, yawDeg = 0, pitchDeg = 0) {
        if (!isDrawable(lensMask) || !lensConfig) return null;

        const hasTint = lensConfig.tintMode && lensConfig.tintMode !== 'NONE' && (lensConfig.tintOpacity || 0) > 0;
        const hasPhotochromic = (lensConfig.photochromicUV || 0) > 0;
        const hasArc = lensConfig.arcCoating && lensConfig.arcCoating !== 'NONE';
        const hasMirror = lensConfig.mirrorCoating && lensConfig.mirrorCoating !== 'NONE';

        if (!hasTint && !hasPhotochromic && !hasArc && !hasMirror) {
            return null;
        }

        const lw = lensMask.width;
        const lh = lensMask.height;
        if (!lw || !lh) return null;

        const { canvas: layerCanvas, ctx: lctx } = this._ensureBuffer('_lensLayerCanvas', '_lensLayerCtx', lw, lh);
        lctx.save();
        lctx.globalCompositeOperation = 'source-over';
        lctx.clearRect(0, 0, lw, lh);

        // 1. Photochromic UV Transition Layer
        if (hasPhotochromic) {
            const uv = Math.max(0, Math.min(1, lensConfig.photochromicUV));
            const photoAlpha = 0.06 + uv * 0.78;
            lctx.fillStyle = hexToRgba(lensConfig.photochromicColor || '#1F2937', photoAlpha);
            lctx.fillRect(0, 0, lw, lh);
        }

        // 2. Prescription Solid / Gradient Tint Layer
        if (hasTint) {
            const op = Math.max(0, Math.min(0.92, lensConfig.tintOpacity));
            if (lensConfig.tintMode === 'GRADIENT') {
                const grad = lctx.createLinearGradient(0, lh * 0.08, 0, lh * 0.92);
                grad.addColorStop(0, hexToRgba(lensConfig.tintColor, op));
                grad.addColorStop(0.55, hexToRgba(lensConfig.tintColor, op * 0.55));
                grad.addColorStop(1, hexToRgba(lensConfig.tintBottomColor || lensConfig.tintColor, Math.max(0.04, op * 0.16)));
                lctx.fillStyle = grad;
            } else {
                lctx.fillStyle = hexToRgba(lensConfig.tintColor, op);
            }
            lctx.fillRect(0, 0, lw, lh);
        }

        // 3. Metallic Flash Mirror Coating
        if (hasMirror) {
            const mirrorSpec = MIRROR_COATINGS.find((m) => m.id === lensConfig.mirrorCoating);
            if (mirrorSpec) {
                const mIntensity = Math.max(0.1, Math.min(1, lensConfig.mirrorIntensity ?? 0.7));
                const shiftX = (yawDeg / 45) * lw * 0.16;
                const shiftY = (pitchDeg / 35) * lh * 0.12;

                lctx.save();
                lctx.globalAlpha = mIntensity;
                const mirrorGrad = lctx.createLinearGradient(
                    lw * 0.1 + shiftX,
                    shiftY,
                    lw * 0.9 + shiftX,
                    lh + shiftY
                );
                mirrorGrad.addColorStop(0, mirrorSpec.colorB);
                mirrorGrad.addColorStop(0.32, mirrorSpec.colorA);
                mirrorGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.78)');
                mirrorGrad.addColorStop(0.68, mirrorSpec.colorA);
                mirrorGrad.addColorStop(1, mirrorSpec.colorB);
                lctx.fillStyle = mirrorGrad;
                lctx.fillRect(0, 0, lw, lh);
                lctx.restore();
            }
        }

        // 4. Pose-Reactive Anti-Reflective Coating (ARC) Specular Glare
        if (hasArc) {
            const arcSpec = ARC_COATINGS.find((a) => a.id === lensConfig.arcCoating);
            if (arcSpec) {
                const arcAlpha = Math.max(0.15, Math.min(1, lensConfig.arcIntensity ?? 0.65));
                const glareShiftX = (yawDeg / 45) * lw * 0.18;
                const glareShiftY = (pitchDeg / 35) * lh * 0.18;

                lctx.save();
                lctx.globalAlpha = arcAlpha;

                const lensCenters = [lw * 0.27, lw * 0.73];
                for (let idx = 0; idx < lensCenters.length; idx++) {
                    const cx = lensCenters[idx] + glareShiftX;
                    const cy = lh * 0.45 + glareShiftY;

                    const glareGrad = lctx.createLinearGradient(
                        cx - lw * 0.14,
                        cy - lh * 0.38,
                        cx + lw * 0.14,
                        cy + lh * 0.38
                    );
                    glareGrad.addColorStop(0, 'transparent');
                    glareGrad.addColorStop(0.28, arcSpec.secondary);
                    glareGrad.addColorStop(0.46, arcSpec.primary);
                    glareGrad.addColorStop(0.54, 'rgba(255, 255, 255, 0.22)');
                    glareGrad.addColorStop(0.66, arcSpec.secondary);
                    glareGrad.addColorStop(1, 'transparent');

                    lctx.fillStyle = glareGrad;
                    lctx.beginPath();
                    lctx.ellipse(cx, cy, lw * 0.18, lh * 0.46, -0.35, 0, Math.PI * 2);
                    lctx.fill();
                }
                lctx.restore();
            }
        }

        // 5. Clip ALL composite layers cleanly to the exact lens apertures
        lctx.globalCompositeOperation = 'destination-in';
        lctx.drawImage(lensMask, 0, 0, lw, lh);
        lctx.restore();

        return layerCanvas;
    }

    /**
     * Composites frontImg + lensOverlayCanvas and applies axis-aligned 3D trapezoidal
     * projective strip warping into an offscreen buffer (zero overlap seams, zero hairlines).
     */
    _buildWarpedFrontBuffer(frontImg, lensOverlayCanvas, {
        effWidth,
        effHeight,
        bridgeOffX,
        bridgeOffY,
        perspectiveSkewY,
    }) {
        const srcW = Math.max(120, Math.round(effWidth * 1.4));
        const srcH = Math.max(50, Math.round(effHeight * 1.4));

        // 1. Composite frame + lens simulation onto clean source buffer
        const { canvas: compCanvas, ctx: compCtx } = this._ensureBuffer(
            '_frontCompositeCanvas',
            '_frontCompositeCtx',
            srcW,
            srcH
        );
        compCtx.clearRect(0, 0, srcW, srcH);
        compCtx.drawImage(frontImg, 0, 0, srcW, srcH);
        if (lensOverlayCanvas) {
            compCtx.drawImage(lensOverlayCanvas, 0, 0, srcW, srcH);
        }

        const k = Math.max(-0.42, Math.min(0.42, perspectiveSkewY || 0));
        const baseOriginX = -(0.5 + bridgeOffX) * effWidth;
        const baseOriginY = -(0.5 + bridgeOffY) * effHeight;

        // If head is near front-facing, return flat composite directly for razor-sharp rendering
        if (Math.abs(k) < 0.025) {
            return {
                image: compCanvas,
                drawX: baseOriginX,
                drawY: baseOriginY,
                drawW: effWidth,
                drawH: effHeight,
            };
        }

        // 2. Projective multi-strip warp onto axis-aligned buffer (contiguous integer destination columns)
        const maxDepthScale = 1 + Math.abs(k) * 0.55;
        const targetW = Math.max(40, Math.round(effWidth));
        const targetH = Math.max(24, Math.ceil(effHeight * maxDepthScale + 4));
        const bridgeCanvasY = -baseOriginY * maxDepthScale;

        const { canvas: warpedCanvas, ctx: wCtx } = this._ensureBuffer(
            '_warpedFrameCanvas',
            '_warpedFrameCtx',
            targetW,
            targetH
        );
        wCtx.clearRect(0, 0, targetW, targetH);
        wCtx.imageSmoothingEnabled = true;
        wCtx.imageSmoothingQuality = 'high';

        const STRIPS = 32;
        for (let i = 0; i < STRIPS; i++) {
            const r0 = i / STRIPS;
            const r1 = (i + 1) / STRIPS;
            const rMid = (r0 + r1) * 0.5;
            const uMid = rMid - 0.5;

            const depthScale = 1 - k * uMid;

            const sx = r0 * srcW;
            const sw = (r1 - r0) * srcW;

            const dx0 = Math.round(projectHorizontalRatio(r0, k) * targetW);
            const dx1 = i === STRIPS - 1 ? targetW : Math.round(projectHorizontalRatio(r1, k) * targetW);
            const dw = dx1 - dx0;
            if (dw <= 0) continue;

            const dh = effHeight * depthScale;
            const dy = bridgeCanvasY + baseOriginY * depthScale;

            wCtx.drawImage(compCanvas, sx, 0, sw, srcH, dx0, dy, dw, dh);
        }

        const bridgeRatio = 0.5 + bridgeOffX;
        const bridgeCanvasX = projectHorizontalRatio(bridgeRatio, k) * targetW;

        return {
            image: warpedCanvas,
            drawX: -bridgeCanvasX,
            drawY: -bridgeCanvasY,
            drawW: targetW,
            drawH: targetH,
        };
    }

    /**
     * Draws anatomical soft contact shadow beneath the nose bridge and rims.
     */
    _drawNoseContactShadow(x, y, effWidth, effHeight, totalRotation, yawDeg, pitchDeg) {
        const shiftX = -yawDeg * 0.22;
        const shiftY = effHeight * 0.09 + pitchDeg * 0.10;

        this.ctx.save();
        this.ctx.translate(x + shiftX, y + shiftY);
        this.ctx.rotate(totalRotation);

        const rx = effWidth * 0.14;
        const ry = effHeight * 0.14;
        const grad = this.ctx.createRadialGradient(0, 0, ry * 0.15, 0, 0, Math.max(rx, ry));
        grad.addColorStop(0, 'rgba(15, 23, 42, 0.24)');
        grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.10)');
        grad.addColorStop(1, 'rgba(15, 23, 42, 0)');

        this.ctx.fillStyle = grad;
        this.ctx.beginPath();
        this.ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
    }

    /**
     * Renders 3D-Projected Glasses + Ophthalmic Lens Overlay:
     * - Applies horizontal/vertical foreshortening & trapezoidal perspective warping
     * - Applies dynamic cheek/skull occlusion for the far-side temple arm
     * - Draws anatomical nose-bridge contact shadow + directional drop shadow
     */
    _draw25DFrameAssembly(glassAssets, {
        x = 0,
        y = 0,
        width = 200,
        height = 80,
        rotation = 0,
        opacity = 1.0,
        yawDeg = 0,
        pitchDeg = 0,
        scaleX = 1.0,
        scaleY = 1.0,
        perspectiveSkewY = 0,
        leftEar = null,
        rightEar = null,
        leftCheek = null,
        rightCheek = null,
        calibration = null,
        lensMask = null,
        lensConfig = null,
        showShadow = true,
    }) {
        const frontImg = glassAssets?.front || (glassAssets?.getContext ? glassAssets : (glassAssets instanceof HTMLImageElement ? glassAssets : null));
        const leftArmImg = (glassAssets?.left && glassAssets.left !== frontImg && isDrawable(glassAssets.left)) ? glassAssets.left : null;
        const rightArmImg = (glassAssets?.right && glassAssets.right !== frontImg && isDrawable(glassAssets.right)) ? glassAssets.right : null;

        if (!isDrawable(frontImg)) return;

        // Apply calibrated optical offsets and photo tilt correction
        const bridgeOffX = typeof calibration?.normalizedBridgeOffsetX === 'number' ? calibration.normalizedBridgeOffsetX : 0;
        const bridgeOffY = typeof calibration?.normalizedBridgeOffsetY === 'number' ? calibration.normalizedBridgeOffsetY : 0;
        let totalRotation = rotation;
        if (typeof calibration?.tiltAngleDeg === 'number' && calibration.tiltAngleDeg !== 0) {
            totalRotation -= (calibration.tiltAngleDeg * Math.PI) / 180;
        }

        // Foreshortened 2D dimensions from true 3D IPD scale
        const effWidth = Math.max(40, width * (scaleX || 1.0));
        const effHeight = Math.max(20, height * (scaleY || 1.0));

        const lensOverlayCanvas = this._buildLensOverlayCanvas(lensMask, lensConfig, yawDeg, pitchDeg);
        const warpedFront = this._buildWarpedFrontBuffer(frontImg, lensOverlayCanvas, {
            effWidth,
            effHeight,
            bridgeOffX,
            bridgeOffY,
            perspectiveSkewY,
        });

        const isCorsMultiply = Boolean(frontImg._corsBlocked);

        // Subtle anatomical nose-bridge contact shadow under frame
        if (showShadow && !isCorsMultiply) {
            this._drawNoseContactShadow(x, y, effWidth, effHeight, totalRotation, yawDeg, pitchDeg);
        }

        const drawFrontFrameAndLenses = () => {
            this.ctx.save();
            this.ctx.translate(x, y);
            this.ctx.rotate(totalRotation);
            this.ctx.globalAlpha = opacity;

            if (isCorsMultiply) {
                this.ctx.globalCompositeOperation = 'multiply';
            } else if (showShadow) {
                this.ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
                this.ctx.shadowBlur = 8;
                this.ctx.shadowOffsetX = Math.round(-yawDeg * 0.14);
                this.ctx.shadowOffsetY = Math.round(4 + pitchDeg * 0.08);
            }

            this.ctx.drawImage(
                warpedFront.image,
                warpedFront.drawX,
                warpedFront.drawY,
                warpedFront.drawW,
                warpedFront.drawH
            );

            this.ctx.restore();
        };

        // SINGLE IMAGE CHECK: If no side temple arms exist, render warped front frame + lenses
        if (!leftArmImg && !rightArmImg) {
            drawFrontFrameAndLenses();
            return;
        }

        // 3-PIECE ASSEMBLY: Compute 3D-warped Hinge Endpoints so temple arms stay glued to warped rims
        const k = Math.max(-0.42, Math.min(0.42, perspectiveSkewY || 0));
        const cosR = Math.cos(totalRotation);
        const sinR = Math.sin(totalRotation);
        const leftRatio = calibration?.hingeLeftRatio ?? 0.08;
        const rightRatio = calibration?.hingeRightRatio ?? 0.92;
        const leftYRatio = calibration?.hingeLeftYRatio ?? 0.48;
        const rightYRatio = calibration?.hingeRightYRatio ?? 0.48;

        const leftDepthScale = 1 - k * (leftRatio - 0.5);
        const rightDepthScale = 1 - k * (rightRatio - 0.5);

        const bridgeRatio = 0.5 + bridgeOffX;
        const bridgeProjectedX = projectHorizontalRatio(bridgeRatio, k) * effWidth;
        const localLeftHingeX = projectHorizontalRatio(leftRatio, k) * effWidth - bridgeProjectedX;
        const localLeftHingeY = ((leftYRatio - 0.5 - bridgeOffY) * effHeight) * leftDepthScale;
        const localRightHingeX = projectHorizontalRatio(rightRatio, k) * effWidth - bridgeProjectedX;
        const localRightHingeY = ((rightYRatio - 0.5 - bridgeOffY) * effHeight) * rightDepthScale;

        const hingeLeft = {
            x: x + (localLeftHingeX * cosR - localLeftHingeY * sinR),
            y: y + (localLeftHingeX * sinR + localLeftHingeY * cosR),
        };

        const hingeRight = {
            x: x + (localRightHingeX * cosR - localRightHingeY * sinR),
            y: y + (localRightHingeX * sinR + localRightHingeY * cosR),
        };

        const drawTempleArm = (armImg, hingePt, earPt, side) => {
            if (!isDrawable(armImg) || !earPt) return;

            const isFarSide = (side === 'RIGHT' && yawDeg > 6) || (side === 'LEFT' && yawDeg < -6);
            let armOpacity = opacity;
            if (isFarSide) {
                const absYaw = Math.abs(yawDeg);
                const occlusionFactor = Math.max(0, 1 - Math.max(0, absYaw - 10) / 14);
                armOpacity *= occlusionFactor;
                if (armOpacity <= 0.03) return;
            }

            const dx = earPt.x - hingePt.x;
            const dy = earPt.y - hingePt.y;
            const len = Math.sqrt(dx * dx + dy * dy);
            if (len < 8) return;

            const angle = Math.atan2(dy, dx);
            const depthScale = side === 'LEFT' ? leftDepthScale : rightDepthScale;
            const armH = Math.max(12, effHeight * 0.28 * depthScale);

            this.ctx.save();
            if (isFarSide) {
                this.ctx.beginPath();
                if (side === 'RIGHT') {
                    const boundaryX = Math.max(hingePt.x, rightCheek?.x ?? hingePt.x);
                    this.ctx.rect(boundaryX, 0, this.width - boundaryX, this.height);
                } else {
                    const boundaryX = Math.min(hingePt.x, leftCheek?.x ?? hingePt.x);
                    this.ctx.rect(0, 0, boundaryX, this.height);
                }
                this.ctx.clip();
            }

            this.ctx.translate(hingePt.x, hingePt.y);
            this.ctx.rotate(angle);
            this.ctx.globalAlpha = armOpacity;
            this.ctx.drawImage(armImg, 0, -armH / 2, len, armH);
            this.ctx.restore();
        };

        if (yawDeg > 5) {
            drawTempleArm(rightArmImg, hingeRight, rightEar, 'RIGHT');
            drawFrontFrameAndLenses();
            drawTempleArm(leftArmImg, hingeLeft, leftEar, 'LEFT');
        } else if (yawDeg < -5) {
            drawTempleArm(leftArmImg, hingeLeft, leftEar, 'LEFT');
            drawFrontFrameAndLenses();
            drawTempleArm(rightArmImg, hingeRight, rightEar, 'RIGHT');
        } else {
            drawTempleArm(leftArmImg, hingeLeft, leftEar, 'LEFT');
            drawTempleArm(rightArmImg, hingeRight, rightEar, 'RIGHT');
            drawFrontFrameAndLenses();
        }
    }

    toDataURL(format = 'image/png', quality = 0.95) {
        if (!this.canvas) return null;
        return this.canvas.toDataURL(format, quality);
    }

    destroy() {
        this.clear();
        this.canvas = null;
        this.ctx = null;
        this._lensLayerCanvas = null;
        this._lensLayerCtx = null;
        this._frontCompositeCanvas = null;
        this._frontCompositeCtx = null;
        this._warpedFrameCanvas = null;
        this._warpedFrameCtx = null;
        this._personCutoutCanvas = null;
        this._personCutoutCtx = null;
    }
}
