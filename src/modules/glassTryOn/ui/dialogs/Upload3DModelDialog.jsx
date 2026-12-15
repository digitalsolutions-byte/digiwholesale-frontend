import { useState, useRef, useEffect, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
    FRAME_CATEGORIES,
    FRAME_SHAPES,
    LENS_PRESETS,
    SAMPLE_3D_MODEL_FILES,
} from '../../constants';
import {
    DEFAULT_CALIBRATION_3D,
    load3DModelAsset,
    prepareAndInspect3DGroup,
    buildNormalizedEyewearHierarchy,
    applyVisualConfigsTo3DGroup,
    disposeObject3D,
} from '../../infrastructure/renderer/model3dUtils';

const PREVIEW_COATINGS = ['CLEAR', 'GREEN_ARC', 'BLUE_CUT', 'SOLID_TINT', 'MIRROR'];

export default function Upload3DModelDialog({
    isOpen,
    onClose,
    onAdd3DModel,
}) {
    const [modelName, setModelName] = useState('');
    const [brand, setBrand] = useState('Custom 3D');
    const [category, setCategory] = useState('FRAME');
    const [shape, setShape] = useState('RECTANGLE');
    const [frameWidthMm, setFrameWidthMm] = useState(140);
    const [bridgeWidthMm, setBridgeWidthMm] = useState(18);
    const [price, setPrice] = useState(0);

    const [fileMeta, setFileMeta] = useState(null); // { format, fileName, arrayBuffer, mtlText }
    const [detectedMeshes, setDetectedMeshes] = useState([]);
    const [lensMeshNames, setLensMeshNames] = useState([]);
    const [calibration3d, setCalibration3d] = useState(DEFAULT_CALIBRATION_3D);
    const [previewLensPreset, setPreviewLensPreset] = useState('CLEAR');
    const [showGuides, setShowGuides] = useState(true);
    const [isLoadingFile, setIsLoadingFile] = useState(false);
    const [loadError, setLoadError] = useState('');

    const viewportRef = useRef(null);
    const sceneRefs = useRef({
        renderer: null,
        scene: null,
        camera: null,
        controls: null,
        envRT: null,
        guidesGroup: null,
        modelMount: null,
        wrapperGroup: null,
        updateCalFn: null,
        animId: null,
    });
    const modelInputRef = useRef(null);
    const mtlInputRef = useRef(null);

    const clearPreviewSceneModel = useCallback(() => {
        const s = sceneRefs.current;
        if (s.wrapperGroup && s.modelMount) {
            s.modelMount.remove(s.wrapperGroup);
            disposeObject3D(s.wrapperGroup);
        }
        s.wrapperGroup = null;
        s.updateCalFn = null;
    }, []);

    // Setup Three.js Interactive Viewport when modal mounts
    useEffect(() => {
        if (!isOpen || !viewportRef.current) return;

        const container = viewportRef.current;
        const width = container.clientWidth || 440;
        const height = container.clientHeight || 340;

        let renderer;
        try {
            renderer = new THREE.WebGLRenderer({
                alpha: true,
                antialias: true,
                preserveDrawingBuffer: true,
            });
        } catch (err) {
            console.warn('3D preview WebGL unavailable:', err);
            return;
        }

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.1;

        container.innerHTML = '';
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(renderer);
        const roomEnv = new RoomEnvironment();
        const envRT = pmrem.fromScene(roomEnv, 0.04);
        scene.environment = envRT.texture;
        roomEnv.dispose();
        pmrem.dispose();

        const ambient = new THREE.AmbientLight(0xffffff, 0.9);
        const key = new THREE.DirectionalLight(0xffffff, 1.35);
        key.position.set(-2, 3, 4);
        const rim = new THREE.DirectionalLight(0xe0f2fe, 0.7);
        rim.position.set(2, -1, -3);
        scene.add(ambient, key, rim);

        const camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 50);
        camera.position.set(0.32, 0.14, 1.55);

        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.target.set(0, 0, -0.2);

        // Origin / Nose-Bridge reference guides
        const guidesGroup = new THREE.Group();
        const grid = new THREE.GridHelper(2.0, 10, 0x4f46e5, 0x334155);
        grid.position.y = -0.35;
        guidesGroup.add(grid);

        const bridgeCrossMaterial = new THREE.LineBasicMaterial({ color: 0xf43f5e });
        const crossGeoX = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(-0.22, 0, 0),
            new THREE.Vector3(0.22, 0, 0),
        ]);
        const crossGeoY = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, -0.18, 0),
            new THREE.Vector3(0, 0.18, 0),
        ]);
        guidesGroup.add(new THREE.Line(crossGeoX, bridgeCrossMaterial));
        guidesGroup.add(new THREE.Line(crossGeoY, bridgeCrossMaterial));
        scene.add(guidesGroup);

        const modelMount = new THREE.Group();
        scene.add(modelMount);

        const s = sceneRefs.current;
        s.renderer = renderer;
        s.scene = scene;
        s.camera = camera;
        s.controls = controls;
        s.envRT = envRT;
        s.guidesGroup = guidesGroup;
        s.modelMount = modelMount;

        const animate = () => {
            s.animId = requestAnimationFrame(animate);
            controls.update();
            renderer.render(scene, camera);
        };
        animate();

        return () => {
            if (s.animId) cancelAnimationFrame(s.animId);
            clearPreviewSceneModel();
            guidesGroup.traverse((o) => {
                o.geometry?.dispose?.();
                o.material?.dispose?.();
            });
            controls.dispose();
            envRT.dispose();
            renderer.dispose();
            container.innerHTML = '';
            s.renderer = null;
            s.scene = null;
            s.camera = null;
            s.controls = null;
            s.guidesGroup = null;
            s.modelMount = null;
        };
    }, [isOpen, clearPreviewSceneModel]);

    // Sync calibration transforms in real time inside preview viewport
    useEffect(() => {
        const s = sceneRefs.current;
        s.updateCalFn?.(calibration3d);
        if (s.guidesGroup) {
            s.guidesGroup.visible = showGuides;
        }
    }, [calibration3d, showGuides]);

    // Sync lens preview coatings in real time inside preview viewport
    useEffect(() => {
        const s = sceneRefs.current;
        if (!s.wrapperGroup) return;
        const preset = LENS_PRESETS.find((p) => p.id === previewLensPreset) || LENS_PRESETS[0];
        applyVisualConfigsTo3DGroup(s.wrapperGroup, {
            lensConfig: preset.config,
            lensMeshNames,
            opacity: 1.0,
        });
    }, [previewLensPreset, lensMeshNames]);

    const mountParsedAssetIntoPreview = useCallback(async ({ url, arrayBuffer, mtlText, format, label }) => {
        setIsLoadingFile(true);
        setLoadError('');
        try {
            const rawGroup = await load3DModelAsset({
                url,
                arrayBuffer,
                mtlText,
                format,
            });
            const meshes = prepareAndInspect3DGroup(rawGroup);
            const autoLenses = meshes.filter((m) => m.suggestedIsLens).map((m) => m.name);

            const cal = { ...DEFAULT_CALIBRATION_3D };
            const { wrapperGroup, updateCalibration } = buildNormalizedEyewearHierarchy(rawGroup, cal);

            const s = sceneRefs.current;
            if (!s.modelMount) {
                disposeObject3D(wrapperGroup);
                return;
            }
            clearPreviewSceneModel();
            s.wrapperGroup = wrapperGroup;
            s.updateCalFn = updateCalibration;
            s.modelMount.add(wrapperGroup);

            const preset = LENS_PRESETS.find((p) => p.id === previewLensPreset) || LENS_PRESETS[0];
            applyVisualConfigsTo3DGroup(wrapperGroup, {
                lensConfig: preset.config,
                lensMeshNames: autoLenses,
                opacity: 1.0,
            });

            if (s.camera && s.controls) {
                s.camera.position.set(0.32, 0.14, 1.55);
                s.controls.target.set(0, 0, -0.2);
                s.controls.update();
            }

            setDetectedMeshes(meshes);
            setLensMeshNames(autoLenses);
            setCalibration3d(cal);

            // Store binary ArrayBuffer cleanly for IndexedDB persistence
            let finalBuffer = arrayBuffer || null;
            if (!finalBuffer && url) {
                const resp = await fetch(url);
                finalBuffer = await resp.arrayBuffer();
            }
            setFileMeta({
                format,
                fileName: label,
                arrayBuffer: finalBuffer,
                mtlText: mtlText || null,
            });
            if (!modelName.trim()) {
                setModelName(label.replace(/\.(glb|gltf|obj)$/i, '').replace(/[-_]+/g, ' '));
            }
        } catch (err) {
            console.error('Failed to inspect 3D model:', err);
            setLoadError(err?.message || 'Could not parse 3D file. Ensure valid .GLB, embedded .GLTF, or .OBJ.');
        } finally {
            setIsLoadingFile(false);
        }
    }, [clearPreviewSceneModel, modelName, previewLensPreset]);

    const handleModelFilePick = async (file) => {
        if (!file) return;
        const ext = file.name.split('.').pop()?.toLowerCase();
        if (!['glb', 'gltf', 'obj'].includes(ext)) {
            setLoadError('Unsupported format. Please upload a .glb, .gltf, or .obj file.');
            return;
        }
        const arrayBuffer = await file.arrayBuffer();
        await mountParsedAssetIntoPreview({
            arrayBuffer,
            mtlText: fileMeta?.mtlText || null,
            format: ext,
            label: file.name,
        });
    };

    const handleMtlFilePick = async (file) => {
        if (!file || !fileMeta || fileMeta.format !== 'obj') return;
        const mtlText = await file.text();
        await mountParsedAssetIntoPreview({
            arrayBuffer: fileMeta.arrayBuffer,
            mtlText,
            format: 'obj',
            label: fileMeta.fileName,
        });
    };

    const handleLoadSampleFile = async (sample) => {
        await mountParsedAssetIntoPreview({
            url: sample.url,
            format: 'glb',
            label: sample.label,
        });
    };

    const rotateAxisBy = (axisKey, deltaDeg) => {
        setCalibration3d((prev) => ({
            ...prev,
            [axisKey]: (((prev[axisKey] || 0) + deltaDeg + 540) % 360) - 180,
        }));
    };

    const toggleLensMesh = (meshName) => {
        setLensMeshNames((prev) => (
            prev.includes(meshName)
                ? prev.filter((n) => n !== meshName)
                : [...prev, meshName]
        ));
    };

    const capturePreviewThumbnail = () => {
        const s = sceneRefs.current;
        if (!s.renderer || !s.scene || !s.camera) return '';
        const prevGuidesVis = s.guidesGroup?.visible;
        const prevCamPos = s.camera.position.clone();
        const prevTarget = s.controls?.target.clone();
        try {
            if (s.guidesGroup) s.guidesGroup.visible = false;
            s.camera.position.set(0.18, 0.08, 1.38);
            s.camera.lookAt(0, 0, -0.15);
            s.renderer.render(s.scene, s.camera);
            return s.renderer.domElement.toDataURL('image/png');
        } catch {
            return '';
        } finally {
            if (s.guidesGroup) s.guidesGroup.visible = Boolean(prevGuidesVis);
            s.camera.position.copy(prevCamPos);
            if (prevTarget && s.controls) {
                s.controls.target.copy(prevTarget);
                s.controls.update();
            }
            s.renderer.render(s.scene, s.camera);
        }
    };

    const handleSaveAndTryOn = async () => {
        if (!fileMeta?.arrayBuffer) {
            setLoadError('Please upload a .GLB, .GLTF, or .OBJ model first.');
            return;
        }
        const thumbnailDataUrl = capturePreviewThumbnail();
        const record = {
            id: `custom3d-${Date.now()}`,
            name: modelName.trim() || fileMeta.fileName.replace(/\.[^.]+$/, '') || 'Custom 3D Frame',
            brand: brand.trim() || 'Custom 3D',
            sku: `3D-${Date.now().toString().slice(-4)}`,
            category,
            shape,
            format: fileMeta.format,
            fileName: fileMeta.fileName,
            fileBuffer: fileMeta.arrayBuffer,
            mtlText: fileMeta.mtlText || null,
            imageUrl: thumbnailDataUrl,
            calibration3d,
            lensMeshNames,
            frameWidthMm,
            bridgeWidthMm,
            aspectRatio: 2.6,
            price: Number(price) || 0,
            tags: ['Custom 3D', fileMeta.format.toUpperCase()],
            isCustom: true,
            isCustom3D: true,
            is3dReady: true,
        };
        await onAdd3DModel?.(record);
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto">
            <div className="bg-white rounded-3xl max-w-5xl w-full p-5 sm:p-6 shadow-2xl border border-gray-100 my-auto max-h-[92vh] overflow-y-auto space-y-5">
                {/* Header */}
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                    <div>
                        <h3 className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
                            <span className="p-1.5 rounded-lg bg-violet-100 text-violet-700 text-sm">3D</span>
                            Upload & Calibrate Custom 3D Model (.GLB / .GLTF / .OBJ)
                        </h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                            Import your 3D CAD eyewear model, align nose bridge & axis orientation, and test live on your face.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-500 transition-colors cursor-pointer"
                    >
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* Left Column: Interactive 3D Preview Stage */}
                    <div className="lg:col-span-6 space-y-3">
                        <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 h-[330px] shadow-inner">
                            <div ref={viewportRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

                            {!fileMeta && !isLoadingFile && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 pointer-events-none">
                                    <div className="w-12 h-12 rounded-2xl bg-violet-500/20 border border-violet-400/30 text-violet-300 flex items-center justify-center mb-3 text-lg font-bold">
                                        3D
                                    </div>
                                    <p className="text-sm font-bold text-white">No 3D Model Loaded</p>
                                    <p className="text-xs text-slate-400 mt-1 max-w-xs">
                                        Drop or browse a <span className="text-violet-300 font-semibold">.glb / .gltf / .obj</span> file, or load a sample .GLB below to test.
                                    </p>
                                </div>
                            )}

                            {isLoadingFile && (
                                <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-2">
                                    <div className="w-7 h-7 border-2 border-violet-400 border-t-transparent rounded-full animate-spin" />
                                    <p className="text-xs font-semibold text-violet-200">Parsing 3D Geometry...</p>
                                </div>
                            )}

                            <div className="absolute top-3 left-3 flex items-center gap-1.5">
                                <span className="bg-slate-950/80 text-slate-200 text-[10px] font-bold px-2.5 py-1 rounded-lg border border-slate-700/70">
                                    Drag to Orbit • Scroll to Zoom
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setShowGuides((prev) => !prev)}
                                    className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                                        showGuides
                                            ? 'bg-rose-500/20 text-rose-200 border-rose-500/40'
                                            : 'bg-slate-950/80 text-slate-300 border-slate-700'
                                    }`}
                                >
                                    {showGuides ? 'Bridge Crosshair: ON' : 'Crosshair: OFF'}
                                </button>
                            </div>
                        </div>

                        {/* Test Ophthalmic Coating on Uploaded 3D Lenses */}
                        <div className="bg-slate-50 border border-gray-200 rounded-2xl p-3 space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold text-gray-700">Preview Lens Coating on 3D Model</span>
                                <span className="text-[10px] text-gray-500">
                                    {lensMeshNames.length} lens {lensMeshNames.length === 1 ? 'mesh' : 'meshes'} mapped
                                </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {PREVIEW_COATINGS.map((presetId) => {
                                    const preset = LENS_PRESETS.find((p) => p.id === presetId);
                                    if (!preset) return null;
                                    const active = previewLensPreset === presetId;
                                    return (
                                        <button
                                            key={presetId}
                                            type="button"
                                            onClick={() => setPreviewLensPreset(presetId)}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                                active
                                                    ? 'bg-violet-600 text-white border-violet-600'
                                                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                                            }`}
                                        >
                                            {preset.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Downloadable / Testable Sample .GLB Files */}
                        <div className="bg-violet-50/60 border border-violet-200/80 rounded-2xl p-3 space-y-2">
                            <p className="text-[11px] font-bold text-violet-900">
                                Sample Test .GLB Files (Click to Inspect or Download)
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {SAMPLE_3D_MODEL_FILES.map((s) => (
                                    <div key={s.id} className="inline-flex items-center bg-white border border-violet-200 rounded-lg overflow-hidden shadow-2xs">
                                        <button
                                            type="button"
                                            onClick={() => handleLoadSampleFile(s)}
                                            className="px-2 py-1 text-[10px] font-bold text-violet-700 hover:bg-violet-50 cursor-pointer"
                                            title={`Load ${s.label} into 3D preview`}
                                        >
                                            {s.label}
                                        </button>
                                        <a
                                            href={s.url}
                                            download={s.label}
                                            className="px-1.5 py-1 text-[10px] font-bold text-slate-500 hover:text-violet-700 hover:bg-violet-50 border-l border-violet-100"
                                            title={`Download ${s.label}`}
                                        >
                                            ⬇
                                        </a>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Right Column: File Upload, Orientation Controls, Mesh Mapping, Metadata */}
                    <div className="lg:col-span-6 space-y-3.5">
                        {/* Hidden inputs */}
                        <input
                            ref={modelInputRef}
                            type="file"
                            accept=".glb,.gltf,.obj"
                            className="hidden"
                            onChange={(e) => {
                                handleModelFilePick(e.target.files?.[0]);
                                e.target.value = '';
                            }}
                        />
                        <input
                            ref={mtlInputRef}
                            type="file"
                            accept=".mtl"
                            className="hidden"
                            onChange={(e) => {
                                handleMtlFilePick(e.target.files?.[0]);
                                e.target.value = '';
                            }}
                        />

                        {/* Dropzone */}
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={() => modelInputRef.current?.click()}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') modelInputRef.current?.click();
                            }}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                                e.preventDefault();
                                handleModelFilePick(e.dataTransfer?.files?.[0]);
                            }}
                            className="border-2 border-dashed border-violet-300 bg-violet-50/40 hover:bg-violet-50 rounded-2xl p-4 text-center cursor-pointer transition-colors"
                        >
                            <p className="text-xs font-extrabold text-violet-900">
                                {fileMeta ? `Loaded: ${fileMeta.fileName}` : 'Click or Drag & Drop 3D Model (.GLB, .GLTF, .OBJ)'}
                            </p>
                            <p className="text-[11px] text-gray-500 mt-1">
                                Binary .GLB recommended for instant embedded materials • Stored locally in IndexedDB
                            </p>
                            {fileMeta?.format === 'obj' && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        mtlInputRef.current?.click();
                                    }}
                                    className="mt-2 px-3 py-1 bg-white border border-violet-300 rounded-lg text-[11px] font-bold text-violet-700 hover:bg-violet-100 cursor-pointer"
                                >
                                    {fileMeta.mtlText ? '✓ .MTL Material Attached (Replace)' : '+ Optional: Attach .MTL Material File'}
                                </button>
                            )}
                        </div>

                        {loadError && (
                            <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold px-3 py-2 rounded-xl">
                                {loadError}
                            </div>
                        )}

                        {/* Orientation & Bridge Alignment */}
                        <div className="bg-gray-50 border border-gray-200/80 rounded-2xl p-3 space-y-2.5">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-gray-800">Orientation & Bridge Alignment</span>
                                <button
                                    type="button"
                                    onClick={() => setCalibration3d(DEFAULT_CALIBRATION_3D)}
                                    className="text-[11px] font-bold text-violet-600 hover:underline cursor-pointer"
                                >
                                    Reset Axes
                                </button>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => rotateAxisBy('rotYDeg', 90)}
                                    className="px-2.5 py-1 bg-white hover:bg-violet-50 border border-gray-200 rounded-lg text-[11px] font-bold text-gray-700 cursor-pointer"
                                >
                                    Rotate Y +90°
                                </button>
                                <button
                                    type="button"
                                    onClick={() => rotateAxisBy('rotXDeg', 90)}
                                    className="px-2.5 py-1 bg-white hover:bg-violet-50 border border-gray-200 rounded-lg text-[11px] font-bold text-gray-700 cursor-pointer"
                                >
                                    Tilt X +90°
                                </button>
                                <button
                                    type="button"
                                    onClick={() => rotateAxisBy('rotZDeg', 90)}
                                    className="px-2.5 py-1 bg-white hover:bg-violet-50 border border-gray-200 rounded-lg text-[11px] font-bold text-gray-700 cursor-pointer"
                                >
                                    Roll Z +90°
                                </button>
                                <button
                                    type="button"
                                    onClick={() => rotateAxisBy('rotYDeg', 180)}
                                    className="px-2.5 py-1 bg-white hover:bg-violet-50 border border-gray-200 rounded-lg text-[11px] font-bold text-gray-700 cursor-pointer"
                                >
                                    Flip Front 180°
                                </button>
                            </div>

                            <div className="grid grid-cols-3 gap-2 pt-1">
                                <div>
                                    <div className="flex justify-between text-[10px] font-semibold text-gray-600">
                                        <span>Bridge Y</span>
                                        <span>{calibration3d.bridgeOffsetY.toFixed(2)}</span>
                                    </div>
                                    <input
                                        type="range"
                                        min={-0.35}
                                        max={0.35}
                                        step={0.01}
                                        value={calibration3d.bridgeOffsetY}
                                        onChange={(e) => setCalibration3d((p) => ({ ...p, bridgeOffsetY: parseFloat(e.target.value) }))}
                                        className="w-full h-1.5 accent-violet-600"
                                    />
                                </div>
                                <div>
                                    <div className="flex justify-between text-[10px] font-semibold text-gray-600">
                                        <span>Depth Z</span>
                                        <span>{calibration3d.depthOffsetZ.toFixed(2)}</span>
                                    </div>
                                    <input
                                        type="range"
                                        min={-0.35}
                                        max={0.35}
                                        step={0.01}
                                        value={calibration3d.depthOffsetZ}
                                        onChange={(e) => setCalibration3d((p) => ({ ...p, depthOffsetZ: parseFloat(e.target.value) }))}
                                        className="w-full h-1.5 accent-violet-600"
                                    />
                                </div>
                                <div>
                                    <div className="flex justify-between text-[10px] font-semibold text-gray-600">
                                        <span>Scale</span>
                                        <span>{calibration3d.scaleMultiplier.toFixed(2)}x</span>
                                    </div>
                                    <input
                                        type="range"
                                        min={0.65}
                                        max={1.45}
                                        step={0.01}
                                        value={calibration3d.scaleMultiplier}
                                        onChange={(e) => setCalibration3d((p) => ({ ...p, scaleMultiplier: parseFloat(e.target.value) }))}
                                        className="w-full h-1.5 accent-violet-600"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Mesh & Lens Material Selector */}
                        {detectedMeshes.length > 0 && (
                            <div className="bg-gray-50 border border-gray-200/80 rounded-2xl p-3 space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-gray-800">
                                        Assign Lens Meshes ({detectedMeshes.length} detected)
                                    </span>
                                    <span className="text-[10px] text-gray-500">Checked = receives lens tint & ARC</span>
                                </div>
                                <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1.5 pr-1">
                                    {detectedMeshes.map((m) => {
                                        const isLens = lensMeshNames.includes(m.name);
                                        return (
                                            <button
                                                key={m.name}
                                                type="button"
                                                onClick={() => toggleLensMesh(m.name)}
                                                className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                                                    isLens
                                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                                        : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                                                }`}
                                            >
                                                {isLens ? '✓ Lens: ' : ''}{m.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Metadata & Optical Dimensions */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            <div className="col-span-2 sm:col-span-1">
                                <label className="text-[11px] font-semibold text-gray-700">Frame Name</label>
                                <input
                                    type="text"
                                    value={modelName}
                                    onChange={(e) => setModelName(e.target.value)}
                                    placeholder="e.g. Titanium 3D"
                                    className="w-full mt-1 px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 focus:outline-none focus:border-violet-500"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold text-gray-700">Brand</label>
                                <input
                                    type="text"
                                    value={brand}
                                    onChange={(e) => setBrand(e.target.value)}
                                    className="w-full mt-1 px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 focus:outline-none"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold text-gray-700">Price (₹ opt)</label>
                                <input
                                    type="number"
                                    min={0}
                                    value={price}
                                    onChange={(e) => setPrice(e.target.value)}
                                    className="w-full mt-1 px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 focus:outline-none"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold text-gray-700">Shape</label>
                                <select
                                    value={shape}
                                    onChange={(e) => setShape(e.target.value)}
                                    className="w-full mt-1 px-2 py-1.5 text-xs rounded-xl border border-gray-200 bg-white"
                                >
                                    {FRAME_SHAPES.filter((s) => s.id !== 'ALL').map((s) => (
                                        <option key={s.id} value={s.id}>{s.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold text-gray-700">Category</label>
                                <select
                                    value={category}
                                    onChange={(e) => setCategory(e.target.value)}
                                    className="w-full mt-1 px-2 py-1.5 text-xs rounded-xl border border-gray-200 bg-white"
                                >
                                    {FRAME_CATEGORIES.filter((c) => c.id !== 'ALL').map((c) => (
                                        <option key={c.id} value={c.id}>{c.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold text-gray-700">Width / Bridge</label>
                                <div className="mt-1 flex items-center gap-1">
                                    <input
                                        type="number"
                                        min={115}
                                        max={160}
                                        value={frameWidthMm}
                                        onChange={(e) => setFrameWidthMm(Number(e.target.value) || 140)}
                                        className="w-1/2 px-2 py-1.5 text-xs rounded-xl border border-gray-200"
                                        title="Frame Width (mm)"
                                    />
                                    <input
                                        type="number"
                                        min={12}
                                        max={26}
                                        value={bridgeWidthMm}
                                        onChange={(e) => setBridgeWidthMm(Number(e.target.value) || 18)}
                                        className="w-1/2 px-2 py-1.5 text-xs rounded-xl border border-gray-200"
                                        title="Bridge Width (mm)"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center justify-end gap-2 pt-2">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-900 rounded-xl bg-gray-100 hover:bg-gray-200 cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={!fileMeta?.arrayBuffer || isLoadingFile}
                                onClick={handleSaveAndTryOn}
                                className="px-5 py-2.5 bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold transition-all shadow-md shadow-violet-500/20 flex items-center gap-1.5 cursor-pointer"
                            >
                                Save & Try On in 3D Mode
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
