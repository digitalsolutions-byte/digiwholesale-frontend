import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { CanvasRenderer } from '../../infrastructure/renderer/CanvasRenderer';
import { ThreeDRenderer } from '../../infrastructure/renderer/ThreeDRenderer';
import { getCustom3DModelById } from '../../infrastructure/storage/customModels3dStorage';
import { FaceLandmarkDetector } from '../../infrastructure/detector/FaceLandmarkDetector';
import { PersonSegmenter } from '../../infrastructure/detector/PersonSegmenter';
import { removeBackground } from '../../infrastructure/image/removeBackground';
import { extractLensMask } from '../../infrastructure/image/lensMaskEngine';
import { calculateScale } from '../../domain/calculations/calculateScale';
import { calculatePose25D } from '../../domain/calculations/calculatePose25D';
import { detectFaceShape } from '../../domain/calculations/detectFaceShape';
import { calculateOpticalBiometrics, calculateFrameFit } from '../../domain/calculations/calculateOpticalBiometrics';
import { TemporalSmoothingFilter } from '../../domain/calculations/temporalSmoothing';
import {
    DEFAULT_TRYON_TRANSFORMS,
    DEFAULT_3D_TRYON_TRANSFORMS,
    DEFAULT_LENS_CONFIG,
    DEFAULT_BACKGROUND_CONFIG,
} from '../../config/defaults';
import { TRYON_MODES } from '../../constants';

/**
 * Loads an image with `crossOrigin = 'anonymous'` first (allowing pixel manipulation
 * & background removal), falling back automatically without `crossOrigin` if blocked by CORS.
 */
function loadImageSmart(src) {
    return new Promise((resolve) => {
        if (!src) return resolve(null);

        const tryLoad = (useCors) => {
            const img = new Image();
            if (useCors) {
                img.crossOrigin = 'anonymous';
            }
            img.onload = () => {
                if (!useCors) {
                    img._corsBlocked = true;
                }
                resolve(img);
            };
            img.onerror = () => {
                if (useCors && /^https?:\/\//i.test(src)) {
                    tryLoad(false);
                } else {
                    resolve(null);
                }
            };
            img.src = src;
        };

        tryLoad(true);
    });
}

/**
 * useGlassTryOn.js
 * 
 * Central coordinator with:
 * - Google MediaPipe Face Landmarker AI (478 3D Landmarks)
 * - Optional MediaPipe Selfie Segmentation for White / Custom Background replacement
 * - Resilient CORS fallback & immediate fallback anchoring on frame 1
 * - Ophthalmic Lens Simulator & 3D Projective Perspective
 * - Live 60 FPS Video Tracking Loop
 */
export function useGlassTryOn({ initialGlass = null, initialFaceUrl = null } = {}) {
    const canvasRef = useRef(null);
    const rendererRef = useRef(null);
    const threeRendererRef = useRef(null);
    const detectorRef = useRef(new FaceLandmarkDetector());
    const segmenterRef = useRef(new PersonSegmenter());
    const filterRef = useRef(new TemporalSmoothingFilter({ baseAlpha: 0.18, baseAngleAlpha: 0.16, maxAlpha: 0.90 }));
    const shapeBufferRef = useRef([]);

    const faceImgRef = useRef(null);
    const landmarksRef = useRef(null);
    const transformMatrixRef = useRef(null);
    const frontAspectRatioRef = useRef(null);
    const lastVideoTimeRef = useRef(-1);
    const isLiveVideoRef = useRef(false);
    const mirrorCanvasRef = useRef(null);
    const mirrorCtxRef = useRef(null);
    const lensMaskRef = useRef(null);
    const personMaskRef = useRef(null);
    const bgImageRef = useRef(null);
    const renderFrameRef = useRef(null);
    const loadedAnglesRef = useRef({
        front: null,
        left: null,
        right: null,
    });

    const [selectedGlass, setSelectedGlass] = useState(initialGlass);
    const [tryOnMode, setTryOnMode] = useState(TRYON_MODES.MODE_25D);
    const [faceSourceUrl, setFaceSourceUrl] = useState(initialFaceUrl);
    const [transforms, setTransforms] = useState(DEFAULT_TRYON_TRANSFORMS);
    const [transforms3d, setTransforms3d] = useState(DEFAULT_3D_TRYON_TRANSFORMS);
    const [lensConfig, setLensConfig] = useState(DEFAULT_LENS_CONFIG);
    const [backgroundConfig, setBackgroundConfig] = useState(DEFAULT_BACKGROUND_CONFIG);
    const [hideGlasses, setHideGlasses] = useState(false);
    const [showFaceMesh, setShowFaceMesh] = useState(false);
    const [mirrorCamera, setMirrorCamera] = useState(true);
    const [faceShapeInfo, setFaceShapeInfo] = useState(null);
    const [biometrics, setBiometrics] = useState(null);
    const [poseInfo, setPoseInfo] = useState({ yawDeg: 0, pitchDeg: 0, rollDeg: 0 });
    const [model3dLoadState, setModel3dLoadState] = useState({ glassId: null, status: 'idle', error: '' });
    const [isDragging, setIsDragging] = useState(false);
    const dragStartRef = useRef({ x: 0, y: 0, initialOffsetX: 0, initialOffsetY: 0 });
    const bgConfigRef = useRef(backgroundConfig);
    const mirrorCameraRef = useRef(mirrorCamera);
    const lastMirrorFlagRef = useRef(mirrorCamera);

    useEffect(() => {
        bgConfigRef.current = backgroundConfig;
    }, [backgroundConfig]);

    useEffect(() => {
        mirrorCameraRef.current = mirrorCamera;
    }, [mirrorCamera]);

    // Initialize renderer once canvas mounts
    useEffect(() => {
        if (canvasRef.current) {
            const renderer = new CanvasRenderer();
            renderer.initialize(canvasRef.current, { width: 640, height: 520 });
            rendererRef.current = renderer;
        }

        const seg = segmenterRef.current;
        return () => {
            if (rendererRef.current) {
                rendererRef.current.destroy();
                rendererRef.current = null;
            }
            if (threeRendererRef.current) {
                threeRendererRef.current.destroy();
                threeRendererRef.current = null;
            }
            seg?.destroy?.();
        };
    }, []);

    // Main 3D-Projected Rendering Trigger (pure DOM canvas render, zero React setState)
    const renderFrame = useCallback(() => {
        const renderer = rendererRef.current;
        if (!renderer || !canvasRef.current) return null;

        const faceImg = faceImgRef.current;
        const rawLandmarks = landmarksRef.current;
        const cw = renderer.width;

        // 1. Calculate 2.5D/3D Pose & Anatomical Anchors
        const pose = calculatePose25D(
            rawLandmarks,
            {
                offsetX: transforms.offsetX,
                offsetY: transforms.offsetY,
                rotationDeg: transforms.rotationDeg,
            },
            transformMatrixRef.current
        );

        // 2. Calculate Scale from Anatomical IPD / Eye Distance
        const eyeDistance = pose.eyeDistance || (cw * 0.22);
        const frameIPDRatio = selectedGlass?.frameWidthMm ? (selectedGlass.frameWidthMm / 63.5) : 2.18;
        const resolvedAspectRatio = frontAspectRatioRef.current || selectedGlass?.aspectRatio || 2.4;
        const scaleData = calculateScale(
            eyeDistance,
            frameIPDRatio,
            transforms.userScale,
            resolvedAspectRatio
        );

        // 3. Smooth Pose Coordinates to eliminate frame jitter
        const smoothed = filterRef.current.filter({
            ...pose,
            width: scaleData.width,
            height: scaleData.height,
        });

        // 4. Render Studio Background, Person Layer, and 2.5D or 3D-Projected Glasses
        const is3DMode = tryOnMode === TRYON_MODES.MODE_3D;
        const has3dSource = Boolean(selectedGlass?.model3dUrl || selectedGlass?.fileBuffer || selectedGlass?.isCustom3D);
        const activeGlassAssets = (hideGlasses || is3DMode) ? null : loadedAnglesRef.current;

        renderer.render(faceImg, activeGlassAssets, {
            x: smoothed.anchorX,
            y: smoothed.anchorY,
            width: smoothed.width,
            height: smoothed.height,
            rotation: smoothed.rollRad,
            yaw: smoothed.yawRad,
            yawDeg: smoothed.yawDeg ?? pose.yawDeg,
            pitch: smoothed.pitchRad,
            pitchDeg: smoothed.pitchDeg ?? pose.pitchDeg,
            scaleX: smoothed.scaleX,
            scaleY: smoothed.scaleY,
            perspectiveSkewY: smoothed.perspectiveSkewY,
            leftEar: smoothed.leftEar,
            rightEar: smoothed.rightEar,
            leftCheek: smoothed.leftCheek || pose.leftCheek,
            rightCheek: smoothed.rightCheek || pose.rightCheek,
            opacity: transforms.opacity,
            showShadow: transforms.showShadow,
            landmarks: rawLandmarks,
            showFaceMesh,
            calibration: selectedGlass?.calibration,
            lensMask: lensMaskRef.current,
            lensConfig,
            backgroundConfig,
            bgImageElement: bgImageRef.current,
            personMaskCanvas: personMaskRef.current,
        });

        if (is3DMode && threeRendererRef.current?.isAvailable && renderer.ctx) {
            const rendered3D = threeRendererRef.current.render({
                canvasWidth: renderer.width,
                canvasHeight: renderer.height,
                visible: !hideGlasses && has3dSource,
                x: smoothed.anchorX,
                y: smoothed.anchorY,
                width: smoothed.width,
                rotation: smoothed.rollRad,
                yaw: smoothed.yawRad,
                pitch: smoothed.pitchRad,
                depthZ: transforms3d.depthZ,
                pitchOffsetDeg: transforms3d.pitchOffsetDeg,
                yawOffsetDeg: transforms3d.yawOffsetDeg,
                headOccluder: transforms3d.headOccluder,
                opacity: transforms.opacity,
                showShadow: transforms.showShadow,
                lensConfig,
            });
            if (rendered3D) {
                threeRendererRef.current.compositeOnto(renderer.ctx, renderer.width, renderer.height);
            }
        }

        return {
            yawDeg: smoothed.yawDeg ?? pose.yawDeg,
            pitchDeg: smoothed.pitchDeg ?? pose.pitchDeg,
            rollDeg: smoothed.rollDeg ?? pose.rollDeg,
        };
    }, [transforms, transforms3d, lensConfig, backgroundConfig, hideGlasses, selectedGlass, showFaceMesh, tryOnMode]);

    useEffect(() => {
        renderFrameRef.current = renderFrame;
        renderFrame();
    }, [renderFrame]);

    // Preload & Background-Strip all angles ONLY when `selectedGlass` changes
    useEffect(() => {
        if (!selectedGlass || selectedGlass.isCustom3D) {
            loadedAnglesRef.current = { front: null, left: null, right: null };
            frontAspectRatioRef.current = null;
            lensMaskRef.current = null;
            renderFrameRef.current?.();
            return;
        }

        const multi = selectedGlass.images || selectedGlass.angles;
        const frontSrc = multi?.front || selectedGlass.imageUrl || selectedGlass.svg;
        const leftSrc = (multi?.left && multi.left !== frontSrc) ? multi.left : null;
        const rightSrc = (multi?.right && multi.right !== frontSrc) ? multi.right : null;

        const loadProcessedAngle = async (src) => {
            const img = await loadImageSmart(src);
            if (!img) return null;
            if (selectedGlass.autoRemoveBg === false || img._corsBlocked) {
                return img;
            }
            const threshold = selectedGlass?.calibration?.bgThreshold ?? 34;
            return removeBackground(img, { threshold, feather: 18 }) || img;
        };

        let isCancelled = false;

        Promise.all([
            loadProcessedAngle(frontSrc),
            loadProcessedAngle(leftSrc),
            loadProcessedAngle(rightSrc),
        ]).then(([frontCanvas, leftCanvas, rightCanvas]) => {
            if (isCancelled) return;
            const fw = frontCanvas?.naturalWidth || frontCanvas?.width || 0;
            const fh = frontCanvas?.naturalHeight || frontCanvas?.height || 0;
            frontAspectRatioRef.current = (!selectedGlass.isCustom && fw > 0 && fh > 0)
                ? Number((fw / fh).toFixed(3))
                : null;
            loadedAnglesRef.current = {
                front: frontCanvas,
                left: leftCanvas || null,
                right: rightCanvas || null,
            };
            lensMaskRef.current = frontCanvas ? extractLensMask(frontCanvas, selectedGlass) : null;
            renderFrameRef.current?.();
        });

        return () => {
            isCancelled = true;
        };
    }, [selectedGlass]);

    // Load & Normalize 3D Model (.GLB / .GLTF / .OBJ) when 3D Mode is active
    useEffect(() => {
        if (tryOnMode !== TRYON_MODES.MODE_3D || !selectedGlass) {
            return;
        }

        if (!threeRendererRef.current) {
            const tr = new ThreeDRenderer();
            tr.initialize({
                width: rendererRef.current?.width || 640,
                height: rendererRef.current?.height || 520,
            });
            threeRendererRef.current = tr;
        }

        const threeRenderer = threeRendererRef.current;
        const hasUrl = Boolean(selectedGlass.model3dUrl);
        const hasBuffer = Boolean(selectedGlass.fileBuffer);
        if (!hasUrl && !hasBuffer && !selectedGlass.isCustom3D) {
            threeRenderer.clearCurrentModel();
            renderFrameRef.current?.();
            return;
        }

        let cancelled = false;
        Promise.resolve()
            .then(async () => {
                let buffer = selectedGlass.fileBuffer || null;
                let mtlText = selectedGlass.mtlText || null;
                if (!buffer && selectedGlass.isCustom3D && selectedGlass.id) {
                    const stored = await getCustom3DModelById(selectedGlass.id);
                    buffer = stored?.fileBuffer || null;
                    mtlText = stored?.mtlText || mtlText;
                }

                return threeRenderer.loadModel({
                    cacheKey: `${selectedGlass.id}|${JSON.stringify(selectedGlass.calibration3d || {})}`,
                    url: selectedGlass.model3dUrl || null,
                    arrayBuffer: buffer,
                    mtlText,
                    format: selectedGlass.format || selectedGlass.model3dFormat || 'glb',
                    calibration3d: selectedGlass.calibration3d || null,
                    lensMeshNames: selectedGlass.lensMeshNames || null,
                });
            })
            .then((res) => {
                if (cancelled || res?.cancelled) return;
                setModel3dLoadState({ glassId: selectedGlass.id, status: 'ready', error: '' });
                renderFrameRef.current?.();
            })
            .catch((err) => {
                if (cancelled) return;
                console.warn('Failed to load 3D model asset:', err);
                setModel3dLoadState({
                    glassId: selectedGlass.id,
                    status: 'error',
                    error: err?.message || 'Unable to parse 3D model.',
                });
            });

        return () => {
            cancelled = true;
        };
    }, [tryOnMode, selectedGlass]);

    // Load Custom Background Image when backgroundConfig.imageUrl changes
    useEffect(() => {
        if (backgroundConfig.mode !== 'IMAGE' || !backgroundConfig.imageUrl) {
            bgImageRef.current = null;
            renderFrameRef.current?.();
            return;
        }

        let cancelled = false;
        loadImageSmart(backgroundConfig.imageUrl).then((img) => {
            if (cancelled) return;
            bgImageRef.current = img;
            renderFrameRef.current?.();
        });

        return () => {
            cancelled = true;
        };
    }, [backgroundConfig.mode, backgroundConfig.imageUrl]);

    // Segment static face photo whenever custom background mode is enabled
    useEffect(() => {
        if (backgroundConfig.mode === 'ORIGINAL') {
            personMaskRef.current = null;
            renderFrameRef.current?.();
            return;
        }

        const faceImg = faceImgRef.current;
        if (!faceImg || isLiveVideoRef.current || faceImg instanceof HTMLVideoElement) return;

        let cancelled = false;
        segmenterRef.current.segmentImage(faceImg).then((maskCanvas) => {
            if (cancelled) return;
            personMaskRef.current = maskCanvas;
            renderFrameRef.current?.();
        });

        return () => {
            cancelled = true;
        };
    }, [backgroundConfig.mode, faceSourceUrl]);

    // Continuous rolling buffer face shape detection
    const updateFaceShapeWithBuffer = useCallback((landmarks) => {
        if (!landmarks) return;

        const shapeResult = detectFaceShape(landmarks);
        if (!shapeResult) return;

        const buf = shapeBufferRef.current;
        buf.push(shapeResult);
        if (buf.length > 10) buf.shift();

        const counts = {};
        buf.forEach((s) => {
            counts[s.shape] = (counts[s.shape] || 0) + 1;
        });

        let dominantShape = shapeResult.shape;
        let maxCount = 0;
        Object.keys(counts).forEach((shp) => {
            if (counts[shp] > maxCount) {
                maxCount = counts[shp];
                dominantShape = shp;
            }
        });

        const finalProfile = buf.find((s) => s.shape === dominantShape) || shapeResult;
        setFaceShapeInfo(finalProfile);
    }, []);

    // Detect landmarks, biometrics & classify face shape for static images
    const processFaceMedia = useCallback(async (imgElement) => {
        if (!imgElement || !detectorRef.current) return;

        const cw = rendererRef.current?.width || 640;
        const ch = rendererRef.current?.height || 520;

        // Immediately seed calibrated fallback landmarks so glasses appear on Frame 1 while WASM loads
        if (!landmarksRef.current) {
            const fallback = detectorRef.current.getFallbackLandmarks(cw, ch);
            landmarksRef.current = fallback.landmarks;
            transformMatrixRef.current = null;
            filterRef.current.reset();
            renderFrameRef.current?.();
        }

        const detection = await detectorRef.current.detectImage(imgElement, cw, ch);
        if (faceImgRef.current !== imgElement) return;

        if (detection?.landmarks) {
            landmarksRef.current = detection.landmarks;
            transformMatrixRef.current = detection.transformationMatrix || null;
            shapeBufferRef.current = [];
            updateFaceShapeWithBuffer(detection.landmarks);
        }

        // Reset EMA filter on static photo so glasses snap cleanly to true facial landmarks
        filterRef.current.reset();
        const nextPose = renderFrameRef.current?.();
        if (nextPose) {
            setPoseInfo((prev) => (
                prev.yawDeg === nextPose.yawDeg && prev.pitchDeg === nextPose.pitchDeg && prev.rollDeg === nextPose.rollDeg
                    ? prev
                    : nextPose
            ));
            if (detection?.landmarks) {
                const bio = calculateOpticalBiometrics(detection.landmarks, nextPose.yawDeg);
                if (bio) {
                    setBiometrics((prev) => (
                        prev && prev.pdMm === bio.pdMm && prev.faceWidthMm === bio.faceWidthMm && prev.method === bio.method
                            ? prev
                            : bio
                    ));
                }
            }
        }

        // Also run person segmentation if custom background is currently active
        if (bgConfigRef.current?.mode !== 'ORIGINAL') {
            const maskCanvas = await segmenterRef.current.segmentImage(imgElement);
            if (faceImgRef.current === imgElement && maskCanvas) {
                personMaskRef.current = maskCanvas;
                renderFrameRef.current?.();
            }
        }
    }, [updateFaceShapeWithBuffer]);

    // Process live video frame directly from webcam feed (Real-Time 60 FPS)
    const processLiveVideoFrame = useCallback((videoElement) => {
        if (
            !videoElement ||
            !detectorRef.current ||
            videoElement.readyState < 2 ||
            videoElement.videoWidth === 0 ||
            videoElement.videoHeight === 0
        ) {
            return;
        }

        const videoTime = videoElement.currentTime;
        const shouldMirror = mirrorCameraRef.current;
        const mirrorChanged = lastMirrorFlagRef.current !== shouldMirror;

        // Avoid re-running EMA filter on duplicate webcam frames when RAF outpaces camera FPS
        if (!mirrorChanged && videoTime > 0 && videoTime === lastVideoTimeRef.current) {
            return;
        }
        lastVideoTimeRef.current = videoTime;
        if (mirrorChanged) {
            lastMirrorFlagRef.current = shouldMirror;
            filterRef.current.reset();
        }

        let frameSource = videoElement;
        if (shouldMirror) {
            if (!mirrorCanvasRef.current) {
                mirrorCanvasRef.current = document.createElement('canvas');
            }
            const mc = mirrorCanvasRef.current;
            if (mc.width !== videoElement.videoWidth || mc.height !== videoElement.videoHeight) {
                mc.width = videoElement.videoWidth;
                mc.height = videoElement.videoHeight;
                mirrorCtxRef.current = mc.getContext('2d');
            } else if (!mirrorCtxRef.current) {
                mirrorCtxRef.current = mc.getContext('2d');
            }
            const mctx = mirrorCtxRef.current;
            if (mctx) {
                mctx.save();
                mctx.translate(mc.width, 0);
                mctx.scale(-1, 1);
                mctx.drawImage(videoElement, 0, 0, mc.width, mc.height);
                mctx.restore();
                frameSource = mc;
            }
        }

        isLiveVideoRef.current = true;
        faceImgRef.current = frameSource;
        const cw = rendererRef.current?.width || 640;
        const ch = rendererRef.current?.height || 520;

        const frameKey = mirrorChanged ? performance.now() : videoTime;
        const detection = detectorRef.current.detectVideo(frameSource, cw, ch, frameKey);
        if (detection?.landmarks) {
            landmarksRef.current = detection.landmarks;
            transformMatrixRef.current = detection.transformationMatrix || null;
            updateFaceShapeWithBuffer(detection.landmarks);
        } else if (!landmarksRef.current) {
            landmarksRef.current = detectorRef.current.getFallbackLandmarks(cw, ch).landmarks;
            transformMatrixRef.current = null;
        }

        if (bgConfigRef.current?.mode !== 'ORIGINAL') {
            const segMask = segmenterRef.current.segmentVideo(frameSource);
            if (segMask) {
                personMaskRef.current = segMask;
            }
        } else {
            personMaskRef.current = null;
        }

        const nextPose = renderFrameRef.current?.();
        if (nextPose) {
            setPoseInfo((prev) => (
                prev.yawDeg === nextPose.yawDeg && prev.pitchDeg === nextPose.pitchDeg && prev.rollDeg === nextPose.rollDeg
                    ? prev
                    : nextPose
            ));
            if (detection?.landmarks && Math.abs(nextPose.yawDeg) <= 18) {
                const bio = calculateOpticalBiometrics(detection.landmarks, nextPose.yawDeg);
                if (bio) {
                    setBiometrics((prev) => (
                        prev && prev.pdMm === bio.pdMm && prev.faceWidthMm === bio.faceWidthMm && prev.method === bio.method
                            ? prev
                            : bio
                    ));
                }
            }
        }
    }, [updateFaceShapeWithBuffer]);

    // Load Face Image ONLY when `faceSourceUrl` changes
    useEffect(() => {
        isLiveVideoRef.current = false;
        transformMatrixRef.current = null;
        lastVideoTimeRef.current = -1;

        if (!faceSourceUrl) {
            faceImgRef.current = null;
            landmarksRef.current = null;
            personMaskRef.current = null;
            filterRef.current.reset();
            shapeBufferRef.current = [];
            renderFrameRef.current?.();
            return;
        }

        let cancelled = false;
        loadImageSmart(faceSourceUrl).then((img) => {
            if (cancelled) return;
            if (!img) {
                console.error('Failed to load face image:', faceSourceUrl);
                faceImgRef.current = null;
                landmarksRef.current = null;
                transformMatrixRef.current = null;
                renderFrameRef.current?.();
                return;
            }
            isLiveVideoRef.current = false;
            faceImgRef.current = img;
            landmarksRef.current = null;
            transformMatrixRef.current = null;
            personMaskRef.current = null;
            filterRef.current.reset();
            processFaceMedia(img);
        });

        return () => {
            cancelled = true;
        };
    }, [faceSourceUrl, processFaceMedia]);

    // Transform updates
    const updateTransform = useCallback((key, value) => {
        setTransforms((prev) => {
            let parsedVal = value;
            if (['userScale', 'offsetY', 'offsetX', 'rotationDeg', 'opacity'].includes(key)) {
                parsedVal = Number(value);
                if (isNaN(parsedVal)) {
                    parsedVal = prev[key] || 0;
                }
            }
            return {
                ...prev,
                [key]: parsedVal,
            };
        });
    }, []);

    const updateTransform3d = useCallback((key, value) => {
        setTransforms3d((prev) => ({
            ...prev,
            [key]: typeof prev[key] === 'boolean' ? Boolean(value) : (Number.isNaN(Number(value)) ? prev[key] : Number(value)),
        }));
    }, []);

    const resetTransforms = useCallback(() => {
        setTransforms(DEFAULT_TRYON_TRANSFORMS);
        setTransforms3d(DEFAULT_3D_TRYON_TRANSFORMS);
        filterRef.current.reset();
    }, []);

    // Ophthalmic lens & coating simulation updates
    const updateLensConfig = useCallback((key, value) => {
        setLensConfig((prev) => ({
            ...prev,
            presetId: 'CUSTOM',
            [key]: value,
        }));
    }, []);

    const applyLensPreset = useCallback((preset) => {
        if (!preset?.config) return;
        setLensConfig({
            ...DEFAULT_LENS_CONFIG,
            ...preset.config,
        });
    }, []);

    const resetLensConfig = useCallback(() => {
        setLensConfig(DEFAULT_LENS_CONFIG);
    }, []);

    // Studio background updates (White / Custom Color / Custom Uploaded Image)
    const applyBackgroundPreset = useCallback((preset) => {
        if (!preset) return;
        setBackgroundConfig({
            mode: preset.mode,
            color: preset.color || '#FFFFFF',
            imageUrl: preset.imageUrl || null,
            label: preset.label,
        });
    }, []);

    const setCustomBackgroundColor = useCallback((colorHex) => {
        setBackgroundConfig({
            mode: 'COLOR',
            color: colorHex || '#FFFFFF',
            imageUrl: null,
            label: colorHex?.toUpperCase() === '#FFFFFF' ? 'Pure White' : 'Custom Color',
        });
    }, []);

    const setCustomBackgroundImage = useCallback((dataUrl, label = 'Custom Background') => {
        if (!dataUrl) return;
        setBackgroundConfig({
            mode: 'IMAGE',
            color: '#FFFFFF',
            imageUrl: dataUrl,
            label,
        });
    }, []);

    const resetBackgroundConfig = useCallback(() => {
        setBackgroundConfig(DEFAULT_BACKGROUND_CONFIG);
    }, []);

    // Drag-to-position handlers on Canvas (Mouse & Touch supported)
    const handleDragStart = useCallback((clientX, clientY) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        setIsDragging(true);
        dragStartRef.current = {
            x: clientX - rect.left,
            y: clientY - rect.top,
            initialOffsetX: transforms.offsetX,
            initialOffsetY: transforms.offsetY,
        };
    }, [transforms.offsetX, transforms.offsetY]);

    const handleDragMove = useCallback((clientX, clientY) => {
        if (!isDragging || !canvasRef.current) return;
        const canvas = canvasRef.current;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        const currentX = clientX - rect.left;
        const currentY = clientY - rect.top;

        const scaleX = (rendererRef.current?.width || 640) / rect.width;
        const scaleY = (rendererRef.current?.height || 520) / rect.height;

        const dx = (currentX - dragStartRef.current.x) * scaleX;
        const dy = (currentY - dragStartRef.current.y) * scaleY;

        setTransforms((prev) => ({
            ...prev,
            offsetX: Math.max(-120, Math.min(120, Math.round(dragStartRef.current.initialOffsetX + dx))),
            offsetY: Math.max(-120, Math.min(120, Math.round(dragStartRef.current.initialOffsetY + dy))),
        }));
    }, [isDragging]);

    const handleMouseDown = useCallback((e) => {
        handleDragStart(e.clientX, e.clientY);
    }, [handleDragStart]);

    const handleMouseMove = useCallback((e) => {
        handleDragMove(e.clientX, e.clientY);
    }, [handleDragMove]);

    const handleMouseUp = useCallback(() => {
        setIsDragging(false);
    }, []);

    const handleTouchStart = useCallback((e) => {
        if (e.touches?.[0]) {
            handleDragStart(e.touches[0].clientX, e.touches[0].clientY);
        }
    }, [handleDragStart]);

    const handleTouchMove = useCallback((e) => {
        if (e.touches?.[0]) {
            handleDragMove(e.touches[0].clientX, e.touches[0].clientY);
        }
    }, [handleDragMove]);

    const handleWheel = useCallback((e) => {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.03 : 0.03;
        setTransforms((prev) => ({
            ...prev,
            userScale: Math.max(0.65, Math.min(1.45, Number((prev.userScale + delta).toFixed(2)))),
        }));
    }, []);

    const frameFit = useMemo(
        () => calculateFrameFit(biometrics, selectedGlass, faceShapeInfo),
        [biometrics, selectedGlass, faceShapeInfo]
    );

    const has3dAsset = Boolean(selectedGlass?.model3dUrl || selectedGlass?.fileBuffer || selectedGlass?.isCustom3D);
    const isLoading3dModel = Boolean(
        tryOnMode === TRYON_MODES.MODE_3D &&
        has3dAsset &&
        model3dLoadState.glassId !== selectedGlass?.id
    );
    const model3dError = (
        tryOnMode === TRYON_MODES.MODE_3D &&
        model3dLoadState.glassId === selectedGlass?.id &&
        model3dLoadState.status === 'error'
    ) ? model3dLoadState.error : '';

    const getSnapshotDataUrl = useCallback(() => {
        if (!rendererRef.current) return null;
        try {
            return rendererRef.current.toDataURL('image/png', 0.95);
        } catch (err) {
            console.warn('Snapshot export blocked by image CORS policy:', err);
            return null;
        }
    }, []);

    return {
        canvasRef,
        selectedGlass,
        setSelectedGlass,
        tryOnMode,
        setTryOnMode,
        isLoading3dModel,
        model3dError,
        faceSourceUrl,
        setFaceSourceUrl,
        transforms,
        updateTransform,
        resetTransforms,
        transforms3d,
        updateTransform3d,
        lensConfig,
        updateLensConfig,
        applyLensPreset,
        resetLensConfig,
        backgroundConfig,
        applyBackgroundPreset,
        setCustomBackgroundColor,
        setCustomBackgroundImage,
        resetBackgroundConfig,
        hideGlasses,
        setHideGlasses,
        showFaceMesh,
        setShowFaceMesh,
        mirrorCamera,
        setMirrorCamera,
        faceShapeInfo,
        biometrics,
        frameFit,
        poseInfo,
        processLiveVideoFrame,
        getSnapshotDataUrl,
        canvasEvents: {
            onMouseDown: handleMouseDown,
            onMouseMove: handleMouseMove,
            onMouseUp: handleMouseUp,
            onMouseLeave: handleMouseUp,
            onTouchStart: handleTouchStart,
            onTouchMove: handleTouchMove,
            onTouchEnd: handleMouseUp,
            onWheel: handleWheel,
        },
        isDragging,
    };
}
