/**
 * constants/index.js
 * 
 * Frame categories, shapes, and ophthalmic lens / coating options.
 */

export const FRAME_CATEGORIES = [
    { id: 'ALL', label: 'All Styles' },
    { id: 'FRAME', label: 'Eyeglasses (Optical)' },
    { id: 'SUNGLASS', label: 'Sunglasses' },
];

export const FRAME_SHAPES = [
    { id: 'ALL', label: 'All Shapes' },
    { id: 'RECTANGLE', label: 'Rectangle' },
    { id: 'ROUND', label: 'Round' },
    { id: 'CAT_EYE', label: 'Cat-Eye' },
    { id: 'AVIATOR', label: 'Aviator' },
    { id: 'SQUARE', label: 'Square' },
    { id: 'GEOMETRIC', label: 'Geometric' },
];

export const TRYON_TABS = {
    MODELS: 'MODELS',
    UPLOAD: 'UPLOAD',
    CAMERA: 'CAMERA',
};

export const TRYON_MODES = {
    MODE_25D: '2.5D',
    MODE_3D: '3D',
};

export const SAMPLE_3D_MODEL_FILES = [
    { id: 'wayfarer', label: 'Wayfarer.glb', url: '/models/glasses/wayfarer-black-3d.glb' },
    { id: 'aviator', label: 'Aviator.glb', url: '/models/glasses/aviator-gold-3d.glb' },
    { id: 'round', label: 'RoundTortoise.glb', url: '/models/glasses/round-tortoise-3d.glb' },
    { id: 'cateye', label: 'CatEyeRuby.glb', url: '/models/glasses/cat-eye-ruby-3d.glb' },
    { id: 'hex', label: 'HexTitanium.glb', url: '/models/glasses/geometric-hex-3d.glb' },
    { id: 'shield', label: 'SportShield.glb', url: '/models/glasses/sport-shield-3d.glb' },
];

export const ARC_COATINGS = [
    { id: 'NONE', label: 'No ARC', shortLabel: 'None', primary: 'transparent', secondary: 'transparent', badgeColor: '#94A3B8' },
    { id: 'GREEN', label: 'Green HMC / ARC', shortLabel: 'Green ARC', primary: 'rgba(16, 185, 129, 0.34)', secondary: 'rgba(52, 211, 153, 0.14)', badgeColor: '#10B981' },
    { id: 'BLUE', label: 'Blue-Cut Shield', shortLabel: 'Blue Cut', primary: 'rgba(59, 130, 246, 0.38)', secondary: 'rgba(139, 92, 246, 0.18)', badgeColor: '#3B82F6' },
    { id: 'GOLD', label: 'Amber Gold ARC', shortLabel: 'Gold ARC', primary: 'rgba(245, 158, 11, 0.32)', secondary: 'rgba(251, 191, 36, 0.14)', badgeColor: '#F59E0B' },
    { id: 'MAGENTA', label: 'Rose Ruby ARC', shortLabel: 'Ruby ARC', primary: 'rgba(236, 72, 153, 0.30)', secondary: 'rgba(168, 85, 247, 0.14)', badgeColor: '#EC4899' },
];

export const MIRROR_COATINGS = [
    { id: 'NONE', label: 'No Mirror', colorA: 'transparent', colorB: 'transparent', badgeColor: '#94A3B8' },
    { id: 'SILVER', label: 'Silver Flash', colorA: 'rgba(241, 245, 249, 0.85)', colorB: 'rgba(148, 163, 184, 0.35)', badgeColor: '#CBD5E1' },
    { id: 'GOLD', label: '24K Gold', colorA: 'rgba(253, 224, 71, 0.82)', colorB: 'rgba(217, 119, 6, 0.38)', badgeColor: '#FBBF24' },
    { id: 'ICE_BLUE', label: 'Ice Blue', colorA: 'rgba(125, 211, 252, 0.85)', colorB: 'rgba(14, 165, 233, 0.40)', badgeColor: '#38BDF8' },
    { id: 'FIRE_RED', label: 'Fire Revo', colorA: 'rgba(252, 165, 165, 0.82)', colorB: 'rgba(239, 68, 68, 0.42)', badgeColor: '#F87171' },
];

export const TINT_PRESET_COLORS = [
    { id: 'SMOKE_GREY', label: 'Smoke Grey', hex: '#1F2937' },
    { id: 'G15_GREEN', label: 'G-15 Green', hex: '#1B3B2B' },
    { id: 'WARM_BROWN', label: 'Amber Brown', hex: '#5C3A21' },
    { id: 'OCEAN_BLUE', label: 'Ocean Blue', hex: '#1E3A8A' },
    { id: 'ROSE_TINT', label: 'Rose Blush', hex: '#9D174D' },
    { id: 'SUN_AMBER', label: 'Night Amber', hex: '#B45309' },
];

export const PHOTOCHROMIC_COLORS = [
    { id: 'GREY', label: 'Graphite Grey', hex: '#1F2937' },
    { id: 'BROWN', label: 'Warm Brown', hex: '#5C3A21' },
    { id: 'GREEN', label: 'Emerald G-15', hex: '#1B3B2B' },
];

export const LENS_PRESETS = [
    {
        id: 'CLEAR',
        label: 'Clear Rx',
        tag: 'Standard',
        description: 'Crystal-clear optical glass',
        config: {
            presetId: 'CLEAR',
            tintMode: 'NONE',
            tintOpacity: 0,
            arcCoating: 'NONE',
            photochromicUV: 0,
            mirrorCoating: 'NONE',
        },
    },
    {
        id: 'GREEN_ARC',
        label: 'Green ARC',
        tag: 'Anti-Glare',
        description: 'Clear lens + emerald anti-reflective sheen',
        config: {
            presetId: 'GREEN_ARC',
            tintMode: 'NONE',
            tintOpacity: 0,
            arcCoating: 'GREEN',
            arcIntensity: 0.65,
            photochromicUV: 0,
            mirrorCoating: 'NONE',
        },
    },
    {
        id: 'BLUE_CUT',
        label: 'Blue-Cut',
        tag: 'Digital',
        description: 'Screen protection + blue-violet reflection',
        config: {
            presetId: 'BLUE_CUT',
            tintMode: 'SOLID',
            tintColor: '#FEF3C7',
            tintOpacity: 0.08,
            arcCoating: 'BLUE',
            arcIntensity: 0.72,
            photochromicUV: 0,
            mirrorCoating: 'NONE',
        },
    },
    {
        id: 'PHOTOCHROMIC',
        label: 'Photochromic',
        tag: 'UV Adaptive',
        description: 'Clear indoors, darkens in sunlight',
        config: {
            presetId: 'PHOTOCHROMIC',
            tintMode: 'NONE',
            tintOpacity: 0,
            arcCoating: 'GREEN',
            arcIntensity: 0.50,
            photochromicUV: 0.65,
            photochromicColor: '#1F2937',
            mirrorCoating: 'NONE',
        },
    },
    {
        id: 'SOLID_TINT',
        label: 'Sun Tint',
        tag: 'Solid',
        description: 'Classic sunglasses solid color density',
        config: {
            presetId: 'SOLID_TINT',
            tintMode: 'SOLID',
            tintColor: '#1B3B2B',
            tintOpacity: 0.65,
            arcCoating: 'NONE',
            photochromicUV: 0,
            mirrorCoating: 'NONE',
        },
    },
    {
        id: 'GRADIENT_TINT',
        label: 'Gradient',
        tag: 'Dual-Tone',
        description: 'Dark top fading to light bottom for driving',
        config: {
            presetId: 'GRADIENT_TINT',
            tintMode: 'GRADIENT',
            tintColor: '#1E293B',
            tintBottomColor: '#CBD5E1',
            tintOpacity: 0.75,
            arcCoating: 'NONE',
            photochromicUV: 0,
            mirrorCoating: 'NONE',
        },
    },
    {
        id: 'MIRROR',
        label: 'Flash Mirror',
        tag: 'Metallic',
        description: 'Polarized base + reflective mirror finish',
        config: {
            presetId: 'MIRROR',
            tintMode: 'SOLID',
            tintColor: '#1F2937',
            tintOpacity: 0.70,
            arcCoating: 'NONE',
            photochromicUV: 0,
            mirrorCoating: 'ICE_BLUE',
            mirrorIntensity: 0.75,
        },
    },
];

/**
 * Formats a concise human-readable label for the current lens & coating setup.
 */
export function getLensSummaryLabel(lensConfig) {
    if (!lensConfig) return 'Clear Rx';

    const parts = [];
    if ((lensConfig.photochromicUV || 0) > 0) {
        parts.push(`Photochromic ${Math.round(lensConfig.photochromicUV * 100)}%`);
    }
    if (lensConfig.tintMode && lensConfig.tintMode !== 'NONE' && (lensConfig.tintOpacity || 0) > 0) {
        const pct = Math.round(lensConfig.tintOpacity * 100);
        parts.push(lensConfig.tintMode === 'GRADIENT' ? `Gradient ${pct}%` : `Tint ${pct}%`);
    }
    if (lensConfig.mirrorCoating && lensConfig.mirrorCoating !== 'NONE') {
        const m = MIRROR_COATINGS.find((x) => x.id === lensConfig.mirrorCoating);
        parts.push(m?.label || 'Mirror');
    }
    if (lensConfig.arcCoating && lensConfig.arcCoating !== 'NONE') {
        const a = ARC_COATINGS.find((x) => x.id === lensConfig.arcCoating);
        parts.push(a?.shortLabel || 'ARC');
    }

    return parts.length > 0 ? parts.join(' • ') : 'Clear Rx';
}

export const BACKGROUND_PRESETS = [
    {
        id: 'ORIGINAL',
        label: 'Original',
        mode: 'ORIGINAL',
        color: '#0F172A',
        imageUrl: null,
        previewStyle: { background: 'linear-gradient(135deg, #334155 0%, #0f172a 100%)' },
    },
    {
        id: 'WHITE',
        label: 'Pure White',
        mode: 'COLOR',
        color: '#FFFFFF',
        imageUrl: null,
        previewStyle: { backgroundColor: '#FFFFFF' },
    },
    {
        id: 'STUDIO_GRAY',
        label: 'Soft Studio',
        mode: 'COLOR',
        color: '#F1F5F9',
        imageUrl: null,
        previewStyle: { backgroundColor: '#F1F5F9' },
    },
    {
        id: 'OPTICAL_BOUTIQUE',
        label: 'Optical Showroom',
        mode: 'IMAGE',
        color: '#E2E8F0',
        imageUrl: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><defs><linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%23f8fafc"/><stop offset="55%" stop-color="%23e2e8f0"/><stop offset="100%" stop-color="%23cbd5e1"/></linearGradient><radialGradient id="spot" cx="50%" cy="35%" r="55%"><stop offset="0%" stop-color="rgba(255,255,255,0.9)"/><stop offset="100%" stop-color="rgba(255,255,255,0)"/></radialGradient></defs><rect width="800" height="600" fill="url(%23bg)"/><rect width="800" height="600" fill="url(%23spot)"/><rect x="0" y="470" width="800" height="130" fill="%2394a3b8" opacity="0.18"/></svg>`,
        previewStyle: { background: 'linear-gradient(135deg, #f8fafc 0%, #cbd5e1 100%)' },
    },
    {
        id: 'SUNNY_DAYLIGHT',
        label: 'Sunny Outdoor',
        mode: 'IMAGE',
        color: '#BAE6FD',
        imageUrl: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><defs><linearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="%2338bdf8"/><stop offset="65%" stop-color="%23bae6fd"/><stop offset="100%" stop-color="%23fef3c7"/></linearGradient><radialGradient id="sun" cx="80%" cy="18%" r="28%"><stop offset="0%" stop-color="%23fef08a"/><stop offset="45%" stop-color="rgba(254,240,138,0.45)"/><stop offset="100%" stop-color="rgba(254,240,138,0)"/></radialGradient></defs><rect width="800" height="600" fill="url(%23sky)"/><rect width="800" height="600" fill="url(%23sun)"/></svg>`,
        previewStyle: { background: 'linear-gradient(180deg, #38bdf8 0%, #fef3c7 100%)' },
    },
];
