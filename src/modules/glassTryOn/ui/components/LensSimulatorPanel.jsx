import {
    LENS_PRESETS,
    ARC_COATINGS,
    MIRROR_COATINGS,
    TINT_PRESET_COLORS,
    PHOTOCHROMIC_COLORS,
    getLensSummaryLabel,
} from '../../constants';
import { LENS_LIMITS } from '../../config/defaults';

export default function LensSimulatorPanel({
    lensConfig,
    onUpdateLens,
    onApplyPreset,
    onResetLens,
    variant = 'light', // 'light' | 'dark'
}) {
    const isDark = variant === 'dark';

    const cardCls = isDark
        ? 'space-y-4'
        : 'bg-white/85 backdrop-blur-md border border-gray-200/80 rounded-2xl p-4 shadow-sm space-y-4';
    const subBoxCls = isDark
        ? 'bg-slate-950/60 p-3 rounded-2xl border border-slate-800 space-y-2.5'
        : 'bg-gray-50/80 p-3 rounded-xl border border-gray-100 space-y-2.5';
    const titleCls = isDark ? 'text-xs font-bold uppercase tracking-wider text-slate-300' : 'text-xs font-bold uppercase tracking-wider text-gray-700';
    const labelCls = isDark ? 'text-xs font-semibold text-slate-300' : 'text-xs font-semibold text-gray-700';
    const mutedCls = isDark ? 'text-[10px] text-slate-400' : 'text-[10px] text-gray-500';
    const inactivePillCls = isDark
        ? 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
        : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50';
    const activePillCls = 'bg-indigo-600 text-white border-indigo-600 shadow-xs font-bold';

    const summaryLabel = getLensSummaryLabel(lensConfig);

    return (
        <div className={cardCls}>
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <h4 className={titleCls}>Ophthalmic Lens & Coating Studio</h4>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full truncate max-w-[160px] ${
                        isDark ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30' : 'bg-indigo-50 text-indigo-700'
                    }`}>
                        {summaryLabel}
                    </span>
                    <button
                        type="button"
                        onClick={onResetLens}
                        className={`text-[11px] font-semibold px-2 py-1 rounded-md transition-colors cursor-pointer ${
                            isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-gray-500 hover:text-indigo-600 hover:bg-gray-100'
                        }`}
                    >
                        Reset
                    </button>
                </div>
            </div>

            {/* Quick Optical Presets */}
            <div className="space-y-1.5">
                <span className={mutedCls}>Quick Lab Presets:</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {LENS_PRESETS.map((preset) => {
                        const isActive = lensConfig.presetId === preset.id;
                        return (
                            <button
                                key={preset.id}
                                type="button"
                                onClick={() => onApplyPreset(preset)}
                                title={preset.description}
                                className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                                    isActive
                                        ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm'
                                        : isDark
                                            ? 'bg-slate-900/90 border-slate-800 text-slate-200 hover:border-slate-700'
                                            : 'bg-white border-gray-200 text-gray-800 hover:border-indigo-300'
                                }`}
                            >
                                <p className="text-[11px] font-bold leading-tight truncate">{preset.label}</p>
                                <p className={`text-[9px] mt-0.5 truncate ${isActive ? 'text-indigo-100' : isDark ? 'text-slate-400' : 'text-gray-400'}`}>
                                    {preset.tag}
                                </p>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 1. Photochromic / Transitions UV Slider */}
            <div className={subBoxCls}>
                <div className="flex items-center justify-between gap-2">
                    <div>
                        <span className={labelCls}>☀️ Photochromic (UV Transition)</span>
                        <p className={mutedCls}>Simulate indoor clear vs outdoor sun activation</p>
                    </div>
                    <span className={`text-xs font-mono font-bold ${isDark ? 'text-amber-400' : 'text-indigo-600'}`}>
                        {Math.round((lensConfig.photochromicUV || 0) * 100)}% UV
                    </span>
                </div>

                <input
                    type="range"
                    min={LENS_LIMITS.photochromicUV.min}
                    max={LENS_LIMITS.photochromicUV.max}
                    step={LENS_LIMITS.photochromicUV.step}
                    value={Number(lensConfig.photochromicUV || 0)}
                    onChange={(e) => onUpdateLens('photochromicUV', parseFloat(e.target.value))}
                    className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-indigo-600 ${
                        isDark ? 'bg-slate-700' : 'bg-gray-200'
                    }`}
                />

                <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className={mutedCls}>Indoor Clear → Direct Sunlight</span>
                    <div className="flex items-center gap-1.5">
                        {PHOTOCHROMIC_COLORS.map((pc) => {
                            const selected = lensConfig.photochromicColor === pc.hex;
                            return (
                                <button
                                    key={pc.id}
                                    type="button"
                                    onClick={() => {
                                        onUpdateLens('photochromicColor', pc.hex);
                                        if (!lensConfig.photochromicUV) {
                                            onUpdateLens('photochromicUV', 0.65);
                                        }
                                    }}
                                    title={`Photochromic ${pc.label}`}
                                    className={`w-4 h-4 rounded-full border-2 transition-transform cursor-pointer ${
                                        selected ? 'border-indigo-500 scale-125' : 'border-white/60 hover:scale-110'
                                    }`}
                                    style={{ backgroundColor: pc.hex }}
                                />
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* 2. Anti-Reflective Coating (ARC) */}
            <div className={subBoxCls}>
                <div className="flex items-center justify-between">
                    <span className={labelCls}>✨ Anti-Reflective Coating (ARC Glare)</span>
                    {lensConfig.arcCoating !== 'NONE' && (
                        <span className={`text-[11px] font-mono font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                            {Math.round((lensConfig.arcIntensity ?? 0.65) * 100)}%
                        </span>
                    )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                    {ARC_COATINGS.map((arc) => {
                        const isActive = lensConfig.arcCoating === arc.id;
                        return (
                            <button
                                key={arc.id}
                                type="button"
                                onClick={() => onUpdateLens('arcCoating', arc.id)}
                                className={`text-[11px] px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer ${
                                    isActive ? activePillCls : inactivePillCls
                                }`}
                            >
                                <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: arc.badgeColor }}
                                />
                                {arc.shortLabel}
                            </button>
                        );
                    })}
                </div>

                {lensConfig.arcCoating !== 'NONE' && (
                    <div className="space-y-1 pt-1">
                        <div className="flex justify-between text-[10px]">
                            <span className={mutedCls}>Coating Reflection Intensity</span>
                        </div>
                        <input
                            type="range"
                            min={LENS_LIMITS.arcIntensity.min}
                            max={LENS_LIMITS.arcIntensity.max}
                            step={LENS_LIMITS.arcIntensity.step}
                            value={Number(lensConfig.arcIntensity ?? 0.65)}
                            onChange={(e) => onUpdateLens('arcIntensity', parseFloat(e.target.value))}
                            className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-emerald-500 ${
                                isDark ? 'bg-slate-700' : 'bg-gray-200'
                            }`}
                        />
                    </div>
                )}
            </div>

            {/* 3. Custom Prescription Tint (Solid / Gradient) */}
            <div className={subBoxCls}>
                <div className="flex items-center justify-between gap-2">
                    <span className={labelCls}>🎨 Custom Lens Tint</span>
                    <div className="flex items-center gap-1">
                        {[
                            { id: 'NONE', label: 'Off' },
                            { id: 'SOLID', label: 'Solid' },
                            { id: 'GRADIENT', label: 'Gradient' },
                        ].map((m) => (
                            <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                    onUpdateLens('tintMode', m.id);
                                    if (m.id !== 'NONE' && (!lensConfig.tintOpacity || lensConfig.tintOpacity === 0)) {
                                        onUpdateLens('tintOpacity', m.id === 'GRADIENT' ? 0.70 : 0.55);
                                    }
                                }}
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md border transition-all cursor-pointer ${
                                    lensConfig.tintMode === m.id ? activePillCls : inactivePillCls
                                }`}
                            >
                                {m.label}
                            </button>
                        ))}
                    </div>
                </div>

                {lensConfig.tintMode !== 'NONE' && (
                    <div className="space-y-2.5 pt-1">
                        {/* Swatches + Custom Color Pickers */}
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                                {TINT_PRESET_COLORS.map((swatch) => {
                                    const selected = lensConfig.tintColor?.toLowerCase() === swatch.hex.toLowerCase();
                                    return (
                                        <button
                                            key={swatch.id}
                                            type="button"
                                            onClick={() => onUpdateLens('tintColor', swatch.hex)}
                                            title={swatch.label}
                                            className={`w-5 h-5 rounded-full border-2 transition-transform cursor-pointer ${
                                                selected ? 'border-indigo-500 scale-115 shadow-sm' : 'border-white/70 hover:scale-110'
                                            }`}
                                            style={{ backgroundColor: swatch.hex }}
                                        />
                                    );
                                })}
                            </div>

                            <div className="flex items-center gap-2">
                                <label className="flex items-center gap-1 cursor-pointer" title="Primary / Top Tint Color">
                                    <span className={mutedCls}>{lensConfig.tintMode === 'GRADIENT' ? 'Top' : 'Color'}</span>
                                    <input
                                        type="color"
                                        value={lensConfig.tintColor || '#1E293B'}
                                        onChange={(e) => onUpdateLens('tintColor', e.target.value)}
                                        className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                                    />
                                </label>
                                {lensConfig.tintMode === 'GRADIENT' && (
                                    <label className="flex items-center gap-1 cursor-pointer" title="Gradient Bottom Fade Color">
                                        <span className={mutedCls}>Bottom</span>
                                        <input
                                            type="color"
                                            value={lensConfig.tintBottomColor || '#CBD5E1'}
                                            onChange={(e) => onUpdateLens('tintBottomColor', e.target.value)}
                                            className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                                        />
                                    </label>
                                )}
                            </div>
                        </div>

                        {/* Tint Darkness Slider */}
                        <div className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                                <span className={mutedCls}>Tint Density (Darkness)</span>
                                <span className={`font-mono font-bold ${isDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
                                    {Math.round((lensConfig.tintOpacity || 0) * 100)}%
                                </span>
                            </div>
                            <input
                                type="range"
                                min={LENS_LIMITS.tintOpacity.min}
                                max={LENS_LIMITS.tintOpacity.max}
                                step={LENS_LIMITS.tintOpacity.step}
                                value={Number(lensConfig.tintOpacity || 0)}
                                onChange={(e) => onUpdateLens('tintOpacity', parseFloat(e.target.value))}
                                className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-indigo-600 ${
                                    isDark ? 'bg-slate-700' : 'bg-gray-200'
                                }`}
                            />
                        </div>
                    </div>
                )}
            </div>

            {/* 4. Mirror Coating (Sunglass Finish) */}
            <div className={subBoxCls}>
                <div className="flex items-center justify-between">
                    <span className={labelCls}>🪞 Mirror Finish Coating</span>
                    {lensConfig.mirrorCoating !== 'NONE' && (
                        <span className={`text-[11px] font-mono font-bold ${isDark ? 'text-sky-400' : 'text-indigo-600'}`}>
                            {Math.round((lensConfig.mirrorIntensity ?? 0.7) * 100)}%
                        </span>
                    )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                    {MIRROR_COATINGS.map((mirror) => {
                        const isActive = lensConfig.mirrorCoating === mirror.id;
                        return (
                            <button
                                key={mirror.id}
                                type="button"
                                onClick={() => onUpdateLens('mirrorCoating', mirror.id)}
                                className={`text-[11px] px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer ${
                                    isActive ? activePillCls : inactivePillCls
                                }`}
                            >
                                <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: mirror.badgeColor }}
                                />
                                {mirror.label}
                            </button>
                        );
                    })}
                </div>

                {lensConfig.mirrorCoating !== 'NONE' && (
                    <div className="space-y-1 pt-1">
                        <input
                            type="range"
                            min={LENS_LIMITS.mirrorIntensity.min}
                            max={LENS_LIMITS.mirrorIntensity.max}
                            step={LENS_LIMITS.mirrorIntensity.step}
                            value={Number(lensConfig.mirrorIntensity ?? 0.7)}
                            onChange={(e) => onUpdateLens('mirrorIntensity', parseFloat(e.target.value))}
                            className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-sky-500 ${
                                isDark ? 'bg-slate-700' : 'bg-gray-200'
                            }`}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}
