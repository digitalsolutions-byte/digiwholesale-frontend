import apiInstance from './apiInstance';
import { mapErpProductToTryOnGlass } from '../modules/glassTryOn/domain/entities/Glass';

// SVG Vector Data URIs for Optical Grade Try-On Frames (with transparent lens cutouts for real-eye & coating simulation)
const SVG_FRAMES = {
    WAYFARER_BLACK: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 180" width="500" height="180"><defs><linearGradient id="g1" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%231e293b"/><stop offset="100%" stop-color="%230f172a"/></linearGradient></defs><path d="M40 40 Q70 32 210 42 Q230 43 250 52 Q270 43 290 42 Q430 32 460 40 Q475 75 455 125 Q420 155 315 150 Q285 148 275 105 Q265 92 250 92 Q235 92 225 105 Q215 148 185 150 Q80 155 45 125 Q25 75 40 40 Z M60 55 Q120 48 195 54 Q205 95 190 130 Q140 136 75 122 Q50 90 60 55 Z M440 55 Q380 48 305 54 Q295 95 310 130 Q360 136 425 122 Q450 90 440 55 Z" fill="url(%23g1)" fill-rule="evenodd" stroke="%23334155" stroke-width="4"/><path d="M60 55 Q120 48 195 54 Q205 95 190 130 Q140 136 75 122 Q50 90 60 55 Z" fill="rgba(224,242,254,0.06)" stroke="%23475569" stroke-width="3"/><path d="M440 55 Q380 48 305 54 Q295 95 310 130 Q360 136 425 122 Q450 90 440 55 Z" fill="rgba(224,242,254,0.06)" stroke="%23475569" stroke-width="3"/><circle cx="48" cy="46" r="3" fill="%23cbd5e1"/><circle cx="452" cy="46" r="3" fill="%23cbd5e1"/></svg>`,
    
    AVIATOR_GOLD: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 190" width="500" height="190"><defs><linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%23fbbf24"/><stop offset="50%" stop-color="%23d97706"/><stop offset="100%" stop-color="%2392400e"/></linearGradient></defs><line x1="80" y1="40" x2="420" y2="40" stroke="url(%23gold)" stroke-width="5" stroke-linecap="round"/><path d="M225 58 Q250 50 275 58" fill="none" stroke="url(%23gold)" stroke-width="4"/><path d="M60 48 Q130 42 215 50 Q235 90 220 145 Q160 180 95 155 Q50 115 60 48 Z" fill="rgba(15,23,42,0.22)" stroke="url(%23gold)" stroke-width="5"/><path d="M440 48 Q370 42 285 50 Q265 90 280 145 Q340 180 405 155 Q450 115 440 48 Z" fill="rgba(15,23,42,0.22)" stroke="url(%23gold)" stroke-width="5"/></svg>`,

    ROUND_TORTOISE: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 190" width="500" height="190"><defs><linearGradient id="tortoise" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%2378350f"/><stop offset="30%" stop-color="%23b45309"/><stop offset="70%" stop-color="%23451a03"/><stop offset="100%" stop-color="%2392400e"/></linearGradient></defs><path d="M210 82 Q250 65 290 82" fill="none" stroke="url(%23tortoise)" stroke-width="7" stroke-linecap="round"/><circle cx="140" cy="95" r="72" fill="rgba(255,255,255,0.06)" stroke="url(%23tortoise)" stroke-width="12"/><circle cx="360" cy="95" r="72" fill="rgba(255,255,255,0.06)" stroke="url(%23tortoise)" stroke-width="12"/></svg>`,

    CAT_EYE_ROSE: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 170" width="500" height="170"><defs><linearGradient id="rose" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%23be123c"/><stop offset="100%" stop-color="%23881337"/></linearGradient></defs><path d="M30 35 Q120 40 215 50 Q235 55 250 62 Q265 55 285 50 Q380 40 470 35 Q450 100 410 135 Q340 155 285 130 Q270 95 250 95 Q230 95 215 130 Q160 155 90 135 Q50 100 30 35 Z M55 52 Q125 50 195 62 Q185 115 135 125 Q75 118 55 52 Z M445 52 Q375 50 305 62 Q315 115 365 125 Q425 118 445 52 Z" fill="url(%23rose)" fill-rule="evenodd" stroke="%23e11d48" stroke-width="3"/><path d="M55 52 Q125 50 195 62 Q185 115 135 125 Q75 118 55 52 Z" fill="rgba(255,255,255,0.06)" stroke="%23f43f5e" stroke-width="2"/><path d="M445 52 Q375 50 305 62 Q315 115 365 125 Q425 118 445 52 Z" fill="rgba(255,255,255,0.06)" stroke="%23f43f5e" stroke-width="2"/></svg>`,

    GEOMETRIC_HEX: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 180" width="500" height="180"><defs><linearGradient id="silver" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%23f8fafc"/><stop offset="50%" stop-color="%2394a3b8"/><stop offset="100%" stop-color="%23475569"/></linearGradient></defs><path d="M210 75 Q250 62 290 75" fill="none" stroke="url(%23silver)" stroke-width="5"/><polygon points="90,40 185,40 220,95 185,150 90,150 55,95" fill="rgba(240,249,255,0.06)" stroke="url(%23silver)" stroke-width="6"/><polygon points="315,40 410,40 445,95 410,150 315,150 280,95" fill="rgba(240,249,255,0.06)" stroke="url(%23silver)" stroke-width="6"/></svg>`,

    SPORT_SHIELD: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 180" width="500" height="180"><defs><linearGradient id="revo" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%230ea5e9" stop-opacity="0.82"/><stop offset="50%" stop-color="%230284c7" stop-opacity="0.88"/><stop offset="100%" stop-color="%231e3a8a" stop-opacity="0.84"/></linearGradient></defs><path d="M35 48 Q145 30 250 42 Q355 30 465 48 Q476 92 435 135 Q350 155 290 120 Q272 95 250 95 Q228 95 210 120 Q150 155 65 135 Q24 92 35 48 Z" fill="url(%23revo)" stroke="%230f172a" stroke-width="8"/><path d="M35 48 Q145 28 250 40 Q355 28 465 48" fill="none" stroke="%230f172a" stroke-width="11" stroke-linecap="round"/></svg>`,
};

/**
 * Curated optical and sunglass frame models with 3D GLB geometry & 2.5D auto-bg support
 */
const DEFAULT_FRAME_CATALOG = [
    {
        id: 'glass-opt-1',
        name: 'Classic Urban Wayfarer 3D',
        brand: 'VisualEyes',
        sku: 'VE-OPT-101',
        category: 'FRAME',
        shape: 'RECTANGLE',
        frameColor: '#1E293B',
        lensColor: 'rgba(255, 255, 255, 0.08)',
        imageUrl: SVG_FRAMES.WAYFARER_BLACK,
        images: {
            front: SVG_FRAMES.WAYFARER_BLACK,
            left15: SVG_FRAMES.WAYFARER_BLACK,
            right15: SVG_FRAMES.WAYFARER_BLACK,
        },
        model3dUrl: '/models/glasses/wayfarer-black-3d.glb',
        model3dFormat: 'glb',
        is3dReady: true,
        aspectRatio: 2.75,
        frameWidthMm: 138,
        bridgeWidthMm: 18,
        price: 1899,
        tags: ['3D GLB', 'Acetate', 'Unisex'],
    },
    {
        id: 'glass-sun-1',
        name: 'Aviator Gold Polarized 3D',
        brand: 'AeroShades',
        sku: 'AS-AV-880',
        category: 'SUNGLASS',
        shape: 'AVIATOR',
        frameColor: '#D97706',
        lensColor: 'rgba(15, 23, 42, 0.85)',
        imageUrl: SVG_FRAMES.AVIATOR_GOLD,
        model3dUrl: '/models/glasses/aviator-gold-3d.glb',
        model3dFormat: 'glb',
        is3dReady: true,
        aspectRatio: 2.65,
        frameWidthMm: 142,
        bridgeWidthMm: 16,
        price: 3299,
        tags: ['3D GLB', 'Polarized', '24K Gold Metal'],
    },
    {
        id: 'glass-opt-2',
        name: 'Vintage Round Tortoise 3D',
        brand: 'RetroSpec',
        sku: 'RS-RND-204',
        category: 'FRAME',
        shape: 'ROUND',
        frameColor: '#78350F',
        lensColor: 'rgba(255, 255, 255, 0.08)',
        imageUrl: SVG_FRAMES.ROUND_TORTOISE,
        model3dUrl: '/models/glasses/round-tortoise-3d.glb',
        model3dFormat: 'glb',
        is3dReady: true,
        aspectRatio: 2.63,
        frameWidthMm: 135,
        bridgeWidthMm: 20,
        price: 2499,
        tags: ['3D GLB', 'Vintage', 'Round Fit'],
    },
    {
        id: 'glass-opt-3',
        name: 'Modern Cat-Eye Ruby 3D',
        brand: 'Elegance',
        sku: 'EL-CAT-502',
        category: 'FRAME',
        shape: 'CAT_EYE',
        frameColor: '#831843',
        lensColor: 'rgba(255, 255, 255, 0.08)',
        imageUrl: SVG_FRAMES.CAT_EYE_ROSE,
        model3dUrl: '/models/glasses/cat-eye-ruby-3d.glb',
        model3dFormat: 'glb',
        is3dReady: true,
        aspectRatio: 2.94,
        frameWidthMm: 136,
        bridgeWidthMm: 17,
        price: 2199,
        tags: ['3D GLB', 'Cat-Eye', 'Designer'],
    },
    {
        id: 'glass-opt-4',
        name: 'Hexagonal Geometric Titanium 3D',
        brand: 'PrismCraft',
        sku: 'PC-HEX-308',
        category: 'FRAME',
        shape: 'GEOMETRIC',
        frameColor: '#94A3B8',
        lensColor: 'rgba(255, 255, 255, 0.08)',
        imageUrl: SVG_FRAMES.GEOMETRIC_HEX,
        model3dUrl: '/models/glasses/geometric-hex-3d.glb',
        model3dFormat: 'glb',
        is3dReady: true,
        aspectRatio: 2.78,
        frameWidthMm: 140,
        bridgeWidthMm: 19,
        price: 2799,
        tags: ['3D GLB', 'Geometric', 'Titanium'],
    },
    {
        id: 'glass-sun-2',
        name: 'Sport Shield Revo Carbon 3D',
        brand: 'VelocityPro',
        sku: 'VP-SHD-910',
        category: 'SUNGLASS',
        shape: 'SQUARE',
        frameColor: '#0F172A',
        lensColor: 'rgba(2, 132, 199, 0.82)',
        imageUrl: SVG_FRAMES.SPORT_SHIELD,
        model3dUrl: '/models/glasses/sport-shield-3d.glb',
        model3dFormat: 'glb',
        is3dReady: true,
        aspectRatio: 2.78,
        frameWidthMm: 144,
        bridgeWidthMm: 16,
        price: 3699,
        tags: ['3D GLB', 'Sport Visor', 'Blue Revo'],
    },
];

/**
 * Get available frames & sunglasses catalog for Try-On.
 * Pulls live ERP frame/sunglass products with photos and merges curated 3D SVG test models.
 */
export const getGlasses = async (params = {}) => {
    let erpFrames = [];
    try {
        const res = await apiInstance.get('/api/digi/product/frames-sunglasses', {
            params: { page: 1, limit: 30, ...params },
        });
        const rawList = res?.data?.products || res?.data?.data || [];
        if (res?.data?.success && Array.isArray(rawList)) {
            erpFrames = rawList
                .map((p) => mapErpProductToTryOnGlass(p))
                .filter((g) => Boolean(g && g.imageUrl));
        }
    } catch {
        // Fallback gracefully to default catalog
    }

    const merged = [...erpFrames, ...DEFAULT_FRAME_CATALOG];
    return {
        success: true,
        data: merged,
        total: merged.length,
    };
};

export const getGlassById = async (id) => {
    const found = DEFAULT_FRAME_CATALOG.find((g) => g.id === id);
    return {
        success: Boolean(found),
        data: found || null,
    };
};

export const glassTryOnService = {
    getGlasses,
    getGlassById,
};

export default glassTryOnService;
