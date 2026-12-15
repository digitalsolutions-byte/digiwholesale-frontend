import { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useGlassTryOn } from '../../application/hooks/useGlassTryOn';
import { useCamera } from '../../application/hooks/useCamera';
import { TRYON_TABS, TRYON_MODES, getLensSummaryLabel } from '../../constants';
import { SAMPLE_MODELS } from '../../constants/sampleModels';
import { PATHS } from '../../../../routes/paths';
import FacePreview from '../components/FacePreview';
import UploadImage from '../components/UploadImage';
import TryOnToolbar from '../components/TryOnToolbar';
import GlassCarousel from '../components/GlassCarousel';
import FaceShapeBadge from '../components/FaceShapeBadge';
import TryOnDrawer from '../components/TryOnDrawer';
import LensSimulatorPanel from '../components/LensSimulatorPanel';
import SaveDialog from '../dialogs/SaveDialog';
import UploadGlassDialog from '../dialogs/UploadGlassDialog';
import Upload3DModelDialog from '../dialogs/Upload3DModelDialog';
import { getCustomGlasses, saveCustomGlass, deleteCustomGlass } from '../../infrastructure/storage/customGlassesStorage';
import {
    getCustom3DModels,
    saveCustom3DModel,
    deleteCustom3DModel,
} from '../../infrastructure/storage/customModels3dStorage';

export default function GlassTryOnPage({ apiAdapter }) {
    const location = useLocation();
    const navigate = useNavigate();
    const preloadedGlass = location.state?.preloadGlass || null;

    const [glasses, setGlasses] = useState([]);
    const [isLoadingGlasses, setIsLoadingGlasses] = useState(true);
    const [activeTab, setActiveTab] = useState(TRYON_TABS.MODELS);
    const [savedSnapshotUrl, setSavedSnapshotUrl] = useState(null);
    const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
    const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
    const [isUpload3DModalOpen, setIsUpload3DModalOpen] = useState(false);
    const [recommendedFilter, setRecommendedFilter] = useState(null);

    // Fullscreen & Drawer State
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isDrawerOpen, setIsDrawerOpen] = useState(true);

    // Upgraded 2.5D & 3D Try-On Coordinator Hook
    const {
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
        canvasEvents,
        isDragging,
    } = useGlassTryOn({
        initialGlass: preloadedGlass,
        initialFaceUrl: SAMPLE_MODELS[0]?.imageUrl,
    });

    // Camera Hook
    const {
        videoRef: cameraVideoRef,
        isStreaming: isCameraActive,
        startCamera,
        stopCamera,
    } = useCamera();

    // Fetch Glasses via API adapter on mount + merge persistent 2D & 3D custom frames
    useEffect(() => {
        let isMounted = true;
        const fetchCatalog = async () => {
            setIsLoadingGlasses(true);
            try {
                const [storedCustom, stored3D, apiRes] = await Promise.all([
                    Promise.resolve(getCustomGlasses()),
                    getCustom3DModels(),
                    apiAdapter?.getGlasses ? apiAdapter.getGlasses() : Promise.resolve({ data: [] }),
                ]);
                const apiFrames = apiRes?.data || [];
                if (isMounted) {
                    const baseList = [...stored3D, ...storedCustom, ...apiFrames];
                    const merged = preloadedGlass
                        ? [preloadedGlass, ...baseList.filter((g) => g.id !== preloadedGlass.id)]
                        : baseList;
                    setGlasses(merged);
                    if (preloadedGlass) {
                        setSelectedGlass(preloadedGlass);
                    } else if (merged.length > 0) {
                        setSelectedGlass((current) => current || merged[0]);
                    }
                }
            } catch (err) {
                console.error('Failed to load glasses catalog:', err);
            } finally {
                if (isMounted) setIsLoadingGlasses(false);
            }
        };

        fetchCatalog();
        return () => {
            isMounted = false;
        };
    }, [apiAdapter, setSelectedGlass, preloadedGlass]);

    // Handle adding the tested frame + lens config + PD biometrics directly into OrderWizard
    const handleAddToOrder = () => {
        if (!selectedGlass) return;
        const lensSummary = getLensSummaryLabel(lensConfig);
        const prefillProduct = selectedGlass.rawProduct || {
            _id: selectedGlass.erpProductId || selectedGlass.id,
            productCode: selectedGlass.sku || selectedGlass.id,
            productName: selectedGlass.name,
            brand: selectedGlass.brand || 'Optical',
            category: selectedGlass.category || 'FRAME',
            price: Number(selectedGlass.price) || 0,
            mrp: Number(selectedGlass.mrp || selectedGlass.price) || 0,
            color: selectedGlass.color || 'BLACK',
            shape: selectedGlass.shape || 'RECTANGLE',
            dimensions: selectedGlass.frameWidthMm
                ? `${Math.round((selectedGlass.frameWidthMm - (selectedGlass.bridgeWidthMm || 18) - 10) / 2)}-${selectedGlass.bridgeWidthMm || 18}-142`
                : '',
            image: selectedGlass.imageUrl || '',
        };

        navigate(PATHS.CUSTOMER_CARE.NEW_ORDER, {
            state: {
                prefillProduct,
                selectedColor: selectedGlass.color || prefillProduct.color || 'BLACK',
                selectedQty: 1,
                tryOnLensConfig: {
                    ...lensConfig,
                    label: lensSummary,
                    hasMirror: Boolean(lensConfig.mirrorCoating && lensConfig.mirrorCoating !== 'NONE'),
                },
                tryOnBiometrics: biometrics || null,
            },
        });
    };

    // Handle Fullscreen Toggle
    const handleToggleFullscreen = () => {
        setIsFullscreen((prev) => {
            const next = !prev;
            if (next) {
                setIsDrawerOpen(true);
                if (!document.fullscreenElement) {
                    document.documentElement.requestFullscreen?.().catch(() => {});
                }
            } else {
                if (document.fullscreenElement) {
                    document.exitFullscreen?.().catch(() => {});
                }
            }
            return next;
        });
    };

    // Synchronize native fullscreen changes & Escape key
    useEffect(() => {
        const handleFullscreenChange = () => {
            if (!document.fullscreenElement && isFullscreen) {
                setIsFullscreen(false);
            }
        };

        const handleKeyDown = (e) => {
            if (e.key === 'Escape' && isFullscreen) {
                if (document.fullscreenElement) {
                    document.exitFullscreen?.().catch(() => {});
                }
                setIsFullscreen(false);
            }
        };

        document.addEventListener('fullscreenchange', handleFullscreenChange);
        window.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('fullscreenchange', handleFullscreenChange);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [isFullscreen]);

    // Handle adding custom uploaded glasses (Single or 3-Angles) with persistence
    const handleAddCustomGlass = (newGlass) => {
        saveCustomGlass(newGlass);
        setGlasses((prev) => [newGlass, ...prev.filter((g) => g.id !== newGlass.id)]);
        setSelectedGlass(newGlass);
        setTryOnMode(TRYON_MODES.MODE_25D);
    };

    // Handle adding custom uploaded 3D model (.glb / .gltf / .obj) into IndexedDB & switch to 3D mode
    const handleAddCustom3DModel = async (new3dModel) => {
        const saved = await saveCustom3DModel(new3dModel);
        setGlasses((prev) => [saved, ...prev.filter((g) => g.id !== saved.id)]);
        setSelectedGlass(saved);
        setTryOnMode(TRYON_MODES.MODE_3D);
    };

    // Switch seamlessly between 2.5D Studio and Live 3D Try-On
    const handleSwitchTryOnMode = (nextMode) => {
        if (nextMode === TRYON_MODES.MODE_3D) {
            const currentHas3d = Boolean(
                selectedGlass?.is3dReady ||
                selectedGlass?.model3dUrl ||
                selectedGlass?.fileBuffer ||
                selectedGlass?.isCustom3D
            );
            if (!currentHas3d) {
                const match3D = glasses.find((g) => (g.is3dReady || g.model3dUrl || g.isCustom3D) && g.shape === selectedGlass?.shape)
                    || glasses.find((g) => g.is3dReady || g.model3dUrl || g.isCustom3D);
                if (match3D) {
                    setSelectedGlass(match3D);
                }
            }
            setTryOnMode(TRYON_MODES.MODE_3D);
        } else {
            if (selectedGlass?.isCustom3D && !selectedGlass?.svg) {
                const fallback2D = glasses.find((g) => !g.isCustom3D);
                if (fallback2D) {
                    setSelectedGlass(fallback2D);
                }
            }
            setTryOnMode(TRYON_MODES.MODE_25D);
        }
    };

    // Select a frame intelligently matching 2.5D or 3D capabilities
    const handleSelectGlass = (glass) => {
        if (!glass) return;
        const has3d = Boolean(glass.is3dReady || glass.model3dUrl || glass.fileBuffer || glass.isCustom3D);
        if (glass.isCustom3D) {
            setTryOnMode(TRYON_MODES.MODE_3D);
        } else if (tryOnMode === TRYON_MODES.MODE_3D && !has3d) {
            setTryOnMode(TRYON_MODES.MODE_25D);
        }
        setSelectedGlass(glass);
    };

    // Handle deleting custom uploaded 2D or 3D models from storage and catalog
    const handleDeleteCustomGlass = async (id) => {
        const target = glasses.find((g) => g.id === id);
        if (target?.isCustom3D) {
            await deleteCustom3DModel(id);
        } else {
            deleteCustomGlass(id);
        }
        setGlasses((prev) => {
            const nextList = prev.filter((g) => g.id !== id);
            if (selectedGlass?.id === id) {
                setSelectedGlass(nextList[0] || null);
            }
            return nextList;
        });
    };

    // Filter glasses by recommended face shape styles if applied
    const displayedGlasses = useMemo(() => {
        if (!recommendedFilter || recommendedFilter.length === 0) {
            return glasses;
        }
        return glasses.filter((g) => recommendedFilter.includes(g.shape));
    }, [glasses, recommendedFilter]);

    const handleToggleRecommendedFilter = (styles) => {
        if (recommendedFilter) {
            setRecommendedFilter(null);
        } else {
            setRecommendedFilter(styles);
        }
    };

    // Handle Camera Snapshot to Face Source
    const handleStartCamera = async () => {
        await startCamera();
    };

    const handleSelectFace = (faceUrl) => {
        if (isCameraActive) {
            stopCamera();
        }
        setFaceSourceUrl(faceUrl);
    };

    // When Camera is active, continuously run 60 FPS real-time MediaPipe AI face tracking
    useEffect(() => {
        if (!isCameraActive || !cameraVideoRef.current) return;

        let animationFrameId;
        const trackingLoop = () => {
            if (cameraVideoRef.current && cameraVideoRef.current.readyState >= 2) {
                processLiveVideoFrame(cameraVideoRef.current);
            }
            animationFrameId = requestAnimationFrame(trackingLoop);
        };

        animationFrameId = requestAnimationFrame(trackingLoop);

        return () => {
            if (animationFrameId) {
                cancelAnimationFrame(animationFrameId);
            }
        };
    }, [isCameraActive, cameraVideoRef, processLiveVideoFrame]);

    // Save & Download Action
    const handleOpenSaveDialog = () => {
        const snapshot = getSnapshotDataUrl();
        if (snapshot) {
            setSavedSnapshotUrl(snapshot);
            setIsSaveModalOpen(true);
        }
    };

    return (
        <div className="min-h-screen bg-slate-50/60 p-4 sm:p-6 lg:p-8 space-y-6 animate-in fade-in duration-300">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-3xl border border-gray-200/80 shadow-xs">
                <div>
                    <div className="flex items-center gap-2">
                        <span className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                        </span>
                        <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
                            Virtual Glass Try-On Studio ({tryOnMode})
                        </h1>
                    </div>
                    <p className="text-xs font-medium text-gray-500 mt-1">
                        Real-time face mapping, AI face shape classification, 2.5D tracking & 3D .GLB/.OBJ Try-On
                    </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    {/* Prominent 2.5D vs 3D Mode Switch */}
                    <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-gray-200/80 shadow-inner">
                        <button
                            type="button"
                            onClick={() => handleSwitchTryOnMode(TRYON_MODES.MODE_25D)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                                tryOnMode === TRYON_MODES.MODE_25D
                                    ? 'bg-indigo-600 text-white shadow-xs'
                                    : 'text-gray-600 hover:text-gray-900'
                            }`}
                        >
                            2.5D Studio
                        </button>
                        <button
                            type="button"
                            onClick={() => handleSwitchTryOnMode(TRYON_MODES.MODE_3D)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all flex items-center gap-1 cursor-pointer ${
                                tryOnMode === TRYON_MODES.MODE_3D
                                    ? 'bg-violet-600 text-white shadow-xs'
                                    : 'text-gray-600 hover:text-gray-900'
                            }`}
                        >
                            <span>🧊</span>
                            3D Try-On
                        </button>
                    </div>

                    {/* Fullscreen Button */}
                    <button
                        type="button"
                        onClick={handleToggleFullscreen}
                        className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                        title="Open Fullscreen Studio"
                    >
                        <svg className="w-4 h-4 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-5h-4m4 0v4m0 0l-5-5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                        </svg>
                        Fullscreen
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsUpload3DModalOpen(true)}
                        className="px-4 py-2 bg-violet-50 hover:bg-violet-100 text-violet-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border border-violet-200/80 cursor-pointer"
                    >
                        <span>🧊</span>
                        Upload 3D Model
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsUploadModalOpen(true)}
                        className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border border-indigo-200/80 cursor-pointer"
                    >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                        </svg>
                        Upload 2D Glasses
                    </button>

                    <button
                        type="button"
                        onClick={resetTransforms}
                        className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                    >
                        Reset Alignment
                    </button>

                    <button
                        type="button"
                        onClick={handleOpenSaveDialog}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                    >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                        </svg>
                        Export Look
                    </button>

                    {selectedGlass && (
                        <button
                            type="button"
                            onClick={handleAddToOrder}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                        >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                            </svg>
                            Add to Order
                        </button>
                    )}
                </div>
            </div>

            {/* Main Studio Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Column: Interactive 2.5D Viewport & Calibration Controls */}
                <div className="lg:col-span-7 space-y-4">
                    {/* 2.5D / 3D Viewport Canvas */}
                    <FacePreview
                        canvasRef={canvasRef}
                        canvasEvents={canvasEvents}
                        selectedGlass={selectedGlass}
                        lensConfig={lensConfig}
                        backgroundConfig={backgroundConfig}
                        isCameraActive={isCameraActive}
                        cameraVideoRef={cameraVideoRef}
                        onStopCamera={stopCamera}
                        mirrorCamera={mirrorCamera}
                        onToggleMirrorCamera={() => setMirrorCamera((prev) => !prev)}
                        tryOnMode={tryOnMode}
                        onSwitchTryOnMode={handleSwitchTryOnMode}
                        isLoading3dModel={isLoading3dModel}
                        model3dError={model3dError}
                        isDragging={isDragging}
                        isFullscreen={isFullscreen}
                        onToggleFullscreen={handleToggleFullscreen}
                        isDrawerOpen={isDrawerOpen}
                        onToggleDrawer={() => setIsDrawerOpen((prev) => !prev)}
                        showFaceMesh={showFaceMesh}
                        onToggleFaceMesh={() => setShowFaceMesh((prev) => !prev)}
                        hideGlasses={hideGlasses}
                        setHideGlasses={setHideGlasses}
                        onSaveSnapshot={handleOpenSaveDialog}
                    />

                    {/* Calibration & Tracking Toolbar */}
                    <TryOnToolbar
                        transforms={transforms}
                        updateTransform={updateTransform}
                        resetTransforms={resetTransforms}
                        transforms3d={transforms3d}
                        updateTransform3d={updateTransform3d}
                        tryOnMode={tryOnMode}
                        onSwitchTryOnMode={handleSwitchTryOnMode}
                        hideGlasses={hideGlasses}
                        setHideGlasses={setHideGlasses}
                        showFaceMesh={showFaceMesh}
                        setShowFaceMesh={setShowFaceMesh}
                        poseInfo={poseInfo}
                        onSaveSnapshot={handleOpenSaveDialog}
                        isFullscreen={isFullscreen}
                        onToggleFullscreen={handleToggleFullscreen}
                    />

                    {/* Ophthalmic Lens & Coating Simulator */}
                    <LensSimulatorPanel
                        lensConfig={lensConfig}
                        onUpdateLens={updateLensConfig}
                        onApplyPreset={applyLensPreset}
                        onResetLens={resetLensConfig}
                    />
                </div>

                {/* Right Column: AI Face Shape, Photo Selector & Frame Catalog */}
                <div className="lg:col-span-5 space-y-4">
                    {/* AI Face Shape Detection, Biometrics & Frame Fit */}
                    {(faceShapeInfo || biometrics) && (
                        <FaceShapeBadge
                            faceShapeInfo={faceShapeInfo}
                            biometrics={biometrics}
                            frameFit={frameFit}
                            onApplyFilter={handleToggleRecommendedFilter}
                            isFilterActive={Boolean(recommendedFilter)}
                        />
                    )}

                    {/* Model, Photo & Background Selector */}
                    <UploadImage
                        activeTab={activeTab}
                        setActiveTab={setActiveTab}
                        currentFaceUrl={faceSourceUrl}
                        onSelectFace={handleSelectFace}
                        onStartCamera={handleStartCamera}
                        isCameraActive={isCameraActive}
                        backgroundConfig={backgroundConfig}
                        onApplyBackgroundPreset={applyBackgroundPreset}
                        onSelectBackgroundColor={setCustomBackgroundColor}
                        onUploadBackgroundImage={setCustomBackgroundImage}
                    />

                    {/* Frame Catalog & Selector */}
                    <GlassCarousel
                        glasses={displayedGlasses}
                        selectedGlass={selectedGlass}
                        onSelectGlass={handleSelectGlass}
                        isLoading={isLoadingGlasses}
                        onOpenUploadModal={() => setIsUploadModalOpen(true)}
                        onOpenUpload3DModal={() => setIsUpload3DModalOpen(true)}
                        onDeleteCustomGlass={handleDeleteCustomGlass}
                    />
                </div>
            </div>

            {/* Fullscreen Mode Interactive Studio Drawer */}
            {isFullscreen && (
                <TryOnDrawer
                    isOpen={isDrawerOpen}
                    onClose={() => setIsDrawerOpen(false)}
                    glasses={displayedGlasses}
                    selectedGlass={selectedGlass}
                    onSelectGlass={handleSelectGlass}
                    isLoadingGlasses={isLoadingGlasses}
                    onDeleteCustomGlass={handleDeleteCustomGlass}
                    recommendedFilter={recommendedFilter}
                    onToggleRecommendedFilter={handleToggleRecommendedFilter}
                    onOpenUploadGlassModal={() => setIsUploadModalOpen(true)}
                    onOpenUpload3DModal={() => setIsUpload3DModalOpen(true)}
                    tryOnMode={tryOnMode}
                    onSwitchTryOnMode={handleSwitchTryOnMode}
                    activeTab={activeTab}
                    setActiveTab={setActiveTab}
                    faceSourceUrl={faceSourceUrl}
                    onSelectFace={handleSelectFace}
                    onStartCamera={handleStartCamera}
                    onStopCamera={stopCamera}
                    isCameraActive={isCameraActive}
                    transforms={transforms}
                    updateTransform={updateTransform}
                    resetTransforms={resetTransforms}
                    transforms3d={transforms3d}
                    updateTransform3d={updateTransform3d}
                    lensConfig={lensConfig}
                    onUpdateLens={updateLensConfig}
                    onApplyPreset={applyLensPreset}
                    onResetLens={resetLensConfig}
                    backgroundConfig={backgroundConfig}
                    onApplyBackgroundPreset={applyBackgroundPreset}
                    onSelectBackgroundColor={setCustomBackgroundColor}
                    onUploadBackgroundImage={setCustomBackgroundImage}
                    hideGlasses={hideGlasses}
                    setHideGlasses={setHideGlasses}
                    showFaceMesh={showFaceMesh}
                    setShowFaceMesh={setShowFaceMesh}
                    poseInfo={poseInfo}
                    faceShapeInfo={faceShapeInfo}
                    biometrics={biometrics}
                    frameFit={frameFit}
                    onSaveSnapshot={handleOpenSaveDialog}
                    onAddToOrder={handleAddToOrder}
                />
            )}

            {/* Upload Custom Glasses Modal */}
            <UploadGlassDialog
                isOpen={isUploadModalOpen}
                onClose={() => setIsUploadModalOpen(false)}
                onAddGlass={handleAddCustomGlass}
            />

            {/* Upload Custom 3D Eyewear Model Modal */}
            <Upload3DModelDialog
                isOpen={isUpload3DModalOpen}
                onClose={() => setIsUpload3DModalOpen(false)}
                onAdd3DModel={handleAddCustom3DModel}
            />

            {/* Save & Download Modal */}
            <SaveDialog
                isOpen={isSaveModalOpen}
                onClose={() => setIsSaveModalOpen(false)}
                snapshotUrl={savedSnapshotUrl}
                selectedGlass={selectedGlass}
                lensConfig={lensConfig}
                biometrics={biometrics}
                frameFit={frameFit}
                onAddToOrder={handleAddToOrder}
            />
        </div>
    );
}
