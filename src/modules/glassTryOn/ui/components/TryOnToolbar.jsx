import { useState } from 'react';
import { ADJUSTMENT_LIMITS } from '../../config/defaults';

export default function TryOnToolbar({
    transforms,
    updateTransform,
    resetTransforms,
    transforms3d,
    updateTransform3d,
    tryOnMode = '2.5D',
    onSwitchTryOnMode,
    hideGlasses,
    setHideGlasses,
    showFaceMesh,
    setShowFaceMesh,
    poseInfo,
    onSaveSnapshot,
    isFullscreen = false,
    onToggleFullscreen,
}) {
    const [isExpanded, setIsExpanded] = useState(false);

    return (
        <div className="bg-white/85 backdrop-blur-md border border-gray-200/80 rounded-2xl p-4 shadow-sm space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full animate-pulse ${tryOnMode === '3D' ? 'bg-violet-500' : 'bg-indigo-500'}`} />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                        {tryOnMode === '3D' ? '3D Mesh Tracking & Calibration' : '2.5D Tracking & Calibration'}
                    </h4>
                    {onSwitchTryOnMode && (
                        <div className="inline-flex items-center bg-gray-100 p-0.5 rounded-lg text-[10px] font-extrabold border border-gray-200">
                            <button
                                type="button"
                                onClick={() => onSwitchTryOnMode('2.5D')}
                                className={`px-2 py-0.5 rounded-md cursor-pointer transition-all ${
                                    tryOnMode === '2.5D' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:text-gray-900'
                                }`}
                            >
                                2.5D
                            </button>
                            <button
                                type="button"
                                onClick={() => onSwitchTryOnMode('3D')}
                                className={`px-2 py-0.5 rounded-md cursor-pointer transition-all ${
                                    tryOnMode === '3D' ? 'bg-violet-600 text-white' : 'text-gray-600 hover:text-gray-900'
                                }`}
                            >
                                3D
                            </button>
                        </div>
                    )}
                </div>

                <div className="flex items-center gap-2">
                    {/* Fullscreen Button */}
                    {onToggleFullscreen && (
                        <button
                            type="button"
                            onClick={onToggleFullscreen}
                            className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 transition-all flex items-center gap-1 cursor-pointer"
                            title="Toggle Fullscreen Mode"
                        >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-5h-4m4 0v4m0 0l-5-5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                            </svg>
                            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                        </button>
                    )}

                    {/* Face Mesh Wireframe Toggle */}
                    <button
                        type="button"
                        onClick={() => setShowFaceMesh(!showFaceMesh)}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1 cursor-pointer ${
                            showFaceMesh
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-gray-100 hover:bg-gray-200 text-gray-600 border-gray-200'
                        }`}
                    >
                        <span>🕸️</span>
                        Mesh {showFaceMesh ? 'ON' : 'OFF'}
                    </button>

                    <button
                        type="button"
                        onClick={resetTransforms}
                        className="text-[11px] font-semibold text-gray-500 hover:text-indigo-600 px-2 py-1 rounded-md hover:bg-gray-100 transition-colors cursor-pointer"
                    >
                        Reset Fit
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsExpanded(!isExpanded)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 cursor-pointer"
                    >
                        {isExpanded ? 'Fewer Controls' : 'Fine Tune'}
                        <svg
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </button>
                </div>
            </div>

            {/* Live 2.5D Pose Telemetry HUD */}
            {poseInfo && (
                <div className="flex items-center justify-between bg-slate-900 text-white px-3.5 py-2 rounded-xl text-[11px] font-mono shadow-inner">
                    <div className="flex items-center gap-1.5 text-slate-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                        <span>{tryOnMode === '3D' ? '3D Engine Pose:' : 'Pose 2.5D:'}</span>
                    </div>
                    <div className="flex items-center gap-3 font-semibold">
                        <span title="Head Yaw (Left / Right)">
                            Yaw: <span className="text-indigo-400">{poseInfo.yawDeg || 0}°</span>
                        </span>
                        <span title="Head Pitch (Up / Down)">
                            Pitch: <span className="text-emerald-400">{poseInfo.pitchDeg || 0}°</span>
                        </span>
                        <span title="Head Roll (Tilt)">
                            Roll: <span className="text-amber-400">{poseInfo.rollDeg || 0}°</span>
                        </span>
                    </div>
                </div>
            )}

            {/* Core Sliders (Always Visible) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Scale / Frame Size */}
                <div className="space-y-1.5 bg-gray-50/70 p-2.5 rounded-xl border border-gray-100">
                    <div className="flex justify-between text-xs font-medium text-gray-700">
                        <span>Frame Size</span>
                        <span className="font-mono text-indigo-600 font-semibold">{Number(transforms.userScale ?? 1).toFixed(2)}x</span>
                    </div>
                    <input
                        type="range"
                        min={ADJUSTMENT_LIMITS.scale.min}
                        max={ADJUSTMENT_LIMITS.scale.max}
                        step={ADJUSTMENT_LIMITS.scale.step}
                        value={Number(transforms.userScale ?? 1)}
                        onChange={(e) => updateTransform('userScale', parseFloat(e.target.value))}
                        className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    />
                </div>

                {/* Vertical Bridge Height */}
                <div className="space-y-1.5 bg-gray-50/70 p-2.5 rounded-xl border border-gray-100">
                    <div className="flex justify-between text-xs font-medium text-gray-700">
                        <span>Bridge Height</span>
                        <span className="font-mono text-indigo-600 font-semibold">{Number(transforms.offsetY ?? 0)}px</span>
                    </div>
                    <input
                        type="range"
                        min={ADJUSTMENT_LIMITS.offsetY.min}
                        max={ADJUSTMENT_LIMITS.offsetY.max}
                        step={ADJUSTMENT_LIMITS.offsetY.step}
                        value={Number(transforms.offsetY ?? 0)}
                        onChange={(e) => updateTransform('offsetY', parseFloat(e.target.value))}
                        className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    />
                </div>
            </div>

            {/* Advanced Fine Tune Controls (Expandable) */}
            {isExpanded && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-gray-100 animate-in fade-in duration-200">
                    {/* Horizontal Shift */}
                    <div className="space-y-1.5 bg-gray-50/70 p-2.5 rounded-xl border border-gray-100">
                        <div className="flex justify-between text-xs font-medium text-gray-700">
                            <span>Center Alignment</span>
                            <span className="font-mono text-indigo-600 font-semibold">{Number(transforms.offsetX ?? 0)}px</span>
                        </div>
                        <input
                            type="range"
                            min={ADJUSTMENT_LIMITS.offsetX.min}
                            max={ADJUSTMENT_LIMITS.offsetX.max}
                            step={ADJUSTMENT_LIMITS.offsetX.step}
                            value={Number(transforms.offsetX ?? 0)}
                            onChange={(e) => updateTransform('offsetX', parseFloat(e.target.value))}
                            className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                        />
                    </div>

                    {/* Rotation Tilt */}
                    <div className="space-y-1.5 bg-gray-50/70 p-2.5 rounded-xl border border-gray-100">
                        <div className="flex justify-between text-xs font-medium text-gray-700">
                            <span>Angle / Tilt</span>
                            <span className="font-mono text-indigo-600 font-semibold">{Number(transforms.rotationDeg ?? 0)}°</span>
                        </div>
                        <input
                            type="range"
                            min={ADJUSTMENT_LIMITS.rotationDeg.min}
                            max={ADJUSTMENT_LIMITS.rotationDeg.max}
                            step={ADJUSTMENT_LIMITS.rotationDeg.step}
                            value={Number(transforms.rotationDeg ?? 0)}
                            onChange={(e) => updateTransform('rotationDeg', parseFloat(e.target.value))}
                            className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                        />
                    </div>

                    {/* Shadow Toggle */}
                    <div className="flex items-center justify-between bg-gray-50/70 p-2.5 rounded-xl border border-gray-100">
                        <span className="text-xs font-medium text-gray-700">Drop Shadow</span>
                        <button
                            type="button"
                            onClick={() => updateTransform('showShadow', !transforms.showShadow)}
                            className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                                transforms.showShadow ? 'bg-indigo-600' : 'bg-gray-300'
                            }`}
                        >
                            <div
                                className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                                    transforms.showShadow ? 'translate-x-4' : 'translate-x-0'
                                }`}
                            />
                        </button>
                    </div>

                    {/* Extra 3D Model Depth, Tilt & Head Occluder Controls */}
                    {tryOnMode === '3D' && transforms3d && updateTransform3d && (
                        <>
                            <div className="space-y-1.5 bg-violet-50/60 p-2.5 rounded-xl border border-violet-200/70">
                                <div className="flex justify-between text-xs font-medium text-violet-900">
                                    <span>3D Depth (Z)</span>
                                    <span className="font-mono text-violet-700 font-semibold">{Number(transforms3d.depthZ ?? 0)}px</span>
                                </div>
                                <input
                                    type="range"
                                    min={ADJUSTMENT_LIMITS.depthZ.min}
                                    max={ADJUSTMENT_LIMITS.depthZ.max}
                                    step={ADJUSTMENT_LIMITS.depthZ.step}
                                    value={Number(transforms3d.depthZ ?? 0)}
                                    onChange={(e) => updateTransform3d('depthZ', parseFloat(e.target.value))}
                                    className="w-full h-1.5 bg-violet-200 rounded-lg appearance-none cursor-pointer accent-violet-600"
                                />
                            </div>

                            <div className="space-y-1.5 bg-violet-50/60 p-2.5 rounded-xl border border-violet-200/70">
                                <div className="flex justify-between text-xs font-medium text-violet-900">
                                    <span>3D Pitch Tilt</span>
                                    <span className="font-mono text-violet-700 font-semibold">{Number(transforms3d.pitchOffsetDeg ?? 0)}°</span>
                                </div>
                                <input
                                    type="range"
                                    min={ADJUSTMENT_LIMITS.pitchOffsetDeg.min}
                                    max={ADJUSTMENT_LIMITS.pitchOffsetDeg.max}
                                    step={ADJUSTMENT_LIMITS.pitchOffsetDeg.step}
                                    value={Number(transforms3d.pitchOffsetDeg ?? 0)}
                                    onChange={(e) => updateTransform3d('pitchOffsetDeg', parseFloat(e.target.value))}
                                    className="w-full h-1.5 bg-violet-200 rounded-lg appearance-none cursor-pointer accent-violet-600"
                                />
                            </div>

                            <div className="flex items-center justify-between bg-violet-50/60 p-2.5 rounded-xl border border-violet-200/70">
                                <span className="text-xs font-medium text-violet-900">Ear Occlusion</span>
                                <button
                                    type="button"
                                    onClick={() => updateTransform3d('headOccluder', !transforms3d.headOccluder)}
                                    className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                                        transforms3d.headOccluder !== false ? 'bg-violet-600' : 'bg-gray-300'
                                    }`}
                                >
                                    <div
                                        className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                                            transforms3d.headOccluder !== false ? 'translate-x-4' : 'translate-x-0'
                                        }`}
                                    />
                                </button>
                            </div>
                        </>
                    )}
                </div>
            )}

            {/* Actions Bar */}
            <div className="flex items-center gap-2 pt-1">
                {/* Hold to Compare Before/After */}
                <button
                    type="button"
                    onMouseDown={() => setHideGlasses(true)}
                    onMouseUp={() => setHideGlasses(false)}
                    onTouchStart={() => setHideGlasses(true)}
                    onTouchEnd={() => setHideGlasses(false)}
                    className="flex-1 py-2.5 px-3 bg-gray-100 hover:bg-gray-200 text-gray-700 active:bg-indigo-50 active:text-indigo-600 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 select-none"
                >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                    {hideGlasses ? 'Showing Original' : 'Hold to Compare'}
                </button>

                {/* Save Snapshot Button */}
                <button
                    type="button"
                    onClick={onSaveSnapshot}
                    className="flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-500/20 hover:shadow-indigo-500/30 flex items-center justify-center gap-2"
                >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                    </svg>
                    Save & Download Look
                </button>
            </div>
        </div>
    );
}
