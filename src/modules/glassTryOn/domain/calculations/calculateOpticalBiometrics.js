import { LANDMARKS } from './landmarkMap';

const STANDARD_IRIS_DIAMETER_MM = 11.7;
const DEFAULT_IPD_MM = 63.0;

function dist3D(a, b) {
    if (!a || !b) return 0;
    const dx = (b.x || 0) - (a.x || 0);
    const dy = (b.y || 0) - (a.y || 0);
    const dz = (b.z || 0) - (a.z || 0);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function roundHalfMm(val) {
    return Math.round(val * 2) / 2;
}

/**
 * Computes optical biometrics from MediaPipe 478 facial landmarks:
 * - Binocular & Monocular Pupillary Distance (PD in mm)
 * - Face / Temple width (mm)
 * - Confidence & calibration source ('IRIS' | 'PROPORTIONAL')
 *
 * @param {Array<Object>|null} landmarks
 * @param {number} yawDeg Current head turn angle (iris measurement is sharpest near frontal view)
 * @returns {Object|null}
 */
export function calculateOpticalBiometrics(landmarks, yawDeg = 0) {
    if (!Array.isArray(landmarks) || landmarks.length === 0) {
        return null;
    }

    const leftPupil = landmarks[LANDMARKS.LEFT_PUPIL] || (
        landmarks[LANDMARKS.LEFT_EYE_OUTER] && landmarks[LANDMARKS.LEFT_EYE_INNER]
            ? {
                x: (landmarks[LANDMARKS.LEFT_EYE_OUTER].x + landmarks[LANDMARKS.LEFT_EYE_INNER].x) / 2,
                y: (landmarks[LANDMARKS.LEFT_EYE_OUTER].y + landmarks[LANDMARKS.LEFT_EYE_INNER].y) / 2,
                z: ((landmarks[LANDMARKS.LEFT_EYE_OUTER].z || 0) + (landmarks[LANDMARKS.LEFT_EYE_INNER].z || 0)) / 2,
            }
            : null
    );

    const rightPupil = landmarks[LANDMARKS.RIGHT_PUPIL] || (
        landmarks[LANDMARKS.RIGHT_EYE_OUTER] && landmarks[LANDMARKS.RIGHT_EYE_INNER]
            ? {
                x: (landmarks[LANDMARKS.RIGHT_EYE_OUTER].x + landmarks[LANDMARKS.RIGHT_EYE_INNER].x) / 2,
                y: (landmarks[LANDMARKS.RIGHT_EYE_OUTER].y + landmarks[LANDMARKS.RIGHT_EYE_INNER].y) / 2,
                z: ((landmarks[LANDMARKS.RIGHT_EYE_OUTER].z || 0) + (landmarks[LANDMARKS.RIGHT_EYE_INNER].z || 0)) / 2,
            }
            : null
    );

    if (!leftPupil || !rightPupil) return null;

    const ipdPx = dist3D(leftPupil, rightPupil);
    if (ipdPx < 12) return null;

    const noseBridge = landmarks[LANDMARKS.NOSE_BRIDGE_TOP] || landmarks[LANDMARKS.NOSE_BRIDGE_MID];
    const leftTemple = landmarks[LANDMARKS.LEFT_TEMPLE] || landmarks[LANDMARKS.LEFT_CHEEK_OUTER];
    const rightTemple = landmarks[LANDMARKS.RIGHT_TEMPLE] || landmarks[LANDMARKS.RIGHT_CHEEK_OUTER];
    const leftEyeOuter = landmarks[LANDMARKS.LEFT_EYE_OUTER];
    const rightEyeOuter = landmarks[LANDMARKS.RIGHT_EYE_OUTER];

    // MediaPipe Iris Boundary Landmarks: Left (469..471), Right (474..476)
    const leftIrisH = dist3D(landmarks[469], landmarks[471]);
    const rightIrisH = dist3D(landmarks[474], landmarks[476]);
    const validIrises = [leftIrisH, rightIrisH].filter((d) => d >= 4);

    let pxPerMm = ipdPx / DEFAULT_IPD_MM;
    let method = 'PROPORTIONAL';

    if (validIrises.length > 0 && Math.abs(yawDeg) <= 20) {
        const avgIrisPx = validIrises.reduce((s, v) => s + v, 0) / validIrises.length;
        const irisPxPerMm = avgIrisPx / STANDARD_IRIS_DIAMETER_MM;
        const estimatedPdFromIris = ipdPx / irisPxPerMm;

        // Accept iris-based scale when within valid human adult optical range (53mm - 76mm)
        if (estimatedPdFromIris >= 53 && estimatedPdFromIris <= 76) {
            pxPerMm = irisPxPerMm;
            method = 'IRIS';
        }
    }

    // Refine proportional fallback using outer eye span (standard ~91mm) when iris isn't available
    if (method === 'PROPORTIONAL' && leftEyeOuter && rightEyeOuter) {
        const outerSpanPx = dist3D(leftEyeOuter, rightEyeOuter);
        if (outerSpanPx > ipdPx * 1.15) {
            const estimatedPdFromCanthus = (ipdPx / outerSpanPx) * 91.5;
            if (estimatedPdFromCanthus >= 54 && estimatedPdFromCanthus <= 74) {
                pxPerMm = outerSpanPx / 91.5;
            }
        }
    }

    const pdMm = roundHalfMm(Math.max(52, Math.min(76, ipdPx / pxPerMm)));

    let leftPdMm = roundHalfMm(pdMm / 2);
    let rightPdMm = roundHalfMm(pdMm / 2);
    if (noseBridge) {
        const leftPx = dist3D(leftPupil, noseBridge);
        const rightPx = dist3D(rightPupil, noseBridge);
        const sumLr = leftPx + rightPx;
        if (sumLr > 10) {
            leftPdMm = roundHalfMm((leftPx / sumLr) * pdMm);
            rightPdMm = roundHalfMm(pdMm - leftPdMm);
        }
    }

    let faceWidthMm = 138;
    if (leftTemple && rightTemple) {
        const templePx = dist3D(leftTemple, rightTemple);
        const rawFaceMm = templePx / pxPerMm;
        faceWidthMm = Math.round(Math.max(115, Math.min(165, rawFaceMm)));
    }

    return {
        pdMm,
        leftPdMm,
        rightPdMm,
        faceWidthMm,
        method,
    };
}

/**
 * Evaluates how well a selected frame's physical width & style fit the user's detected biometrics.
 *
 * @param {Object|null} biometrics Output of calculateOpticalBiometrics
 * @param {Object|null} glass Selected frame object
 * @param {Object|null} faceShapeInfo Output of detectFaceShape
 * @returns {Object|null}
 */
export function calculateFrameFit(biometrics, glass, faceShapeInfo = null) {
    if (!biometrics || !glass) return null;

    const frameWidthMm = Number(glass.frameWidthMm) || 138;
    const diffMm = frameWidthMm - biometrics.faceWidthMm;
    const absDiff = Math.abs(diffMm);

    let fitStatus = 'PERFECT';
    let fitLabel = 'Perfect Fit';
    let badgeTone = 'emerald';
    let sizeAdvice = `Frame width (${frameWidthMm}mm) aligns closely with your temple width (${biometrics.faceWidthMm}mm).`;

    // Base score starts at 99 and deducts proportionally for width mismatch
    let fitScore = Math.max(55, Math.round(99 - absDiff * 2.1));

    if (absDiff <= 5) {
        fitStatus = 'PERFECT';
        fitLabel = 'Perfect Fit';
        badgeTone = 'emerald';
    } else if (diffMm > 5 && diffMm <= 11) {
        fitStatus = 'RELAXED';
        fitLabel = 'Slightly Wide';
        badgeTone = 'sky';
        sizeAdvice = `${frameWidthMm}mm gives a relaxed, slightly wider temple clearance on your ${biometrics.faceWidthMm}mm face.`;
    } else if (diffMm > 11) {
        fitStatus = 'OVERSIZED';
        fitLabel = 'Oversized Fit';
        badgeTone = 'amber';
        sizeAdvice = `Wide frame (+${Math.round(diffMm)}mm over temple width). Expect an oversized look.`;
    } else if (diffMm < -5 && diffMm >= -11) {
        fitStatus = 'SNUG';
        fitLabel = 'Snug Fit';
        badgeTone = 'sky';
        sizeAdvice = `${frameWidthMm}mm fits slightly snug across your ${biometrics.faceWidthMm}mm temple width.`;
    } else {
        fitStatus = 'NARROW';
        fitLabel = 'Too Narrow';
        badgeTone = 'rose';
        sizeAdvice = `Frame (${frameWidthMm}mm) is narrower than your temple span (${biometrics.faceWidthMm}mm). Try a wider bridge/frame.`;
    }

    const isStyleRecommended = Boolean(
        faceShapeInfo?.recommendedStyles &&
        glass.shape &&
        faceShapeInfo.recommendedStyles.includes(glass.shape)
    );

    if (isStyleRecommended) {
        fitScore = Math.min(99, fitScore + 3);
    }

    return {
        fitScore,
        fitStatus,
        fitLabel,
        badgeTone,
        frameWidthMm,
        faceWidthMm: biometrics.faceWidthMm,
        diffMm: Math.round(diffMm),
        isStyleRecommended,
        sizeAdvice,
    };
}
