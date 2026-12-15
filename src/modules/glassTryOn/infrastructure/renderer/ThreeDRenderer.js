import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RendererInterface } from './RendererInterface';
import {
    load3DModelAsset,
    prepareAndInspect3DGroup,
    buildNormalizedEyewearHierarchy,
    applyVisualConfigsTo3DGroup,
    disposeObject3D,
} from './model3dUtils';

const CAMERA_FOV_DEG = 35;

function createSoftShadowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        const grad = ctx.createRadialGradient(64, 32, 6, 64, 32, 58);
        grad.addColorStop(0, 'rgba(8, 12, 24, 0.34)');
        grad.addColorStop(0.55, 'rgba(8, 12, 24, 0.14)');
        grad.addColorStop(1, 'rgba(8, 12, 24, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 128, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
}

/**
 * ThreeDRenderer.js
 *
 * WebGL Three.js rendering engine implementing RendererInterface for real-time
 * 3D (.glb / .gltf / .obj) eyewear Virtual Try-On with:
 * - Studio PBR lighting & RoomEnvironment softbox reflections
 * - Depth-only 3D Skull/Temple Occluder for realistic ear & cheek turn masking
 * - Perspective camera matched 1:1 to 2D landmark pixel space at bridge plane
 * - Live Ophthalmic Lens Simulator coating synchronization on 3D lenses
 */
export class ThreeDRenderer extends RendererInterface {
    constructor() {
        super();
        this.webglCanvas = null;
        this.renderer = null;
        this.scene = null;
        this.camera = null;
        this.envRT = null;
        this.width = 640;
        this.height = 520;
        this.isAvailable = false;
        this.initError = null;

        this.headGroup = null;
        this.occluderMesh = null;
        this.shadowMesh = null;
        this.shadowTexture = null;
        this.eyewearMount = null;

        this._activeLoadToken = 0;
        this._currentAssetKey = null;
        this._wrapperGroup = null;
        this._updateCalibrationFn = null;
        this._lensMeshNames = null;
        this._lastVisualKey = '';
    }

    initialize(options = {}) {
        if (this.renderer) return this.isAvailable;

        this.width = options.width || 640;
        this.height = options.height || 520;

        try {
            const offscreen = document.createElement('canvas');
            const glRenderer = new THREE.WebGLRenderer({
                canvas: offscreen,
                alpha: true,
                antialias: true,
                powerPreference: 'high-performance',
            });

            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            glRenderer.setPixelRatio(dpr);
            glRenderer.setSize(this.width, this.height, false);
            glRenderer.setClearColor(0x000000, 0);
            glRenderer.outputColorSpace = THREE.SRGBColorSpace;
            glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
            glRenderer.toneMappingExposure = 1.08;

            const scene = new THREE.Scene();

            const pmrem = new THREE.PMREMGenerator(glRenderer);
            const roomEnv = new RoomEnvironment();
            this.envRT = pmrem.fromScene(roomEnv, 0.04);
            scene.environment = this.envRT.texture;
            roomEnv.dispose();
            pmrem.dispose();

            const ambient = new THREE.AmbientLight(0xffffff, 0.85);
            const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
            keyLight.position.set(-220, 380, 520);
            const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.65);
            rimLight.position.set(280, -120, -240);
            scene.add(ambient, keyLight, rimLight);

            const camera = new THREE.PerspectiveCamera(
                CAMERA_FOV_DEG,
                this.width / this.height,
                1,
                6000
            );

            // Root anchored at nasal bridge pivot in world coordinates
            const headGroup = new THREE.Group();
            headGroup.rotation.order = 'ZYX';

            // 1. Invisible depth-only head occluder so far temple arms hide behind cheeks/ears
            const occGeo = new THREE.SphereGeometry(1, 24, 18);
            occGeo.scale(0.38, 0.56, 0.35);
            const occMat = new THREE.MeshBasicMaterial({
                colorWrite: false,
                depthWrite: true,
            });
            const occluderMesh = new THREE.Mesh(occGeo, occMat);
            occluderMesh.position.set(0, -0.05, -0.47);
            occluderMesh.renderOrder = 0;

            // 2. Soft anatomical contact shadow just beneath front bridge & rims
            this.shadowTexture = createSoftShadowTexture();
            const shadowGeo = new THREE.PlaneGeometry(0.98, 0.36);
            const shadowMat = new THREE.MeshBasicMaterial({
                map: this.shadowTexture,
                transparent: true,
                depthWrite: false,
                opacity: 0.9,
            });
            const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
            shadowMesh.position.set(0, -0.08, -0.045);
            shadowMesh.renderOrder = 0;

            const eyewearMount = new THREE.Group();
            headGroup.add(occluderMesh, shadowMesh, eyewearMount);
            scene.add(headGroup);

            this.webglCanvas = offscreen;
            this.renderer = glRenderer;
            this.scene = scene;
            this.camera = camera;
            this.headGroup = headGroup;
            this.occluderMesh = occluderMesh;
            this.shadowMesh = shadowMesh;
            this.eyewearMount = eyewearMount;
            this.isAvailable = true;
            this.initError = null;
            return true;
        } catch (err) {
            this.isAvailable = false;
            this.initError = err?.message || 'WebGL is not supported in this browser.';
            console.warn('ThreeDRenderer initialization skipped:', this.initError);
            return false;
        }
    }

    setSize(width, height) {
        if (!width || !height) return;
        if (this.width === width && this.height === height) return;
        this.width = width;
        this.height = height;
        if (this.renderer && this.camera) {
            this.renderer.setSize(width, height, false);
            this.camera.aspect = width / height;
            this.camera.updateProjectionMatrix();
        }
    }

    clearCurrentModel() {
        if (this._wrapperGroup && this.eyewearMount) {
            this.eyewearMount.remove(this._wrapperGroup);
            disposeObject3D(this._wrapperGroup);
        }
        this._wrapperGroup = null;
        this._updateCalibrationFn = null;
        this._currentAssetKey = null;
        this._lastVisualKey = '';
    }

    async loadModel({
        cacheKey,
        url,
        arrayBuffer,
        textData,
        mtlText,
        format,
        calibration3d,
        lensMeshNames,
    }) {
        if (!this.isAvailable) {
            this.initialize({ width: this.width, height: this.height });
        }
        if (!this.isAvailable || !this.eyewearMount) {
            throw new Error(this.initError || 'WebGL unavailable');
        }

        if (cacheKey && this._currentAssetKey === cacheKey && this._wrapperGroup) {
            this._lensMeshNames = lensMeshNames || null;
            this._updateCalibrationFn?.(calibration3d || {});
            this._lastVisualKey = '';
            return { cached: true };
        }

        const loadToken = ++this._activeLoadToken;
        const rawGroup = await load3DModelAsset({
            url,
            arrayBuffer,
            textData,
            mtlText,
            format,
        });

        if (loadToken !== this._activeLoadToken) {
            disposeObject3D(rawGroup);
            return { cancelled: true };
        }

        const meshesInfo = prepareAndInspect3DGroup(rawGroup);
        const { wrapperGroup, updateCalibration } = buildNormalizedEyewearHierarchy(
            rawGroup,
            calibration3d || {}
        );

        this.clearCurrentModel();
        this._wrapperGroup = wrapperGroup;
        this._updateCalibrationFn = updateCalibration;
        this._currentAssetKey = cacheKey || url || `model-${Date.now()}`;
        this._lensMeshNames = lensMeshNames || null;
        this.eyewearMount.add(wrapperGroup);

        return { cached: false, meshesInfo };
    }

    updateCalibration(calibration3d, lensMeshNames) {
        this._updateCalibrationFn?.(calibration3d || {});
        if (lensMeshNames !== undefined) {
            this._lensMeshNames = lensMeshNames;
            this._lastVisualKey = '';
        }
    }

    clear() {
        if (this.renderer) {
            this.renderer.clear();
        }
    }

    render(transformParams = {}) {
        if (!this.isAvailable || !this.renderer || !this.scene || !this.camera) return false;

        const targetW = transformParams.canvasWidth || this.width;
        const targetH = transformParams.canvasHeight || this.height;
        this.setSize(targetW, targetH);

        if (!this._wrapperGroup || transformParams.visible === false) {
            this.clear();
            return false;
        }

        const fovRad = (CAMERA_FOV_DEG * Math.PI) / 180;
        const camZ = (targetH * 0.5) / Math.tan(fovRad * 0.5);
        this.camera.position.set(0, 0, camZ);
        this.camera.lookAt(0, 0, 0);

        const px = transformParams.x ?? targetW * 0.5;
        const py = transformParams.y ?? targetH * 0.45;
        const effWidth = Math.max(40, transformParams.width || 280);
        const pz = Number(transformParams.depthZ) || 0;

        this.headGroup.position.set(px - targetW * 0.5, targetH * 0.5 - py, pz);
        this.headGroup.scale.setScalar(effWidth);

        const degToRad = (d) => ((Number(d) || 0) * Math.PI) / 180;
        const rollRad = Number(transformParams.rotation) || 0;
        const yawRad = (Number(transformParams.yaw) || 0) + degToRad(transformParams.yawOffsetDeg);
        const pitchRad = (Number(transformParams.pitch) || 0) + degToRad(transformParams.pitchOffsetDeg);
        this.headGroup.rotation.set(pitchRad, yawRad, -rollRad);

        if (this.occluderMesh) {
            this.occluderMesh.visible = transformParams.headOccluder !== false;
        }
        if (this.shadowMesh) {
            this.shadowMesh.visible = Boolean(transformParams.showShadow);
        }

        const lensCfg = transformParams.lensConfig;
        const opacity = transformParams.opacity ?? 1.0;
        const visualKey = `${JSON.stringify(lensCfg || {})}|${opacity}|${(this._lensMeshNames || []).join(',')}`;
        if (visualKey !== this._lastVisualKey) {
            this._lastVisualKey = visualKey;
            applyVisualConfigsTo3DGroup(this._wrapperGroup, {
                lensConfig: lensCfg,
                lensMeshNames: this._lensMeshNames,
                opacity,
            });
        }

        this.renderer.render(this.scene, this.camera);
        return true;
    }

    compositeOnto(ctx2d, width, height) {
        if (!ctx2d || !this.webglCanvas || !this.isAvailable) return false;
        ctx2d.drawImage(this.webglCanvas, 0, 0, width, height);
        return true;
    }

    destroy() {
        this._activeLoadToken += 1;
        this.clearCurrentModel();

        if (this.occluderMesh) {
            this.occluderMesh.geometry?.dispose?.();
            this.occluderMesh.material?.dispose?.();
            this.occluderMesh = null;
        }
        if (this.shadowMesh) {
            this.shadowMesh.geometry?.dispose?.();
            this.shadowMesh.material?.dispose?.();
            this.shadowMesh = null;
        }
        if (this.shadowTexture) {
            this.shadowTexture.dispose();
            this.shadowTexture = null;
        }
        if (this.envRT) {
            this.envRT.dispose();
            this.envRT = null;
        }
        if (this.renderer) {
            this.renderer.dispose();
            this.renderer = null;
        }

        this.webglCanvas = null;
        this.scene = null;
        this.camera = null;
        this.headGroup = null;
        this.eyewearMount = null;
        this.isAvailable = false;
    }
}
