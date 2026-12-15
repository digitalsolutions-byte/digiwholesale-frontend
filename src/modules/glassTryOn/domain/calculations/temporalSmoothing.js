/**
 * temporalSmoothing.js
 * 
 * One-Euro-inspired Adaptive Exponential Moving Average (EMA) filter:
 * - Suppresses sub-pixel landmark shimmer when holding still (deadband + low minCutoff)
 * - Ramps smoothly to near-instant tracking during fast head rotations/nods
 * - Smoothly tracks ears & cheeks alongside front-frame pose so temple arms stay locked
 */

function lerpPoint(prevPt, currPt, alpha) {
    if (!currPt) return prevPt || null;
    if (!prevPt) return currPt;
    return {
        x: prevPt.x * (1 - alpha) + currPt.x * alpha,
        y: prevPt.y * (1 - alpha) + currPt.y * alpha,
        z: (prevPt.z || 0) * (1 - alpha) + (currPt.z || 0) * alpha,
    };
}

export class TemporalSmoothingFilter {
    constructor({ baseAlpha = 0.18, baseAngleAlpha = 0.16, maxAlpha = 0.90 } = {}) {
        this.baseAlpha = baseAlpha;
        this.baseAngleAlpha = baseAngleAlpha;
        this.maxAlpha = maxAlpha;
        this.previous = null;
    }

    /**
     * Smooths current pose parameters with previous frame state using adaptive velocity scaling.
     */
    filter(currentPose) {
        if (!currentPose) return null;

        if (!this.previous) {
            this.previous = { ...currentPose };
            return currentPose;
        }

        // Motion delta across position and scale
        const dx = currentPose.anchorX - this.previous.anchorX;
        const dy = currentPose.anchorY - this.previous.anchorY;
        const dScale = Math.abs(currentPose.width - this.previous.width);
        const dist = Math.sqrt(dx * dx + dy * dy) + dScale * 0.5;

        const dRoll = Math.abs(currentPose.rollRad - this.previous.rollRad);
        const dYaw = Math.abs(currentPose.yawRad - this.previous.yawRad);
        const dPitch = Math.abs(currentPose.pitchRad - this.previous.pitchRad);
        const angleDist = dRoll + dYaw + dPitch;

        // Deadband suppression for tiny webcam sensor noise (< 1.2px / < 0.015 rad)
        const effDist = Math.max(0, dist - 0.8);
        const effAngle = Math.max(0, angleDist - 0.012);

        const motionFactor = Math.min(1.0, effDist / 14.0);
        const angleFactor = Math.min(1.0, effAngle / 0.12);

        const a = this.baseAlpha + (this.maxAlpha - this.baseAlpha) * motionFactor;
        const aa = this.baseAngleAlpha + (this.maxAlpha - this.baseAngleAlpha) * angleFactor;

        const smoothedYawRad = this.previous.yawRad * (1 - aa) + currentPose.yawRad * aa;
        const smoothedPitchRad = this.previous.pitchRad * (1 - aa) + currentPose.pitchRad * aa;
        const smoothedRollRad = this.previous.rollRad * (1 - aa) + currentPose.rollRad * aa;

        const smoothed = {
            ...currentPose,
            anchorX: this.previous.anchorX * (1 - a) + currentPose.anchorX * a,
            anchorY: this.previous.anchorY * (1 - a) + currentPose.anchorY * a,
            rollRad: smoothedRollRad,
            rollDeg: Number(((smoothedRollRad * 180) / Math.PI).toFixed(1)),
            yawRad: smoothedYawRad,
            yawDeg: Number(((smoothedYawRad * 180) / Math.PI).toFixed(1)),
            pitchRad: smoothedPitchRad,
            pitchDeg: Number(((smoothedPitchRad * 180) / Math.PI).toFixed(1)),
            scaleX: this.previous.scaleX * (1 - a) + currentPose.scaleX * a,
            scaleY: this.previous.scaleY * (1 - a) + currentPose.scaleY * a,
            perspectiveSkewY: (this.previous.perspectiveSkewY || 0) * (1 - aa) + (currentPose.perspectiveSkewY || 0) * aa,
            width: this.previous.width * (1 - a) + currentPose.width * a,
            height: this.previous.height * (1 - a) + currentPose.height * a,
            leftEar: lerpPoint(this.previous.leftEar, currentPose.leftEar, a),
            rightEar: lerpPoint(this.previous.rightEar, currentPose.rightEar, a),
            leftCheek: lerpPoint(this.previous.leftCheek, currentPose.leftCheek, a),
            rightCheek: lerpPoint(this.previous.rightCheek, currentPose.rightCheek, a),
        };

        this.previous = smoothed;
        return smoothed;
    }

    reset() {
        this.previous = null;
    }
}
