/**
 * generateSample3DGlasses.mjs
 *
 * Generates 6 real binary glTF 2.0 (.glb) 3D eyewear models in public/models/glasses/
 * for Virtual 3D Try-On testing and user sample downloads.
 *
 * Usage:
 *   node scripts/generateSample3DGlasses.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_DIR = path.resolve(__dirname, '../public/models/glasses');

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Geometry Helpers
// ---------------------------------------------------------------------------

/**
 * Applies subtle optical wraparound base-curve curvature (convex +Z in center,
 * curving back smoothly toward outer temporal hinges).
 */
function applyFaceWrapCurve(geometry, maxWrapZ = 0.028, halfSpanX = 0.69) {
    const pos = geometry.attributes.position;
    if (!pos) return geometry;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const normX = Math.min(1.2, Math.abs(x) / halfSpanX);
        const curveOffset = maxWrapZ * (1 - normX * normX);
        pos.setZ(i, z + curveOffset);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    return geometry;
}

/**
 * Generates planar UVs normalized cleanly across X/Y bounds so gradient textures
 * map properly onto custom 3D lenses.
 */
function normalizePlanarUVs(geometry) {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    const pos = geometry.attributes.position;
    if (!pos || !box) return geometry;

    const minX = box.min.x;
    const maxX = box.max.x;
    const minY = box.min.y;
    const maxY = box.max.y;
    const spanX = Math.max(1e-5, maxX - minX);
    const spanY = Math.max(1e-5, maxY - minY);

    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
        uvs[i * 2] = (pos.getX(i) - minX) / spanX;
        uvs[i * 2 + 1] = (pos.getY(i) - minY) / spanY;
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geometry;
}

/**
 * Builds a ring-like ExtrudeGeometry (outer shape minus inner hole) with bevel.
 */
function createRimGeometry(outerPoints, innerPoints, { depth = 0.028, bevelSize = 0.01, bevelThickness = 0.01 } = {}) {
    const outerShape = new THREE.Shape(outerPoints);
    if (innerPoints && innerPoints.length >= 3) {
        const hole = new THREE.Path(innerPoints);
        outerShape.holes.push(hole);
    }
    const geo = new THREE.ExtrudeGeometry(outerShape, {
        depth,
        bevelEnabled: bevelSize > 0,
        bevelSegments: 2,
        steps: 1,
        bevelSize,
        bevelThickness,
        curveSegments: 24,
    });
    geo.translate(0, 0, -depth * 0.5);
    return geo;
}

function createLensFromPoints(points, depth = 0.008) {
    const shape = new THREE.Shape(points);
    const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
        curveSegments: 24,
    });
    geo.translate(0, 0, -depth * 0.5);
    normalizePlanarUVs(geo);
    return geo;
}

function createCurvedTube(points, radius = 0.014, tubularSegments = 48, radialSegments = 10, closed = false) {
    const curve = new THREE.CatmullRomCurve3(points, closed, 'catmullrom', 0.45);
    return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
}

function createAcetateTemple(sideSign, hingeY = 0.055, radiusX = 0.685, thickness = 0.02) {
    const pts = [
        new THREE.Vector3(sideSign * radiusX, hingeY, -0.01),
        new THREE.Vector3(sideSign * (radiusX + 0.025), hingeY + 0.005, -0.22),
        new THREE.Vector3(sideSign * (radiusX + 0.015), hingeY + 0.012, -0.62),
        new THREE.Vector3(sideSign * (radiusX - 0.005), hingeY - 0.015, -0.98),
        new THREE.Vector3(sideSign * (radiusX - 0.04), hingeY - 0.14, -1.16),
        new THREE.Vector3(sideSign * (radiusX - 0.065), hingeY - 0.25, -1.24),
    ];

    const prof = new THREE.Shape();
    const w = thickness * 0.65;
    const h = thickness * 1.45;
    prof.moveTo(-w, -h);
    prof.lineTo(w, -h);
    prof.lineTo(w, h);
    prof.lineTo(-w, h);
    prof.closePath();

    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.ExtrudeGeometry(prof, {
        steps: 36,
        bevelEnabled: false,
        extrudePath: curve,
    });
}

function createMetalTempleWithTip(sideSign, hingeY = 0.055, radiusX = 0.685, radius = 0.011) {
    const metalPts = [
        new THREE.Vector3(sideSign * radiusX, hingeY, -0.01),
        new THREE.Vector3(sideSign * (radiusX + 0.022), hingeY + 0.004, -0.22),
        new THREE.Vector3(sideSign * (radiusX + 0.014), hingeY + 0.008, -0.64),
        new THREE.Vector3(sideSign * radiusX, hingeY - 0.006, -0.94),
    ];
    const tipPts = [
        new THREE.Vector3(sideSign * radiusX, hingeY - 0.006, -0.92),
        new THREE.Vector3(sideSign * (radiusX - 0.02), hingeY - 0.07, -1.08),
        new THREE.Vector3(sideSign * (radiusX - 0.055), hingeY - 0.22, -1.21),
    ];
    return {
        metalGeo: createCurvedTube(metalPts, radius, 28, 8, false),
        tipGeo: createCurvedTube(tipPts, radius * 1.65, 18, 8, false),
    };
}

function createHingeBlock(x, y, z = -0.01) {
    const geo = new THREE.BoxGeometry(0.05, 0.042, 0.042);
    geo.translate(x, y, z);
    return geo;
}

function createNosePads(y = -0.045, xOffset = 0.085, z = -0.028) {
    const padL = new THREE.SphereGeometry(0.022, 10, 8);
    padL.scale(0.55, 1.35, 0.75);
    padL.rotateZ(-0.22);
    padL.translate(xOffset, y, z);

    const padR = new THREE.SphereGeometry(0.022, 10, 8);
    padR.scale(0.55, 1.35, 0.75);
    padR.rotateZ(0.22);
    padR.translate(-xOffset, y, z);

    return [padL, padR];
}

function mirrorPointsX(points) {
    return [...points].reverse().map((p) => new THREE.Vector2(-p.x, p.y));
}

function roundedRectPoints(cx, cy, w, h, r) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const pts = [];
    const corners = [
        { x: cx + hw - r, y: cy + hh - r, a0: 0, a1: Math.PI / 2 },
        { x: cx - hw + r, y: cy + hh - r, a0: Math.PI / 2, a1: Math.PI },
        { x: cx - hw + r, y: cy - hh + r, a0: Math.PI, a1: (3 * Math.PI) / 2 },
        { x: cx + hw - r, y: cy - hh + r, a0: (3 * Math.PI) / 2, a1: Math.PI * 2 },
    ];
    for (const c of corners) {
        const steps = 6;
        for (let i = 0; i <= steps; i++) {
            const a = c.a0 + ((c.a1 - c.a0) * i) / steps;
            pts.push(new THREE.Vector2(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r));
        }
    }
    return pts;
}

function circlePoints(cx, cy, radius, segments = 32) {
    const pts = [];
    for (let i = 0; i < segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        pts.push(new THREE.Vector2(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius));
    }
    return pts;
}

function polygonPoints(cx, cy, rx, ry, sides = 6, rotOffset = 0) {
    const pts = [];
    for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2 + rotOffset;
        pts.push(new THREE.Vector2(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry));
    }
    return pts;
}

function createMaterial({ name, color, opacity = 1, metallic = 0.1, roughness = 0.35 }) {
    const c = new THREE.Color(color);
    return {
        name,
        pbrMetallicRoughness: {
            baseColorFactor: [c.r, c.g, c.b, opacity],
            metallicFactor: metallic,
            roughnessFactor: roughness,
        },
        doubleSided: true,
        ...(opacity < 0.999 ? { alphaMode: 'BLEND' } : {}),
    };
}

// ---------------------------------------------------------------------------
// 6 Eyewear Model Builders
// ---------------------------------------------------------------------------

function buildWayfarer() {
    const frameMat = createMaterial({ name: 'EbonyAcetate', color: '#141923', metallic: 0.08, roughness: 0.24 });
    const silverMat = createMaterial({ name: 'BrushedSilver', color: '#CBD5E1', metallic: 0.92, roughness: 0.22 });
    const lensMat = createMaterial({ name: 'ClearCrystal', color: '#E0F2FE', opacity: 0.22, metallic: 0.08, roughness: 0.05 });

    // Classic trapezoidal Wayfarer outer & inner eye contours (Right side +X)
    const rightInner = [
        new THREE.Vector2(0.115, 0.125),
        new THREE.Vector2(0.28, 0.145),
        new THREE.Vector2(0.54, 0.14),
        new THREE.Vector2(0.60, 0.08),
        new THREE.Vector2(0.56, -0.115),
        new THREE.Vector2(0.45, -0.175),
        new THREE.Vector2(0.22, -0.17),
        new THREE.Vector2(0.115, -0.095),
    ];
    const rightOuter = [
        new THREE.Vector2(0.06, 0.165),
        new THREE.Vector2(0.28, 0.195),
        new THREE.Vector2(0.64, 0.185),
        new THREE.Vector2(0.69, 0.125),
        new THREE.Vector2(0.645, -0.135),
        new THREE.Vector2(0.48, -0.225),
        new THREE.Vector2(0.20, -0.22),
        new THREE.Vector2(0.065, -0.11),
    ];
    const leftInner = mirrorPointsX(rightInner);
    const leftOuter = mirrorPointsX(rightOuter);

    const rimRightGeo = applyFaceWrapCurve(createRimGeometry(rightOuter, rightInner, { depth: 0.032, bevelSize: 0.014, bevelThickness: 0.014 }));
    const rimLeftGeo = applyFaceWrapCurve(createRimGeometry(leftOuter, leftInner, { depth: 0.032, bevelSize: 0.014, bevelThickness: 0.014 }));

    // Sculpted Keyhole Bridge
    const bridgeCurve = [
        new THREE.Vector3(-0.085, 0.095, 0.005),
        new THREE.Vector3(-0.04, 0.125, 0.015),
        new THREE.Vector3(0, 0.132, 0.02),
        new THREE.Vector3(0.04, 0.125, 0.015),
        new THREE.Vector3(0.085, 0.095, 0.005),
    ];
    const bridgeGeo = applyFaceWrapCurve(createCurvedTube(bridgeCurve, 0.024, 18, 10, false));

    const lensLeftGeo = applyFaceWrapCurve(createLensFromPoints(leftInner));
    const lensRightGeo = applyFaceWrapCurve(createLensFromPoints(rightInner));

    const templeLeftGeo = createAcetateTemple(-1, 0.095, 0.675, 0.022);
    const templeRightGeo = createAcetateTemple(1, 0.095, 0.675, 0.022);

    const rivetLeft = applyFaceWrapCurve(createHingeBlock(-0.635, 0.135, 0.018));
    rivetLeft.scale(0.6, 0.4, 0.5);
    const rivetRight = applyFaceWrapCurve(createHingeBlock(0.635, 0.135, 0.018));
    rivetRight.scale(0.6, 0.4, 0.5);

    return {
        materials: [frameMat, silverMat, lensMat],
        nodes: [
            { name: 'Frame_Front_Right', geometry: rimRightGeo, materialIndex: 0 },
            { name: 'Frame_Front_Left', geometry: rimLeftGeo, materialIndex: 0 },
            { name: 'Bridge', geometry: bridgeGeo, materialIndex: 0 },
            { name: 'Temple_Left', geometry: templeLeftGeo, materialIndex: 0 },
            { name: 'Temple_Right', geometry: templeRightGeo, materialIndex: 0 },
            { name: 'Accents_Left', geometry: rivetLeft, materialIndex: 1 },
            { name: 'Accents_Right', geometry: rivetRight, materialIndex: 1 },
            { name: 'Lens_Left', geometry: lensLeftGeo, materialIndex: 2 },
            { name: 'Lens_Right', geometry: lensRightGeo, materialIndex: 2 },
        ],
    };
}

function buildAviator() {
    const goldMat = createMaterial({ name: 'Gold24K', color: '#E2A93B', metallic: 0.94, roughness: 0.20 });
    const tipMat = createMaterial({ name: 'TortoiseTip', color: '#3B2314', metallic: 0.05, roughness: 0.30 });
    const padMat = createMaterial({ name: 'SiliconePad', color: '#E2E8F0', opacity: 0.65, metallic: 0.0, roughness: 0.25 });
    const lensMat = createMaterial({ name: 'G15Polarized', color: '#1E3A2B', opacity: 0.78, metallic: 0.12, roughness: 0.06 });

    // Teardrop Aviator contour (+X side)
    const teardropRight = [
        new THREE.Vector2(0.11, 0.12),
        new THREE.Vector2(0.32, 0.155),
        new THREE.Vector2(0.56, 0.135),
        new THREE.Vector2(0.64, 0.03),
        new THREE.Vector2(0.59, -0.14),
        new THREE.Vector2(0.42, -0.255),
        new THREE.Vector2(0.22, -0.235),
        new THREE.Vector2(0.10, -0.09),
    ];
    const teardropLeft = mirrorPointsX(teardropRight);

    const to3DCurve = (pts) => pts.map((p) => new THREE.Vector3(p.x, p.y, 0));
    const wireRightGeo = applyFaceWrapCurve(createCurvedTube(to3DCurve(teardropRight), 0.015, 48, 10, true));
    const wireLeftGeo = applyFaceWrapCurve(createCurvedTube(to3DCurve(teardropLeft), 0.015, 48, 10, true));

    // Double Aviator Brow Bar + Lower Bridge
    const topBarGeo = applyFaceWrapCurve(createCurvedTube([
        new THREE.Vector3(-0.32, 0.165, 0),
        new THREE.Vector3(-0.15, 0.175, 0),
        new THREE.Vector3(0, 0.178, 0),
        new THREE.Vector3(0.15, 0.175, 0),
        new THREE.Vector3(0.32, 0.165, 0),
    ], 0.012, 24, 8, false));

    const lowerBridgeGeo = applyFaceWrapCurve(createCurvedTube([
        new THREE.Vector3(-0.11, 0.065, 0),
        new THREE.Vector3(0, 0.088, 0.008),
        new THREE.Vector3(0.11, 0.065, 0),
    ], 0.012, 18, 8, false));

    const { metalGeo: tMetalL, tipGeo: tTipL } = createMetalTempleWithTip(-1, 0.065, 0.65, 0.011);
    const { metalGeo: tMetalR, tipGeo: tTipR } = createMetalTempleWithTip(1, 0.065, 0.65, 0.011);
    const [padL, padR] = createNosePads(-0.025, 0.08, -0.025);

    const lensRightGeo = applyFaceWrapCurve(createLensFromPoints(teardropRight));
    const lensLeftGeo = applyFaceWrapCurve(createLensFromPoints(teardropLeft));

    return {
        materials: [goldMat, tipMat, padMat, lensMat],
        nodes: [
            { name: 'Frame_Right', geometry: wireRightGeo, materialIndex: 0 },
            { name: 'Frame_Left', geometry: wireLeftGeo, materialIndex: 0 },
            { name: 'Brow_Bar', geometry: topBarGeo, materialIndex: 0 },
            { name: 'Bridge', geometry: lowerBridgeGeo, materialIndex: 0 },
            { name: 'Temple_Left', geometry: tMetalL, materialIndex: 0 },
            { name: 'Temple_Right', geometry: tMetalR, materialIndex: 0 },
            { name: 'Temple_Tip_Left', geometry: tTipL, materialIndex: 1 },
            { name: 'Temple_Tip_Right', geometry: tTipR, materialIndex: 1 },
            { name: 'Nose_Pad_Left', geometry: padL, materialIndex: 2 },
            { name: 'Nose_Pad_Right', geometry: padR, materialIndex: 2 },
            { name: 'Lens_Right', geometry: lensRightGeo, materialIndex: 3 },
            { name: 'Lens_Left', geometry: lensLeftGeo, materialIndex: 3 },
        ],
    };
}

function buildRoundTortoise() {
    const tortoiseMat = createMaterial({ name: 'TortoiseAcetate', color: '#78350F', metallic: 0.10, roughness: 0.22 });
    const bronzeMat = createMaterial({ name: 'ChampagneMetal', color: '#D4A373', metallic: 0.88, roughness: 0.25 });
    const lensMat = createMaterial({ name: 'ClearCrystal', color: '#F0F9FF', opacity: 0.20, metallic: 0.05, roughness: 0.04 });

    const rightInner = circlePoints(0.355, -0.02, 0.215, 32);
    const rightOuter = circlePoints(0.355, -0.02, 0.265, 32);
    const leftInner = circlePoints(-0.355, -0.02, 0.215, 32);
    const leftOuter = circlePoints(-0.355, -0.02, 0.265, 32);

    const rimRight = applyFaceWrapCurve(createRimGeometry(rightOuter, rightInner, { depth: 0.028, bevelSize: 0.011, bevelThickness: 0.011 }));
    const rimLeft = applyFaceWrapCurve(createRimGeometry(leftOuter, leftInner, { depth: 0.028, bevelSize: 0.011, bevelThickness: 0.011 }));

    const bridgeGeo = applyFaceWrapCurve(createCurvedTube([
        new THREE.Vector3(-0.105, 0.03, 0),
        new THREE.Vector3(-0.045, 0.072, 0.012),
        new THREE.Vector3(0, 0.082, 0.016),
        new THREE.Vector3(0.045, 0.072, 0.012),
        new THREE.Vector3(0.105, 0.03, 0),
    ], 0.016, 20, 10, false));

    const endL = applyFaceWrapCurve(createHingeBlock(-0.625, 0.03, -0.005));
    const endR = applyFaceWrapCurve(createHingeBlock(0.625, 0.03, -0.005));
    const { metalGeo: tMetalL, tipGeo: tTipL } = createMetalTempleWithTip(-1, 0.03, 0.64, 0.012);
    const { metalGeo: tMetalR, tipGeo: tTipR } = createMetalTempleWithTip(1, 0.03, 0.64, 0.012);

    const lensRightGeo = applyFaceWrapCurve(createLensFromPoints(rightInner));
    const lensLeftGeo = applyFaceWrapCurve(createLensFromPoints(leftInner));

    return {
        materials: [tortoiseMat, bronzeMat, lensMat],
        nodes: [
            { name: 'Frame_Right', geometry: rimRight, materialIndex: 0 },
            { name: 'Frame_Left', geometry: rimLeft, materialIndex: 0 },
            { name: 'Endpiece_Left', geometry: endL, materialIndex: 0 },
            { name: 'Endpiece_Right', geometry: endR, materialIndex: 0 },
            { name: 'Bridge', geometry: bridgeGeo, materialIndex: 1 },
            { name: 'Temple_Left', geometry: tMetalL, materialIndex: 1 },
            { name: 'Temple_Right', geometry: tMetalR, materialIndex: 1 },
            { name: 'Temple_Tip_Left', geometry: tTipL, materialIndex: 0 },
            { name: 'Temple_Tip_Right', geometry: tTipR, materialIndex: 0 },
            { name: 'Lens_Right', geometry: lensRightGeo, materialIndex: 2 },
            { name: 'Lens_Left', geometry: lensLeftGeo, materialIndex: 2 },
        ],
    };
}

function buildCatEye() {
    const rubyMat = createMaterial({ name: 'RubyAcetate', color: '#9F1239', metallic: 0.14, roughness: 0.20 });
    const goldMat = createMaterial({ name: 'RoseGoldAccent', color: '#F59E0B', metallic: 0.90, roughness: 0.22 });
    const lensMat = createMaterial({ name: 'ClearOptical', color: '#FFF1F2', opacity: 0.22, metallic: 0.06, roughness: 0.05 });

    const rightInner = [
        new THREE.Vector2(0.115, 0.06),
        new THREE.Vector2(0.32, 0.115),
        new THREE.Vector2(0.56, 0.165),
        new THREE.Vector2(0.59, 0.075),
        new THREE.Vector2(0.49, -0.145),
        new THREE.Vector2(0.28, -0.175),
        new THREE.Vector2(0.125, -0.10),
    ];
    const rightOuter = [
        new THREE.Vector2(0.06, 0.095),
        new THREE.Vector2(0.32, 0.165),
        new THREE.Vector2(0.68, 0.235),
        new THREE.Vector2(0.71, 0.165),
        new THREE.Vector2(0.55, -0.185),
        new THREE.Vector2(0.26, -0.22),
        new THREE.Vector2(0.068, -0.125),
    ];
    const leftInner = mirrorPointsX(rightInner);
    const leftOuter = mirrorPointsX(rightOuter);

    const rimRight = applyFaceWrapCurve(createRimGeometry(rightOuter, rightInner, { depth: 0.03, bevelSize: 0.012, bevelThickness: 0.012 }));
    const rimLeft = applyFaceWrapCurve(createRimGeometry(leftOuter, leftInner, { depth: 0.03, bevelSize: 0.012, bevelThickness: 0.012 }));

    const bridgeGeo = applyFaceWrapCurve(createCurvedTube([
        new THREE.Vector3(-0.08, 0.04, 0.005),
        new THREE.Vector3(0, 0.085, 0.016),
        new THREE.Vector3(0.08, 0.04, 0.005),
    ], 0.02, 16, 8, false));

    const wingAccentR = applyFaceWrapCurve(createHingeBlock(0.64, 0.185, 0.015));
    wingAccentR.scale(0.8, 0.35, 0.4);
    const wingAccentL = applyFaceWrapCurve(createHingeBlock(-0.64, 0.185, 0.015));
    wingAccentL.scale(0.8, 0.35, 0.4);

    const templeL = createAcetateTemple(-1, 0.14, 0.675, 0.018);
    const templeR = createAcetateTemple(1, 0.14, 0.675, 0.018);

    const lensRightGeo = applyFaceWrapCurve(createLensFromPoints(rightInner));
    const lensLeftGeo = applyFaceWrapCurve(createLensFromPoints(leftInner));

    return {
        materials: [rubyMat, goldMat, lensMat],
        nodes: [
            { name: 'Frame_Right', geometry: rimRight, materialIndex: 0 },
            { name: 'Frame_Left', geometry: rimLeft, materialIndex: 0 },
            { name: 'Bridge', geometry: bridgeGeo, materialIndex: 0 },
            { name: 'Temple_Left', geometry: templeL, materialIndex: 0 },
            { name: 'Temple_Right', geometry: templeR, materialIndex: 0 },
            { name: 'Accent_Left', geometry: wingAccentL, materialIndex: 1 },
            { name: 'Accent_Right', geometry: wingAccentR, materialIndex: 1 },
            { name: 'Lens_Right', geometry: lensRightGeo, materialIndex: 2 },
            { name: 'Lens_Left', geometry: lensLeftGeo, materialIndex: 2 },
        ],
    };
}

function buildHexGeometric() {
    const titaniumMat = createMaterial({ name: 'BrushedTitanium', color: '#94A3B8', metallic: 0.92, roughness: 0.24 });
    const slateMat = createMaterial({ name: 'SlateTip', color: '#1E293B', metallic: 0.1, roughness: 0.35 });
    const padMat = createMaterial({ name: 'SiliconePad', color: '#E2E8F0', opacity: 0.65, metallic: 0, roughness: 0.25 });
    const lensMat = createMaterial({ name: 'ClearLens', color: '#E0F2FE', opacity: 0.18, metallic: 0.06, roughness: 0.04 });

    const hexRight = polygonPoints(0.355, -0.015, 0.245, 0.215, 6, 0);
    const hexLeft = mirrorPointsX(hexRight);

    const toClosedPts = (pts) => {
        const res = [];
        for (let i = 0; i < pts.length; i++) {
            const a = pts[i];
            const b = pts[(i + 1) % pts.length];
            res.push(new THREE.Vector3(a.x, a.y, 0));
            res.push(new THREE.Vector3((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 0));
        }
        return res;
    };

    const rimRight = applyFaceWrapCurve(createCurvedTube(toClosedPts(hexRight), 0.014, 36, 8, true));
    const rimLeft = applyFaceWrapCurve(createCurvedTube(toClosedPts(hexLeft), 0.014, 36, 8, true));

    const bridgeGeo = applyFaceWrapCurve(createCurvedTube([
        new THREE.Vector3(-0.115, 0.025, 0),
        new THREE.Vector3(0, 0.065, 0.012),
        new THREE.Vector3(0.115, 0.025, 0),
    ], 0.013, 16, 8, false));

    const { metalGeo: tMetalL, tipGeo: tTipL } = createMetalTempleWithTip(-1, 0.03, 0.635, 0.011);
    const { metalGeo: tMetalR, tipGeo: tTipR } = createMetalTempleWithTip(1, 0.03, 0.635, 0.011);
    const [padL, padR] = createNosePads(-0.04, 0.085, -0.024);

    const lensRightGeo = applyFaceWrapCurve(createLensFromPoints(hexRight));
    const lensLeftGeo = applyFaceWrapCurve(createLensFromPoints(hexLeft));

    return {
        materials: [titaniumMat, slateMat, padMat, lensMat],
        nodes: [
            { name: 'Frame_Right', geometry: rimRight, materialIndex: 0 },
            { name: 'Frame_Left', geometry: rimLeft, materialIndex: 0 },
            { name: 'Bridge', geometry: bridgeGeo, materialIndex: 0 },
            { name: 'Temple_Left', geometry: tMetalL, materialIndex: 0 },
            { name: 'Temple_Right', geometry: tMetalR, materialIndex: 0 },
            { name: 'Temple_Tip_Left', geometry: tTipL, materialIndex: 1 },
            { name: 'Temple_Tip_Right', geometry: tTipR, materialIndex: 1 },
            { name: 'Nose_Pad_Left', geometry: padL, materialIndex: 2 },
            { name: 'Nose_Pad_Right', geometry: padR, materialIndex: 2 },
            { name: 'Lens_Right', geometry: lensRightGeo, materialIndex: 3 },
            { name: 'Lens_Left', geometry: lensLeftGeo, materialIndex: 3 },
        ],
    };
}

function buildSportShield() {
    const carbonMat = createMaterial({ name: 'MatteCarbon', color: '#0F172A', metallic: 0.25, roughness: 0.42 });
    const accentMat = createMaterial({ name: 'ElectricBlueAccent', color: '#38BDF8', metallic: 0.78, roughness: 0.20 });
    const visorMat = createMaterial({ name: 'BlueRevoShieldLens', color: '#0284C7', opacity: 0.82, metallic: 0.55, roughness: 0.08 });

    // Panoramic single-piece curved shield visor
    const visorShape = [
        new THREE.Vector2(0, 0.16),
        new THREE.Vector2(0.32, 0.18),
        new THREE.Vector2(0.65, 0.14),
        new THREE.Vector2(0.68, -0.06),
        new THREE.Vector2(0.55, -0.19),
        new THREE.Vector2(0.24, -0.20),
        new THREE.Vector2(0.10, -0.08),
        new THREE.Vector2(0.05, -0.015),
        new THREE.Vector2(0, 0.01),
        new THREE.Vector2(-0.05, -0.015),
        new THREE.Vector2(-0.10, -0.08),
        new THREE.Vector2(-0.24, -0.20),
        new THREE.Vector2(-0.55, -0.19),
        new THREE.Vector2(-0.68, -0.06),
        new THREE.Vector2(-0.65, 0.14),
        new THREE.Vector2(-0.32, 0.18),
    ];

    const visorLensGeo = applyFaceWrapCurve(createLensFromPoints(visorShape, 0.016), 0.065, 0.68);

    // Top carbon brow frame hugging the visor
    const topBrowGeo = applyFaceWrapCurve(createCurvedTube([
        new THREE.Vector3(-0.67, 0.135, 0.008),
        new THREE.Vector3(-0.34, 0.185, 0.008),
        new THREE.Vector3(0, 0.168, 0.012),
        new THREE.Vector3(0.34, 0.185, 0.008),
        new THREE.Vector3(0.67, 0.135, 0.008),
    ], 0.022, 32, 10, false), 0.065, 0.68);

    const noseBridgeGeo = applyFaceWrapCurve(createCurvedTube([
        new THREE.Vector3(-0.075, -0.065, -0.005),
        new THREE.Vector3(0, 0.015, 0.01),
        new THREE.Vector3(0.075, -0.065, -0.005),
    ], 0.016, 16, 8, false), 0.065, 0.68);

    const templeL = createAcetateTemple(-1, 0.115, 0.685, 0.026);
    const templeR = createAcetateTemple(1, 0.115, 0.685, 0.026);

    const ventL = applyFaceWrapCurve(createHingeBlock(-0.66, 0.105, 0.01), 0.065, 0.68);
    ventL.scale(0.8, 0.5, 0.6);
    const ventR = applyFaceWrapCurve(createHingeBlock(0.66, 0.105, 0.01), 0.065, 0.68);
    ventR.scale(0.8, 0.5, 0.6);

    return {
        materials: [carbonMat, accentMat, visorMat],
        nodes: [
            { name: 'Brow_Frame', geometry: topBrowGeo, materialIndex: 0 },
            { name: 'Bridge_Support', geometry: noseBridgeGeo, materialIndex: 0 },
            { name: 'Temple_Left', geometry: templeL, materialIndex: 0 },
            { name: 'Temple_Right', geometry: templeR, materialIndex: 0 },
            { name: 'Vent_Accent_Left', geometry: ventL, materialIndex: 1 },
            { name: 'Vent_Accent_Right', geometry: ventR, materialIndex: 1 },
            { name: 'Lens_Shield_Visor', geometry: visorLensGeo, materialIndex: 2 },
        ],
    };
}

// ---------------------------------------------------------------------------
// Minimal Pure-Node glTF 2.0 Binary (.glb) Serializer
// ---------------------------------------------------------------------------

function padTo4(buf, padByte = 0) {
    const rem = buf.length % 4;
    if (rem === 0) return buf;
    const pad = Buffer.alloc(4 - rem, padByte);
    return Buffer.concat([buf, pad]);
}

function serializeToGLB(spec) {
    const bufferChunks = [];
    const bufferViews = [];
    const accessors = [];
    const meshes = [];
    const nodes = [];
    let byteOffset = 0;

    const pushBufferView = (typedArray, target) => {
        const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
        const padded = padTo4(raw, 0);
        const viewIndex = bufferViews.length;
        bufferViews.push({
            buffer: 0,
            byteOffset,
            byteLength: raw.length,
            ...(target ? { target } : {}),
        });
        bufferChunks.push(padded);
        byteOffset += padded.length;
        return viewIndex;
    };

    for (const nodeSpec of spec.nodes) {
        let geo = nodeSpec.geometry;
        if (!geo.index) {
            const count = geo.attributes.position.count;
            const indices = new Uint32Array(count);
            for (let i = 0; i < count; i++) indices[i] = i;
            geo.setIndex(new THREE.BufferAttribute(indices, 1));
        }
        if (!geo.attributes.normal) {
            geo.computeVertexNormals();
        }
        if (!geo.attributes.uv) {
            normalizePlanarUVs(geo);
        }

        const posArr = new Float32Array(geo.attributes.position.array);
        const normArr = new Float32Array(geo.attributes.normal.array);
        const uvArr = new Float32Array(geo.attributes.uv.array);
        const rawIndex = geo.index.array;
        const useUint32 = posArr.length / 3 > 65535;
        const indexArr = useUint32 ? new Uint32Array(rawIndex) : new Uint16Array(rawIndex);

        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < posArr.length; i += 3) {
            const x = posArr[i];
            const y = posArr[i + 1];
            const z = posArr[i + 2];
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (z < minZ) minZ = z;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
            if (z > maxZ) maxZ = z;
        }

        const posView = pushBufferView(posArr, 34962);
        const normView = pushBufferView(normArr, 34962);
        const uvView = pushBufferView(uvArr, 34962);
        const idxView = pushBufferView(indexArr, 34963);

        const posAccessor = accessors.length;
        accessors.push({
            bufferView: posView,
            componentType: 5126, // FLOAT
            count: posArr.length / 3,
            type: 'VEC3',
            min: [minX, minY, minZ],
            max: [maxX, maxY, maxZ],
        });

        const normAccessor = accessors.length;
        accessors.push({
            bufferView: normView,
            componentType: 5126,
            count: normArr.length / 3,
            type: 'VEC3',
        });

        const uvAccessor = accessors.length;
        accessors.push({
            bufferView: uvView,
            componentType: 5126,
            count: uvArr.length / 2,
            type: 'VEC2',
        });

        const idxAccessor = accessors.length;
        accessors.push({
            bufferView: idxView,
            componentType: useUint32 ? 5125 : 5123, // UNSIGNED_INT : UNSIGNED_SHORT
            count: indexArr.length,
            type: 'SCALAR',
        });

        const meshIdx = meshes.length;
        meshes.push({
            name: nodeSpec.name,
            primitives: [
                {
                    attributes: {
                        POSITION: posAccessor,
                        NORMAL: normAccessor,
                        TEXCOORD_0: uvAccessor,
                    },
                    indices: idxAccessor,
                    material: nodeSpec.materialIndex,
                },
            ],
        });

        nodes.push({
            name: nodeSpec.name,
            mesh: meshIdx,
        });
    }

    const binBuf = Buffer.concat(bufferChunks);
    const gltfJson = {
        asset: {
            version: '2.0',
            generator: 'DigiOptics-3D-TryOn-Builder',
        },
        scene: 0,
        scenes: [
            {
                name: 'EyewearScene',
                nodes: nodes.map((_, i) => i),
            },
        ],
        nodes,
        meshes,
        materials: spec.materials,
        accessors,
        bufferViews,
        buffers: [{ byteLength: binBuf.length }],
    };

    const jsonStr = JSON.stringify(gltfJson);
    const jsonBuf = padTo4(Buffer.from(jsonStr, 'utf8'), 0x20);
    const binPadded = padTo4(binBuf, 0x00);

    const totalLen = 12 + 8 + jsonBuf.length + 8 + binPadded.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546C67, 0); // 'glTF'
    header.writeUInt32LE(2, 4);          // version 2
    header.writeUInt32LE(totalLen, 8);

    const jsonHeader = Buffer.alloc(8);
    jsonHeader.writeUInt32LE(jsonBuf.length, 0);
    jsonHeader.writeUInt32LE(0x4E4F534A, 4); // 'JSON'

    const binHeader = Buffer.alloc(8);
    binHeader.writeUInt32LE(binPadded.length, 0);
    binHeader.writeUInt32LE(0x004E4942, 4); // 'BIN\0'

    return Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binPadded]);
}

// ---------------------------------------------------------------------------
// Generate & Verify All 6 Models
// ---------------------------------------------------------------------------

const MODELS = [
    { file: 'wayfarer-black-3d.glb', builder: buildWayfarer },
    { file: 'aviator-gold-3d.glb', builder: buildAviator },
    { file: 'round-tortoise-3d.glb', builder: buildRoundTortoise },
    { file: 'cat-eye-ruby-3d.glb', builder: buildCatEye },
    { file: 'geometric-hex-3d.glb', builder: buildHexGeometric },
    { file: 'sport-shield-3d.glb', builder: buildSportShield },
];

const loader = new GLTFLoader();

async function verifyGLB(buffer, fileName) {
    const ab = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
    return new Promise((resolve, reject) => {
        loader.parse(
            ab,
            '',
            (gltf) => {
                let meshCount = 0;
                gltf.scene.traverse((obj) => {
                    if (obj.isMesh) meshCount++;
                });
                resolve({ fileName, meshCount, kb: (buffer.length / 1024).toFixed(1) });
            },
            (err) => reject(err)
        );
    });
}

(async () => {
    for (const item of MODELS) {
        const spec = item.builder();
        const glbBuffer = serializeToGLB(spec);
        const outPath = path.join(OUTPUT_DIR, item.file);
        fs.writeFileSync(outPath, glbBuffer);
        const info = await verifyGLB(glbBuffer, item.file);
        console.log(`Generated & verified ${info.fileName} (${info.kb} KB, ${info.meshCount} meshes)`);
    }
})();
