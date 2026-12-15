import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

const WASM_CDN_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm';
const SEGMENTER_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

/**
 * PersonSegmenter.js
 * 
 * Lazily initializes MediaPipe Selfie ImageSegmenter to isolate the user / portrait
 * from their room/photo background for White Studio or Custom Background replacement.
 */
export class PersonSegmenter {
    constructor() {
        this.segmenter = null;
        this.isReady = false;
        this.isLoading = false;
        this.initPromise = null;
        this._runningMode = 'VIDEO';
        this._queue = Promise.resolve();
        this._maskCanvas = null;
        this._maskCtx = null;
        this._maskImageData = null;
    }

    async ensureInitialized() {
        if (this.isReady) return true;
        if (this.initPromise) return this.initPromise;

        this.isLoading = true;
        this.initPromise = (async () => {
            try {
                const filesetResolver = await FilesetResolver.forVisionTasks(WASM_CDN_URL);
                this.segmenter = await ImageSegmenter.createFromOptions(filesetResolver, {
                    baseOptions: {
                        modelAssetPath: SEGMENTER_MODEL_URL,
                        delegate: 'GPU',
                    },
                    runningMode: 'VIDEO',
                    outputCategoryMask: false,
                    outputConfidenceMasks: true,
                });
                this._runningMode = 'VIDEO';
                this.isReady = true;
                return true;
            } catch (err) {
                console.warn('Segmenter GPU failed, trying CPU mode...', err);
                try {
                    const filesetResolver = await FilesetResolver.forVisionTasks(WASM_CDN_URL);
                    this.segmenter = await ImageSegmenter.createFromOptions(filesetResolver, {
                        baseOptions: {
                            modelAssetPath: SEGMENTER_MODEL_URL,
                            delegate: 'CPU',
                        },
                        runningMode: 'VIDEO',
                        outputCategoryMask: false,
                        outputConfidenceMasks: true,
                    });
                    this._runningMode = 'VIDEO';
                    this.isReady = true;
                    return true;
                } catch (cpuErr) {
                    console.warn('Failed to initialize MediaPipe ImageSegmenter:', cpuErr);
                    return false;
                }
            } finally {
                this.isLoading = false;
            }
        })();

        return this.initPromise;
    }

    async segmentImage(imageElement) {
        const ok = await this.ensureInitialized();
        if (!ok || !this.segmenter || !imageElement) return null;

        const runTask = async () => {
            try {
                if (this._runningMode !== 'IMAGE') {
                    await this.segmenter.setOptions({ runningMode: 'IMAGE' });
                    this._runningMode = 'IMAGE';
                }
                const result = this.segmenter.segment(imageElement);
                const canvas = this._buildMaskCanvas(result);
                result?.close?.();
                return canvas;
            } catch (err) {
                console.warn('Image segmentation skipped (CORS or invalid image):', err);
                return null;
            } finally {
                try {
                    if (this._runningMode !== 'VIDEO') {
                        await this.segmenter.setOptions({ runningMode: 'VIDEO' });
                        this._runningMode = 'VIDEO';
                    }
                } catch {
                    // Ignore restore error
                }
            }
        };

        const queued = this._queue.then(runTask, runTask);
        this._queue = queued.catch(() => {});
        return queued;
    }

    segmentVideo(frameSource) {
        if (!this.isReady || !this.segmenter || !frameSource) {
            if (!this.isLoading && !this.initPromise) {
                this.ensureInitialized();
            }
            return null;
        }
        if ('readyState' in frameSource && frameSource.readyState < 2) {
            return null;
        }
        const fw = frameSource.videoWidth || frameSource.width || 0;
        const fh = frameSource.videoHeight || frameSource.height || 0;
        if (!fw || !fh || this._runningMode !== 'VIDEO') return null;

        try {
            const result = this.segmenter.segmentForVideo(frameSource, performance.now());
            const canvas = this._buildMaskCanvas(result);
            result?.close?.();
            return canvas;
        } catch {
            return null;
        }
    }

    _buildMaskCanvas(result) {
        const masks = result?.confidenceMasks;
        if (!masks || masks.length === 0) return null;

        const labels = this.segmenter?.getLabels?.() || [];
        let personIdx = labels.findIndex((l) => /person|selfie|foreground/i.test(l));
        if (personIdx < 0 || personIdx >= masks.length) {
            personIdx = masks.length > 1 ? 1 : 0;
        }

        const mask = masks[personIdx];
        const w = mask.width;
        const h = mask.height;
        if (!w || !h) return null;

        const floatData = mask.getAsFloat32Array();
        if (!floatData || floatData.length < w * h) return null;

        // Auto-detect polarity for single-mask models where index 0 might represent background
        let invert = false;
        if (masks.length === 1) {
            if (labels[0] && /background/i.test(labels[0])) {
                invert = true;
            } else {
                const cornerAvg = (
                    floatData[0] +
                    floatData[w - 1] +
                    floatData[(h - 1) * w] +
                    floatData[h * w - 1]
                ) / 4;
                const centerVal = floatData[Math.floor(h / 2) * w + Math.floor(w / 2)];
                if (cornerAvg > 0.65 && centerVal < 0.35) {
                    invert = true;
                }
            }
        }

        if (!this._maskCanvas) {
            this._maskCanvas = document.createElement('canvas');
            this._maskCtx = this._maskCanvas.getContext('2d');
        }
        if (this._maskCanvas.width !== w || this._maskCanvas.height !== h) {
            this._maskCanvas.width = w;
            this._maskCanvas.height = h;
            this._maskImageData = this._maskCtx.createImageData(w, h);
        }

        const imgData = this._maskImageData;
        const out = imgData.data;

        for (let i = 0; i < w * h; i++) {
            const rawConf = floatData[i];
            const conf = invert ? 1 - rawConf : rawConf;

            // Soft feathered matte around hair & shoulders
            let alpha = 0;
            if (conf >= 0.58) {
                alpha = 255;
            } else if (conf > 0.24) {
                const t = (conf - 0.24) / 0.34;
                alpha = Math.round(t * t * (3 - 2 * t) * 255);
            }

            const p = i * 4;
            out[p] = 255;
            out[p + 1] = 255;
            out[p + 2] = 255;
            out[p + 3] = alpha;
        }

        this._maskCtx.putImageData(imgData, 0, 0);
        return this._maskCanvas;
    }

    destroy() {
        this.segmenter?.close?.();
        this.segmenter = null;
        this._maskCanvas = null;
        this._maskCtx = null;
        this._maskImageData = null;
    }
}
