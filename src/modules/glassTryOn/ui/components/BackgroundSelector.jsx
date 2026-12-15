import { useRef, useState } from 'react';
import { BACKGROUND_PRESETS } from '../../constants';

export default function BackgroundSelector({
    backgroundConfig,
    onApplyPreset,
    onSelectColor,
    onUploadImage,
    variant = 'light', // 'light' | 'dark'
}) {
    const bgFileInputRef = useRef(null);
    const [uploadedBgUrl, setUploadedBgUrl] = useState(null);

    const isDark = variant === 'dark';
    const labelCls = isDark ? 'text-xs font-bold text-slate-300' : 'text-xs font-bold text-gray-700';
    const mutedCls = isDark ? 'text-[10px] text-slate-400' : 'text-[10px] text-gray-500';
    const containerCls = isDark
        ? 'pt-3 mt-3 border-t border-slate-800 space-y-2'
        : 'pt-3 mt-3 border-t border-gray-100 space-y-2';

    const handleBgFileUpload = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            alert('Please upload a valid image file (JPG, PNG, WebP).');
            return;
        }
        const reader = new FileReader();
        reader.onload = (ev) => {
            if (ev.target?.result) {
                setUploadedBgUrl(ev.target.result);
                onUploadImage(ev.target.result, file.name.replace(/\.[^/.]+$/, ''));
            }
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    const activeMode = backgroundConfig?.mode || 'ORIGINAL';
    const activeColor = (backgroundConfig?.color || '').toUpperCase();
    const activeImage = backgroundConfig?.imageUrl || null;

    return (
        <div className={containerCls}>
            <div className="flex items-center justify-between gap-2">
                <div>
                    <span className={labelCls}>🖼️ Studio Background</span>
                    <p className={mutedCls}>Choose pure white, custom color, or upload your own backdrop</p>
                </div>
                {activeMode !== 'ORIGINAL' && (
                    <button
                        type="button"
                        onClick={() => onApplyPreset(BACKGROUND_PRESETS[0])}
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md cursor-pointer ${
                            isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-gray-500 hover:text-indigo-600 hover:bg-gray-100'
                        }`}
                    >
                        Reset
                    </button>
                )}
            </div>

            <input
                type="file"
                ref={bgFileInputRef}
                accept="image/*"
                onChange={handleBgFileUpload}
                className="hidden"
            />

            <div className="flex items-center gap-1.5 flex-wrap">
                {BACKGROUND_PRESETS.map((preset) => {
                    const isSelected =
                        (preset.mode === 'ORIGINAL' && activeMode === 'ORIGINAL') ||
                        (preset.mode === 'COLOR' && activeMode === 'COLOR' && activeColor === preset.color.toUpperCase()) ||
                        (preset.mode === 'IMAGE' && activeMode === 'IMAGE' && activeImage === preset.imageUrl);

                    return (
                        <button
                            key={preset.id}
                            type="button"
                            onClick={() => onApplyPreset(preset)}
                            className={`text-[11px] font-semibold px-2.5 py-1 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer ${
                                isSelected
                                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs font-bold'
                                    : isDark
                                        ? 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-indigo-300 hover:bg-white'
                            }`}
                        >
                            <span
                                className="w-3 h-3 rounded-full border border-gray-300 shrink-0"
                                style={preset.previewStyle}
                            />
                            <span>{preset.label}</span>
                        </button>
                    );
                })}

                {/* Custom Solid Color Picker */}
                <label
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer ${
                        activeMode === 'COLOR' && activeColor !== '#FFFFFF' && activeColor !== '#F1F5F9'
                            ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs font-bold'
                            : isDark
                                ? 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-indigo-300 hover:bg-white'
                    }`}
                    title="Pick any custom solid background color"
                >
                    <input
                        type="color"
                        value={backgroundConfig?.color || '#FFFFFF'}
                        onChange={(e) => onSelectColor(e.target.value)}
                        className="w-3.5 h-3.5 rounded cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span>Color</span>
                </label>

                {/* Upload Custom Background Image */}
                <button
                    type="button"
                    onClick={() => bgFileInputRef.current?.click()}
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-xl border border-dashed transition-all flex items-center gap-1.5 cursor-pointer ${
                        activeMode === 'IMAGE' && uploadedBgUrl && activeImage === uploadedBgUrl
                            ? 'bg-indigo-600 text-white border-indigo-400 shadow-xs'
                            : isDark
                                ? 'bg-indigo-950/30 text-indigo-300 border-indigo-500/50 hover:bg-indigo-900/40'
                                : 'bg-indigo-50/60 text-indigo-700 border-indigo-300 hover:bg-indigo-100/80'
                    }`}
                    title="Upload your own showroom or custom photo background"
                >
                    {uploadedBgUrl && activeImage === uploadedBgUrl ? (
                        <img src={uploadedBgUrl} alt="" className="w-3.5 h-3.5 rounded object-cover border border-white/60" />
                    ) : (
                        <span>+</span>
                    )}
                    <span>{uploadedBgUrl ? 'Custom BG' : 'Upload BG'}</span>
                </button>
            </div>
        </div>
    );
}
