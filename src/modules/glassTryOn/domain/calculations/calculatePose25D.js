import { LANDMARKS } from './landmarkMap';

function dist3D(a, b) {
    if (!a || !b) return 0;
    const dx = (b.x || 0) - (a.x || 0);
    const dy = (b.y || 0) - (a.y || 0);
    const dz = (b.z || 0) - (a.z || 0);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Extracts rigid-body Yaw and Pitch from MediaPipe's 4x4 column-major facialTransformationMatrix.
 */
function extractMatrixAngles(matrixData) {
    if (!matrixData || matrixData.length < 16) return null;

    // Column 2 (indices 8, 9, 10) is the canonical face forward +Z axis in camera coordinates
    const fx = matrixData[8];
    const fy = matrixData[9];
    const fz = matrixData[10];
    const norm = Math.hypot(fx, fy, fz);
    if (!Number.isFinite(norm) || norm < 0.5) return null;

    const signZ = fz >= 0 ? 1 : -1;
    const yawRad = Math.atan2(fx * signZ, Math.abs(fz));
    const pitchRad = Math.atan2(-fy * signZ, Math.hypot(fx, fz));

    if (!Number.isFinite(yawRad) || !Number.isFinite(pitchRad)) return null;
    return { yawRad, pitchRad };
}

/**
 * calculatePose25D.js
 * 
 * Computes rigid 3D head orientation (Yaw, Pitch, Roll), gaze-invariant orbital scaling,
 * and anatomical nasal-bridge saddle anchoring from MediaPipe 478 landmarks + 4x4 transformation matrix.
 * 
 * @param {Array<Object>|Object} landmarks
 * @param {Object} userOffsets { offsetX, offsetY, rotationDeg }
 * @param {Array<number>|Float32Array|null} transformationMatrix 4x4 facial transformation matrix
 * @returns {Object} Pose parameters and anchor coordinates
 */
export function calculatePose25D(landmarks, userOffsets = {}, transformationMatrix = null) {
    if (!landmarks) {
        return {
            rollRad: 0,
            rollDeg: 0,
            yawRad: 0,
            yawDeg: 0,
            pitchRad: 0,
            pitchDeg: 0,
            scaleX: 1.0,
            scaleY: 1.0,
            perspectiveSkewY: 0,
            occludedTemple: null,
            anchorX: 320 + (userOffsets.offsetX || 0),
            anchorY: 230 + (userOffsets.offsetY || 0),
            eyeDistance: 130,
            eyeDistance2D: 130,
            leftEye: { x: 260, y: 230, z: 0 },
            rightEye: { x: 380, y: 230, z: 0 },
            noseBridge: { x: 320, y: 230, z: 0 },
            leftCheek: { x: 215, y: 265, z: 0 },
            rightCheek: { x: 425, y: 265, z: 0 },
            leftEar: { x: 200, y: 230, z: 0 },
            rightEar: { x: 440, y: 230, z: 0 },
        };
    }

    const getPt = (idx, fallbackName) => {
        if (Array.isArray(landmarks)) return landmarks[idx];
        return landmarks[fallbackName] || landmarks[idx];
    };

    // 1. Rigid Orbital Centers from bony eye-socket corners (zero eyeball-gaze jitter!)
    const leftEyeOuter = getPt(LANDMARKS.LEFT_EYE_OUTER, 'leftEye');
    const leftEyeInner = getPt(LANDMARKS.LEFT_EYE_INNER, 'leftEye');
    const rightEyeInner = getPt(LANDMARKS.RIGHT_EYE_INNER, 'rightEye');
    const rightEyeOuter = getPt(LANDMARKS.RIGHT_EYE_OUTER, 'rightEye');
    const leftPupil = getPt(LANDMARKS.LEFT_PUPIL, 'leftEye');
    const rightPupil = getPt(LANDMARKS.RIGHT_PUPIL, 'rightEye');

    const leftEye = (leftEyeOuter && leftEyeInner) ? {
        x: (leftEyeOuter.x + leftEyeInner.x) * 0.5,
        y: (leftEyeOuter.y + leftEyeInner.y) * 0.5,
        z: ((leftEyeOuter.z || 0) + (leftEyeInner.z || 0)) * 0.5,
    } : (leftPupil || { x: 260, y: 230, z: 0 });

    const rightEye = (rightEyeOuter && rightEyeInner) ? {
        x: (rightEyeOuter.x + rightEyeInner.x) * 0.5,
        y: (rightEyeOuter.y + rightEyeInner.y) * 0.5,
        z: ((rightEyeOuter.z || 0) + (rightEyeInner.z || 0)) * 0.5,
    } : (rightPupil || { x: 380, y: 230, z: 0 });

    const orbitMid = {
        x: (leftEye.x + rightEye.x) * 0.5,
        y: (leftEye.y + rightEye.y) * 0.5,
        z: ((leftEye.z || 0) + (rightEye.z || 0)) * 0.5,
    };

    // 2. Anatomical Nose Bridge Saddle (where nose pads & bridge actually rest)
    const nasion = getPt(LANDMARKS.NOSE_BRIDGE_TOP, 'noseBridge');
    const midBridge = getPt(LANDMARKS.NOSE_BRIDGE_MID, 'noseBridge');
    const noseTip = getPt(LANDMARKS.NOSE_TIP, 'noseTip') || {
        x: orbitMid.x,
        y: orbitMid.y + 40,
        z: 0,
    };
    const chin = getPt(LANDMARKS.CHIN_BOTTOM, 'chin') || {
        x: noseTip.x,
        y: noseTip.y + 75,
        z: 0,
    };

    const noseBridge = midBridge || nasion || {
        x: orbitMid.x,
        y: orbitMid.y + 2,
        z: 0,
    };

    // 3. Cheeks, Temples & Ear Coordinates
    const leftCheek = getPt(LANDMARKS.LEFT_CHEEK_OUTER, 'leftCheek') || { x: leftEye.x - 45, y: leftEye.y + 35, z: 0 };
    const rightCheek = getPt(LANDMARKS.RIGHT_CHEEK_OUTER, 'rightCheek') || { x: rightEye.x + 45, y: rightEye.y + 35, z: 0 };
    const leftEar = getPt(LANDMARKS.LEFT_TEMPLE, 'leftEar') || { x: leftEye.x - 70, y: leftEye.y - 10, z: 0 };
    const rightEar = getPt(LANDMARKS.RIGHT_TEMPLE, 'rightEar') || { x: rightEye.x + 70, y: rightEye.y - 10, z: 0 };

    // 4. Rigid Roll (Z-axis head tilt from orbital corners, immune to eye-gaze drift)
    const dx = rightEye.x - leftEye.x;
    const dy = rightEye.y - leftEye.y;
    const eyeDistance2D = Math.sqrt(dx * dx + dy * dy);

    const rawDz = (rightEye.z || 0) - (leftEye.z || 0);
    const clampedDz = Math.max(-eyeDistance2D * 1.2, Math.min(eyeDistance2D * 1.2, rawDz));
    let eyeDistance3D = Math.sqrt(dx * dx + dy * dy + clampedDz * clampedDz) || eyeDistance2D;

    // Cross-validate against outer orbital span (33-263 ≈ 1.45 * IPD) for steep side turns
    if (leftEyeOuter && rightEyeOuter) {
        const outerSpan3D = dist3D(leftEyeOuter, rightEyeOuter);
        if (outerSpan3D > eyeDistance3D * 1.15) {
            eyeDistance3D = eyeDistance3D * 0.65 + (outerSpan3D / 1.45) * 0.35;
        }
    }

    const baseRollRad = Math.atan2(dy, dx);
    const userRollRad = ((userOffsets.rotationDeg || 0) * Math.PI) / 180;
    const totalRollRad = baseRollRad + userRollRad;

    // 5. Landmark-based Yaw & Pitch fallback / validation
    const totalCheekWidth = Math.max(1, rightCheek.x - leftCheek.x);
    const noseFromLeft = Math.max(0, noseBridge.x - leftCheek.x);
    const yawRatio = noseFromLeft / totalCheekWidth;
    const cheekYawRad = Math.max(-1.0, Math.min(1.0, (yawRatio - 0.5) * 2.2)) * (Math.PI / 4.2);

    const hasDepth = Math.abs(rawDz) > 0.5 && eyeDistance2D > 10;
    const depthYawRad = hasDepth
        ? Math.max(-Math.PI / 3.8, Math.min(Math.PI / 3.8, Math.atan2(clampedDz, eyeDistance2D)))
        : cheekYawRad;
    const landmarkYawRad = hasDepth ? (cheekYawRad * 0.55 + depthYawRad * 0.45) : cheekYawRad;

    const eyeMidY = orbitMid.y;
    const totalFaceHeight = Math.max(1, chin.y - eyeMidY);
    const noseFromEyes = Math.max(0, noseTip.y - eyeMidY);
    const pitchRatio = noseFromEyes / totalFaceHeight;
    const landmarkPitchRad = Math.max(-1.0, Math.min(1.0, (pitchRatio - 0.35) * 2.6)) * (Math.PI / 6);

    // 6. Rigid-Body 3D Matrix Yaw & Pitch (immune to facial expressions, smiling, chin length)
    const matrixAngles = extractMatrixAngles(transformationMatrix);
    let yawRad = landmarkYawRad;
    let pitchRad = landmarkPitchRad;

    if (matrixAngles) {
        // Align matrix yaw direction with landmark geometry, then trust the rigid 3D rotation matrix
        const sameSign = matrixAngles.yawRad * landmarkYawRad >= -0.04;
        const alignedMatrixYaw = sameSign ? matrixAngles.yawRad : -matrixAngles.yawRad;
        yawRad = Math.max(-Math.PI / 3.5, Math.min(Math.PI / 3.5, alignedMatrixYaw * 0.8 + landmarkYawRad * 0.2));
        pitchRad = Math.max(-Math.PI / 5, Math.min(Math.PI / 5, matrixAngles.pitchRad * 0.85 + landmarkPitchRad * 0.15));
    }

    const yawDeg = (yawRad * 180) / Math.PI;
    const pitchDeg = (pitchRad * 180) / Math.PI;

    // 7. 3D Perspective Foreshortening & Trapezoidal Taper Factor
    const scaleX = Math.max(0.58, Math.cos(yawRad));
    const scaleY = Math.max(0.76, Math.cos(pitchRad * 0.65));
    const perspectiveSkewY = Math.max(-0.42, Math.min(0.42, Math.sin(yawRad) * 0.48));

    // 8. Temple Occlusion (Far-side temple hides behind skull on turns)
    let occludedTemple = null;
    if (yawDeg > 10) {
        occludedTemple = 'RIGHT';
    } else if (yawDeg < -10) {
        occludedTemple = 'LEFT';
    }

    // 9. Exact Anatomical Nasal Bridge Anchor (forward on nose bridge -> authentic 3D parallax!)
    const bridgeAnchorX = midBridge ? (midBridge.x * 0.72 + orbitMid.x * 0.28) : orbitMid.x;
    const bridgeAnchorY = midBridge ? (midBridge.y * 0.55 + orbitMid.y * 0.45) : orbitMid.y;

    const anchorX = bridgeAnchorX + (userOffsets.offsetX || 0);
    const anchorY = bridgeAnchorY + (userOffsets.offsetY || 0);

    return {
        rollRad: totalRollRad,
        rollDeg: Number(((totalRollRad * 180) / Math.PI).toFixed(1)),
        yawRad,
        yawDeg: Number(yawDeg.toFixed(1)),
        pitchRad,
        pitchDeg: Number(pitchDeg.toFixed(1)),
        scaleX: Number(scaleX.toFixed(3)),
        scaleY: Number(scaleY.toFixed(3)),
        perspectiveSkewY: Number(perspectiveSkewY.toFixed(3)),
        occludedTemple,
        anchorX,
        anchorY,
        eyeDistance: eyeDistance3D,
        eyeDistance2D,
        leftEye,
        rightEye,
        noseBridge,
        leftCheek,
        rightCheek,
        leftEar,
        rightEar,
    };
}
