import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { ARC_COATINGS, MIRROR_COATINGS } from '../../constants';

const sharedGltfLoader = new GLTFLoader();
const sharedObjLoader = new OBJLoader();
const gradientTextureCache = new Map();

export const DEFAULT_CALIBRATION_3D = {
    rotXDeg: 0,
    rotYDeg: 0,
    rotZDeg: 0,
    bridgeOffsetY: 0,
    depthOffsetZ: 0,
    scaleMultiplier: 1.0,
};

function getOrCreateGradientTexture(topColor = '#1E293B', bottomColor = '#CBD5E1', opacity = 0.75) {
    const key = `${topColor}|${bottomColor}|${Number(opacity).toFixed(2)}`;
    if (gradientTextureCache.has(key)) {
        return gradientTextureCache.get(key);
    }

    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
        grad.addColorStop(0, topColor);
        grad.addColorStop(0.55, topColor);
        grad.addColorStop(1, bottomColor);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    gradientTextureCache.set(key, tex);
    return tex;
}

/**
 * Loads a .glb, .gltf, or .obj (+ optional .mtl) source into a THREE.Group.
 */
export async function load3DModelAsset({ url, arrayBuffer, textData, mtlText, format }) {
    const detectedFmt = (
        format ||
        (url && url.split('?')[0].split('.').pop()) ||
        (arrayBuffer ? 'glb' : 'obj')
    ).toLowerCase();

    if (detectedFmt === 'obj') {
        let rawText = textData || '';
        if (!rawText && arrayBuffer) {
            rawText = new TextDecoder().decode(arrayBuffer);
        }
        if (!rawText && url) {
            const resp = await fetch(url);
            if (!resp.ok) throw new Error(`Failed to fetch OBJ (${resp.status})`);
            rawText = await resp.text();
        }

        const loader = new OBJLoader();
        if (mtlText) {
            const mtlLoader = new MTLLoader();
            const materials = mtlLoader.parse(mtlText, '');
            materials.preload();
            loader.setMaterials(materials);
        }
        const obj = rawText ? loader.parse(rawText) : await sharedObjLoader.loadAsync(url);

        // Give OBJ meshes reasonable default optical materials if none attached
        obj.traverse((child) => {
            if (child.isMesh && (!child.material || child.material.type === 'MeshBasicMaterial')) {
                child.material = new THREE.MeshStandardMaterial({
                    color: '#1E293B',
                    roughness: 0.35,
                    metalness: 0.25,
                    side: THREE.DoubleSide,
                });
            }
        });
        return obj;
    }

    // GLB / GLTF
    let buffer = arrayBuffer || null;
    if (!buffer && url) {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`Failed to load 3D model (${resp.status})`);
        buffer = await resp.arrayBuffer();
    }
    if (!buffer) {
        throw new Error('No 3D model binary or URL provided.');
    }

    const gltf = await new Promise((resolve, reject) => {
        sharedGltfLoader.parse(
            buffer,
            '',
            (parsed) => resolve(parsed),
            (err) => reject(err || new Error('Failed to parse GLB/GLTF model'))
        );
    });

    return gltf.scene || gltf.scenes?.[0] || new THREE.Group();
}

/**
 * Inspects every Mesh inside a loaded Three.js object, snapshots original PBR materials,
 * and suggests which meshes act as optical lenses for real-time coating simulation.
 */
export function prepareAndInspect3DGroup(rootObject) {
    const meshesInfo = [];
    let meshCounter = 0;

    rootObject.traverse((child) => {
        if (!child.isMesh) return;
        meshCounter += 1;
        const meshName = child.name || `Mesh_${meshCounter}`;
        child.name = meshName;

        if (child.geometry && !child.geometry.attributes.normal) {
            child.geometry.computeVertexNormals();
        }

        const origMat = Array.isArray(child.material) ? child.material[0] : child.material;
        const isNamedLens = /lens|glass|visor|optic|shield|tint|crystal/i.test(meshName) ||
            (origMat?.name && /lens|glass|visor|optic|shield|crystal|g15|revo|polar/i.test(origMat.name));
        const isTransparentMat = Boolean(origMat && (origMat.transparent || origMat.opacity < 0.96 || (origMat.transmission || 0) > 0.05));
        const suggestedIsLens = Boolean(isNamedLens || isTransparentMat);

        // Upgrade lens material or keep rich physical material for frames
        const baseColor = origMat?.color ? origMat.color.clone() : new THREE.Color(suggestedIsLens ? '#E0F2FE' : '#1E293B');
        const physMat = new THREE.MeshPhysicalMaterial({
            name: origMat?.name || meshName,
            color: baseColor,
            map: origMat?.map || null,
            normalMap: origMat?.normalMap || null,
            roughnessMap: origMat?.roughnessMap || null,
            metalness: origMat?.metalness ?? (suggestedIsLens ? 0.08 : 0.25),
            roughness: origMat?.roughness ?? (suggestedIsLens ? 0.06 : 0.32),
            opacity: origMat?.opacity ?? (suggestedIsLens ? 0.22 : 1.0),
            transparent: Boolean(origMat?.transparent || (origMat?.opacity ?? 1) < 0.999 || suggestedIsLens),
            side: THREE.DoubleSide,
            clearcoat: suggestedIsLens ? 1.0 : 0.35,
            clearcoatRoughness: suggestedIsLens ? 0.06 : 0.22,
            envMapIntensity: suggestedIsLens ? 1.45 : 1.2,
            depthWrite: !suggestedIsLens,
        });

        child.material = physMat;
        child.castShadow = !suggestedIsLens;
        child.receiveShadow = false;
        child.renderOrder = suggestedIsLens ? 2 : 1;

        child.userData.__origMaterial = {
            color: baseColor.clone(),
            map: origMat?.map || null,
            metalness: physMat.metalness,
            roughness: physMat.roughness,
            opacity: physMat.opacity,
            transparent: physMat.transparent,
            clearcoat: physMat.clearcoat,
            suggestedIsLens,
        };

        meshesInfo.push({
            name: meshName,
            materialName: origMat?.name || 'Standard',
            suggestedIsLens,
            vertices: child.geometry?.attributes?.position?.count || 0,
        });
    });

    return meshesInfo;
}

/**
 * Normalizes any uploaded or built-in eyewear model into canonical bridge-anchored space:
 * - Total horizontal width normalized to 1.0 unit (before scaleMultiplier)
 * - Centered horizontally at X = 0
 * - Centered near Y = 0 (+ calibration3d.bridgeOffsetY)
 * - Front-most rim plane placed near Z = 0 (+ calibration3d.depthOffsetZ) with temples extending -Z
 */
export function buildNormalizedEyewearHierarchy(modelRoot, calibration3d = {}) {
    const cal = { ...DEFAULT_CALIBRATION_3D, ...calibration3d };

    const wrapperGroup = new THREE.Group();
    const rotGroup = new THREE.Group();
    const normGroup = new THREE.Group();

    const degToRad = (d) => ((Number(d) || 0) * Math.PI) / 180;
    rotGroup.rotation.set(degToRad(cal.rotXDeg), degToRad(cal.rotYDeg), degToRad(cal.rotZDeg));
    rotGroup.add(modelRoot);
    rotGroup.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(rotGroup);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    const safeSpanX = Math.max(0.0001, size.x);
    const normScale = (1.0 / safeSpanX) * (Number(cal.scaleMultiplier) || 1.0);

    normGroup.scale.setScalar(normScale);
    normGroup.position.set(
        -center.x * normScale,
        (-center.y * normScale) + (Number(cal.bridgeOffsetY) || 0),
        (-box.max.z * normScale) + (Number(cal.depthOffsetZ) || 0)
    );
    normGroup.add(rotGroup);
    wrapperGroup.add(normGroup);

    return {
        wrapperGroup,
        rotGroup,
        normGroup,
        updateCalibration: (nextCal = {}) => {
            const c = { ...DEFAULT_CALIBRATION_3D, ...nextCal };
            rotGroup.rotation.set(degToRad(c.rotXDeg), degToRad(c.rotYDeg), degToRad(c.rotZDeg));
            rotGroup.updateMatrixWorld(true);
            const nextBox = new THREE.Box3().setFromObject(rotGroup);
            const nextSize = nextBox.getSize(new THREE.Vector3());
            const nextCenter = nextBox.getCenter(new THREE.Vector3());
            const nextSpanX = Math.max(0.0001, nextSize.x);
            const nextScale = (1.0 / nextSpanX) * (Number(c.scaleMultiplier) || 1.0);

            normGroup.scale.setScalar(nextScale);
            normGroup.position.set(
                -nextCenter.x * nextScale,
                (-nextCenter.y * nextScale) + (Number(c.bridgeOffsetY) || 0),
                (-nextBox.max.z * nextScale) + (Number(c.depthOffsetZ) || 0)
            );
        },
    };
}

/**
 * Dynamically applies Tint, Photochromic UV, Mirror Flash, and Anti-Reflective Coating (ARC)
 * directly onto detected or user-selected 3D lens meshes, plus overall frame opacity.
 */
export function applyVisualConfigsTo3DGroup(group, { lensConfig, lensMeshNames, opacity = 1.0 } = {}) {
    if (!group) return;

    const explicitSet = Array.isArray(lensMeshNames) && lensMeshNames.length > 0
        ? new Set(lensMeshNames)
        : null;

    const hasTint = Boolean(lensConfig?.tintMode && lensConfig.tintMode !== 'NONE' && (lensConfig.tintOpacity || 0) > 0);
    const hasPhoto = Boolean((lensConfig?.photochromicUV || 0) > 0);
    const hasArc = Boolean(lensConfig?.arcCoating && lensConfig.arcCoating !== 'NONE');
    const hasMirror = Boolean(lensConfig?.mirrorCoating && lensConfig.mirrorCoating !== 'NONE');
    const frameOpacity = Math.max(0.15, Math.min(1.0, Number(opacity) || 1.0));

    group.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const orig = child.userData.__origMaterial;
        if (!orig) return;

        const isLens = explicitSet ? explicitSet.has(child.name) : orig.suggestedIsLens;
        const mat = child.material;

        if (!isLens) {
            mat.transparent = orig.transparent || frameOpacity < 0.99;
            mat.opacity = orig.opacity * frameOpacity;
            mat.needsUpdate = true;
            return;
        }

        // Restore lens baseline first
        mat.color.copy(orig.color);
        mat.map = orig.map || null;
        mat.metalness = orig.metalness;
        mat.roughness = orig.roughness;
        mat.opacity = orig.opacity;
        mat.transparent = true;
        mat.emissive?.setHex(0x000000);
        mat.emissiveIntensity = 0;
        mat.sheen = 0;
        mat.iridescence = 0;

        if (hasPhoto) {
            const uv = Math.max(0, Math.min(1, lensConfig.photochromicUV));
            const targetCol = new THREE.Color(lensConfig.photochromicColor || '#1F2937');
            mat.color.lerp(targetCol, Math.min(1, 0.35 + uv * 0.65));
            mat.opacity = Math.max(mat.opacity, 0.14 + uv * 0.72);
        }

        if (hasTint) {
            const tintOp = Math.max(0.05, Math.min(0.92, lensConfig.tintOpacity));
            if (lensConfig.tintMode === 'GRADIENT') {
                mat.map = getOrCreateGradientTexture(
                    lensConfig.tintColor || '#1E293B',
                    lensConfig.tintBottomColor || '#CBD5E1',
                    tintOp
                );
                mat.color.set('#FFFFFF');
            } else {
                mat.color.set(lensConfig.tintColor || '#1E293B');
            }
            mat.opacity = Math.max(hasPhoto ? mat.opacity : 0.1, tintOp);
        }

        if (hasMirror) {
            const mirrorSpec = MIRROR_COATINGS.find((m) => m.id === lensConfig.mirrorCoating);
            const mIntensity = Math.max(0.1, Math.min(1, lensConfig.mirrorIntensity ?? 0.7));
            if (mirrorSpec) {
                const mirrorHexMap = {
                    SILVER: '#E2E8F0',
                    GOLD: '#FBBF24',
                    ICE_BLUE: '#38BDF8',
                    FIRE_RED: '#F87171',
                };
                const mCol = new THREE.Color(mirrorHexMap[mirrorSpec.id] || '#CBD5E1');
                mat.color.lerp(mCol, 0.45 + mIntensity * 0.4);
                mat.metalness = Math.max(mat.metalness, 0.45 + mIntensity * 0.48);
                mat.roughness = Math.max(0.03, 0.14 - mIntensity * 0.09);
                mat.opacity = Math.max(mat.opacity, 0.55 + mIntensity * 0.35);
                mat.envMapIntensity = 2.0 + mIntensity * 1.4;
            }
        }

        if (hasArc) {
            const arcSpec = ARC_COATINGS.find((a) => a.id === lensConfig.arcCoating);
            const arcAlpha = Math.max(0.15, Math.min(1, lensConfig.arcIntensity ?? 0.65));
            if (arcSpec) {
                mat.sheen = 0.85 * arcAlpha;
                mat.sheenRoughness = 0.25;
                mat.sheenColor = new THREE.Color(arcSpec.badgeColor || '#10B981');
                mat.iridescence = 0.55 * arcAlpha;
                mat.iridescenceIOR = 1.45;
                if (mat.emissive) {
                    mat.emissive.set(arcSpec.badgeColor || '#10B981');
                    mat.emissiveIntensity = 0.08 * arcAlpha;
                }
            }
        }

        mat.opacity *= frameOpacity;
        child.renderOrder = 2;
        mat.needsUpdate = true;
    });
}

export function disposeObject3D(root) {
    if (!root) return;
    const sharedMaps = new Set(gradientTextureCache.values());
    root.traverse((obj) => {
        if (obj.geometry) {
            obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
        mats.forEach((m) => {
            if (!m) return;
            if (m.map && !sharedMaps.has(m.map)) {
                m.map.dispose();
            }
            m.normalMap?.dispose?.();
            m.roughnessMap?.dispose?.();
            m.dispose?.();
        });
    });
}
