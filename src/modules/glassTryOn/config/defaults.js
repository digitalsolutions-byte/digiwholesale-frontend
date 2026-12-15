/**
 * defaults.js
 * 
 * Default parameters and calibration ranges for glass try-on positioning
 * and ophthalmic lens / coating simulation.
 */

export const DEFAULT_TRYON_TRANSFORMS = {
    userScale: 1.0,          // Multiplier (0.65x to 1.45x)
    offsetX: 0,              // Horizontal pixel adjustment (-100 to +100)
    offsetY: 0,              // Vertical pixel adjustment (-100 to +100)
    rotationDeg: 0,          // Manual rotation tweak (-25 deg to +25 deg)
    opacity: 1.0,            // Opacity (0.3 to 1.0)
    showShadow: true,        // Toggle drop shadow
};

export const ADJUSTMENT_LIMITS = {
    scale: { min: 0.65, max: 1.45, step: 0.01 },
    offsetX: { min: -100, max: 100, step: 1 },
    offsetY: { min: -100, max: 100, step: 1 },
    rotationDeg: { min: -25, max: 25, step: 0.5 },
    opacity: { min: 0.3, max: 1.0, step: 0.05 },
    depthZ: { min: -60, max: 60, step: 2 },
    pitchOffsetDeg: { min: -20, max: 20, step: 1 },
    yawOffsetDeg: { min: -20, max: 20, step: 1 },
};

export const DEFAULT_3D_TRYON_TRANSFORMS = {
    depthZ: 0,           // Forward/backward bridge offset in px (-60 to +60)
    pitchOffsetDeg: 0,   // Pantoscopic tilt tweak (-20 to +20 deg)
    yawOffsetDeg: 0,     // Horizontal center tweak (-20 to +20 deg)
    headOccluder: true,  // Depth-buffer occlusion masking behind ears/temples
};

export const DEFAULT_LENS_CONFIG = {
    presetId: 'CLEAR',            // Active quick preset identifier
    tintMode: 'NONE',             // 'NONE' | 'SOLID' | 'GRADIENT'
    tintColor: '#1E293B',         // Primary tint hex color
    tintBottomColor: '#CBD5E1',   // Secondary bottom color for gradient tints
    tintOpacity: 0,               // 0 to 0.90 (0% to 90% density)
    arcCoating: 'NONE',           // 'NONE' | 'GREEN' | 'BLUE' | 'GOLD' | 'MAGENTA'
    arcIntensity: 0.65,           // 0.1 to 1.0 glare sheen intensity
    photochromicUV: 0,            // 0 (Indoor clear) to 1.0 (Full UV sun activation)
    photochromicColor: '#1F2937', // Activated photochromic tint base
    mirrorCoating: 'NONE',        // 'NONE' | 'SILVER' | 'GOLD' | 'ICE_BLUE' | 'FIRE_RED'
    mirrorIntensity: 0.70,        // 0.1 to 1.0 mirror reflection strength
};

export const LENS_LIMITS = {
    tintOpacity: { min: 0, max: 0.90, step: 0.05 },
    arcIntensity: { min: 0.15, max: 1.0, step: 0.05 },
    photochromicUV: { min: 0, max: 1.0, step: 0.05 },
    mirrorIntensity: { min: 0.15, max: 1.0, step: 0.05 },
};

export const DEFAULT_BACKGROUND_CONFIG = {
    mode: 'ORIGINAL', // 'ORIGINAL' | 'COLOR' | 'IMAGE'
    color: '#FFFFFF', // Pure white studio default when color mode selected
    imageUrl: null,   // Custom uploaded or preset background image URL
    label: 'Original',
};
