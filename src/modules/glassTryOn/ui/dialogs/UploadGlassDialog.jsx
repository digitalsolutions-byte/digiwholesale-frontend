import { useState, useRef, useEffect, useCallback } from 'react';
import { FRAME_SHAPES, FRAME_CATEGORIES } from '../../constants';
import { removeBackground } from '../../infrastructure/image/removeBackground';

export default function UploadGlassDialog({
    isOpen,
    onClose,
    onAddGlass,
}) {
    const [step, setStep] = useState(1); // 1: Upload & Clean, 2: Calibrate Anchors & Specs
    const [uploadMode, setUploadMode] = useState('SINGLE'); // 'SINGLE' | 'MULTI'
    const [frameName, setFrameName] = useState('');
    const [shape, setShape] = useState('RECTANGLE');
    const [category, setCategory] = useState('FRAME');
    const [frameWidthMm, setFrameWidthMm] = useState(138);
    const [bridgeWidthMm, setBridgeWidthMm] = useState(18);

    // Image source state
    const [rawFrontImage, setRawFrontImage] = useState(null);
    const [processedPreview, setProcessedPreview] = useState({ src: null, threshold: null, dataUrl: null });
    const [leftImage, setLeftImage] = useState(null);
    const [rightImage, setRightImage] = useState(null);

    // Background removal controls
    const [autoRemoveBg, setAutoRemoveBg] = useState(true);
    const [bgThreshold, setBgThreshold] = useState(34);

    // Calibration Pins (Normalized 0.0 to 1.0 relative to image dimensions)
    const [pins, setPins] = useState({
        leftHinge: { x: 0.12, y: 0.48 },
        bridge: { x: 0.50, y: 0.48 },
        rightHinge: { x: 0.88, y: 0.48 },
    });
    const [tiltAngleDeg, setTiltAngleDeg] = useState(0);
    const [activeDraggingPin, setActiveDraggingPin] = useState(null);

    const calibrationCanvasRef = useRef(null);
    const imageObjectRef = useRef(null);
    const singleInputRef = useRef(null);
    const leftInputRef = useRef(null);
    const rightInputRef = useRef(null);

    const cleanedFrontImage = !rawFrontImage
        ? null
        : (!autoRemoveBg
            ? rawFrontImage
            : (processedPreview.src === rawFrontImage && processedPreview.threshold === bgThreshold
                ? processedPreview.dataUrl
                : rawFrontImage));

    const isProcessingBg = Boolean(
        rawFrontImage && autoRemoveBg && (processedPreview.src !== rawFrontImage || processedPreview.threshold !== bgThreshold)
    );

    // Process background removal whenever rawFrontImage, autoRemoveBg, or bgThreshold changes
    useEffect(() => {
        if (!rawFrontImage) {
            imageObjectRef.current = null;
            return;
        }

        let cancelled = false;

        if (!autoRemoveBg) {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                if (!cancelled) imageObjectRef.current = img;
            };
            img.src = rawFrontImage;
            return () => { cancelled = true; };
        }

        const timer = setTimeout(() => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                if (cancelled) return;
                const canvas = removeBackground(img, {
                    threshold: bgThreshold,
                    feather: 18,
                    bypassCache: true,
                });
                if (canvas) {
                    const dataUrl = canvas.toDataURL ? canvas.toDataURL('image/png') : img.src;
                    imageObjectRef.current = canvas;
                    setProcessedPreview({ src: rawFrontImage, threshold: bgThreshold, dataUrl });
                } else {
                    imageObjectRef.current = img;
                    setProcessedPreview({ src: rawFrontImage, threshold: bgThreshold, dataUrl: rawFrontImage });
                }
            };
            img.onerror = () => {
                if (!cancelled) {
                    setProcessedPreview({ src: rawFrontImage, threshold: bgThreshold, dataUrl: rawFrontImage });
                }
            };
            img.src = rawFrontImage;
        }, 120);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [rawFrontImage, autoRemoveBg, bgThreshold]);

    // Handle File Pick
    const handleFileRead = (file, setter) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            alert('Please upload a valid image file (PNG, JPG, WebP).');
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            if (e.target?.result) {
                setter(e.target.result);
                // Reset calibration pins to default normalized positions
                setPins({
                    leftHinge: { x: 0.12, y: 0.48 },
                    bridge: { x: 0.50, y: 0.48 },
                    rightHinge: { x: 0.88, y: 0.48 },
                });
                setTiltAngleDeg(0);
            }
        };
        reader.readAsDataURL(file);
    };

    // Auto-Level calculation based on left and right hinge pins
    const handleAutoLevel = () => {
        const dx = pins.rightHinge.x - pins.leftHinge.x;
        const dy = pins.rightHinge.y - pins.leftHinge.y;
        const angleRad = Math.atan2(dy, dx);
        const angleDeg = (angleRad * 180) / Math.PI;
        setTiltAngleDeg(Number(angleDeg.toFixed(1)));
    };

    // Render Calibration Canvas
    const drawCalibrationCanvas = useCallback(() => {
        const canvas = calibrationCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const cw = canvas.width;
        const ch = canvas.height;

        // 1. Draw Checkerboard background
        ctx.clearRect(0, 0, cw, ch);
        const checkSize = 12;
        for (let y = 0; y < ch; y += checkSize) {
            for (let x = 0; x < cw; x += checkSize) {
                ctx.fillStyle = (Math.floor(x / checkSize) + Math.floor(y / checkSize)) % 2 === 0 ? '#F1F5F9' : '#E2E8F0';
                ctx.fillRect(x, y, checkSize, checkSize);
            }
        }

        // 2. Draw Frame Image (scaled to fit canvas with padding)
        const img = imageObjectRef.current;
        if (img) {
            const pad = 36;
            const iw = img.width || 400;
            const ih = img.height || 200;
            const scale = Math.min((cw - pad * 2) / iw, (ch - pad * 2) / ih);
            const drawW = iw * scale;
            const drawH = ih * scale;
            const drawX = (cw - drawW) / 2;
            const drawY = (ch - drawH) / 2;

            ctx.save();
            ctx.translate(cw / 2, ch / 2);
            ctx.rotate((-tiltAngleDeg * Math.PI) / 180);
            ctx.translate(-cw / 2, -ch / 2);
            ctx.drawImage(img, drawX, drawY, drawW, drawH);
            ctx.restore();

            // 3. Draw Alignment Guide Lines
            const leftPx = { x: drawX + pins.leftHinge.x * drawW, y: drawY + pins.leftHinge.y * drawH };
            const rightPx = { x: drawX + pins.rightHinge.x * drawW, y: drawY + pins.rightHinge.y * drawH };
            const bridgePx = { x: drawX + pins.bridge.x * drawW, y: drawY + pins.bridge.y * drawH };

            // Horizontal hinge line
            ctx.save();
            ctx.strokeStyle = 'rgba(99, 102, 241, 0.75)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(leftPx.x, leftPx.y);
            ctx.lineTo(rightPx.x, rightPx.y);
            ctx.stroke();

            // Vertical bridge guide line
            ctx.strokeStyle = 'rgba(14, 165, 233, 0.75)';
            ctx.beginPath();
            ctx.moveTo(bridgePx.x, bridgePx.y - 30);
            ctx.lineTo(bridgePx.x, bridgePx.y + 30);
            ctx.stroke();
            ctx.restore();

            // 4. Draw Interactive Pins
            const drawPin = (pt, label, color, isBridge = false) => {
                ctx.save();
                // Outer glow ring
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, isBridge ? 10 : 8, 0, Math.PI * 2);
                ctx.fillStyle = color;
                ctx.fill();
                ctx.lineWidth = 2.5;
                ctx.strokeStyle = '#FFFFFF';
                ctx.stroke();

                // Text badge
                ctx.fillStyle = '#0F172A';
                ctx.font = 'bold 10px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(label, pt.x, pt.y - 12);
                ctx.restore();
            };

            drawPin(leftPx, 'L Hinge', '#EF4444');
            drawPin(bridgePx, 'Bridge Saddle', '#0284C7', true);
            drawPin(rightPx, 'R Hinge', '#EF4444');
        }
    }, [pins, tiltAngleDeg]);

    useEffect(() => {
        if (step === 2) {
            drawCalibrationCanvas();
        }
    }, [step, drawCalibrationCanvas]);

    // Canvas Pointer Event Handlers for Dragging Pins
    const handleCanvasPointerDown = (e) => {
        const canvas = calibrationCanvasRef.current;
        if (!canvas || !imageObjectRef.current) return;
        const rect = canvas.getBoundingClientRect();
        const clientX = e.clientX ?? e.touches?.[0]?.clientX;
        const clientY = e.clientY ?? e.touches?.[0]?.clientY;
        const px = (clientX - rect.left) * (canvas.width / rect.width);
        const py = (clientY - rect.top) * (canvas.height / rect.height);

        const img = imageObjectRef.current;
        const pad = 36;
        const iw = img.width || 400;
        const ih = img.height || 200;
        const scale = Math.min((canvas.width - pad * 2) / iw, (canvas.height - pad * 2) / ih);
        const drawW = iw * scale;
        const drawH = ih * scale;
        const drawX = (canvas.width - drawW) / 2;
        const drawY = (canvas.height - drawH) / 2;

        const leftPx = { x: drawX + pins.leftHinge.x * drawW, y: drawY + pins.leftHinge.y * drawH };
        const bridgePx = { x: drawX + pins.bridge.x * drawW, y: drawY + pins.bridge.y * drawH };
        const rightPx = { x: drawX + pins.rightHinge.x * drawW, y: drawY + pins.rightHinge.y * drawH };

        const dist = (p1, p2) => Math.hypot(p1.x - p2.x, p1.y - p2.y);
        const hitRadius = 24;

        if (dist({ x: px, y: py }, bridgePx) <= hitRadius) {
            setActiveDraggingPin('bridge');
        } else if (dist({ x: px, y: py }, leftPx) <= hitRadius) {
            setActiveDraggingPin('leftHinge');
        } else if (dist({ x: px, y: py }, rightPx) <= hitRadius) {
            setActiveDraggingPin('rightHinge');
        }
    };

    const handleCanvasPointerMove = (e) => {
        if (!activeDraggingPin || !calibrationCanvasRef.current || !imageObjectRef.current) return;
        const canvas = calibrationCanvasRef.current;
        const rect = canvas.getBoundingClientRect();
        const clientX = e.clientX ?? e.touches?.[0]?.clientX;
        const clientY = e.clientY ?? e.touches?.[0]?.clientY;
        const px = (clientX - rect.left) * (canvas.width / rect.width);
        const py = (clientY - rect.top) * (canvas.height / rect.height);

        const img = imageObjectRef.current;
        const pad = 36;
        const iw = img.width || 400;
        const ih = img.height || 200;
        const scale = Math.min((canvas.width - pad * 2) / iw, (canvas.height - pad * 2) / ih);
        const drawW = iw * scale;
        const drawH = ih * scale;
        const drawX = (canvas.width - drawW) / 2;
        const drawY = (canvas.height - drawH) / 2;

        const normX = Math.max(0.01, Math.min(0.99, (px - drawX) / drawW));
        const normY = Math.max(0.01, Math.min(0.99, (py - drawY) / drawH));

        setPins((prev) => ({
            ...prev,
            [activeDraggingPin]: {
                x: Number(normX.toFixed(3)),
                y: Number(normY.toFixed(3)),
            },
        }));
    };

    const handleCanvasPointerUp = () => {
        setActiveDraggingPin(null);
    };

    const handleReset = () => {
        setRawFrontImage(null);
        setProcessedPreview({ src: null, threshold: null, dataUrl: null });
        setLeftImage(null);
        setRightImage(null);
        setFrameName('');
        setStep(1);
        setTiltAngleDeg(0);
        onClose();
    };

    const handleSubmit = (e) => {
        e?.preventDefault?.();

        const mainImage = cleanedFrontImage || rawFrontImage;
        if (!mainImage) {
            alert('Please upload at least the Front view image of your glasses.');
            return;
        }

        // Calculate optical calibration values
        // Normalized bridge offset relative to image center (0.5, 0.5)
        const normalizedBridgeOffsetX = Number((pins.bridge.x - 0.50).toFixed(3));
        const normalizedBridgeOffsetY = Number((pins.bridge.y - 0.50).toFixed(3));

        // Hinge span ratio
        const hingeSpan = Math.abs(pins.rightHinge.x - pins.leftHinge.x);
        const baseAspectRatio = imageObjectRef.current
            ? (imageObjectRef.current.width / (imageObjectRef.current.height || 1))
            : 2.4;

        const customGlass = {
            id: `custom-${Date.now()}`,
            name: frameName.trim() || `Custom Frame (${shape})`,
            brand: 'Custom Eyewear',
            sku: `CUST-${Math.floor(1000 + Math.random() * 9000)}`,
            category,
            shape,
            imageUrl: mainImage,
            images: uploadMode === 'MULTI' && (leftImage || rightImage) ? {
                front: mainImage,
                left: leftImage || null,
                right: rightImage || null,
            } : null,
            aspectRatio: Number(baseAspectRatio.toFixed(2)),
            frameWidthMm: Number(frameWidthMm) || 138,
            bridgeWidthMm: Number(bridgeWidthMm) || 18,
            price: 0,
            tags: ['Custom Upload', 'Calibrated Optical'],
            isCustom: true,
            autoRemoveBg,
            calibration: {
                normalizedBridgeOffsetX,
                normalizedBridgeOffsetY,
                tiltAngleDeg,
                hingeLeftRatio: pins.leftHinge.x,
                hingeRightRatio: pins.rightHinge.x,
                hingeLeftYRatio: pins.leftHinge.y,
                hingeRightYRatio: pins.rightHinge.y,
                hingeSpanRatio: Number(hingeSpan.toFixed(3)),
                bgThreshold,
            },
        };

        onAddGlass(customGlass);
        handleReset();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="relative w-full max-w-2xl bg-white rounded-3xl p-6 shadow-2xl border border-gray-100 space-y-5 max-h-[92vh] overflow-y-auto">
                {/* Header */}
                <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                            </svg>
                        </div>
                        <div>
                            <h3 className="text-base font-bold text-gray-900">Custom Eyewear Ingestion Studio</h3>
                            <p className="text-xs text-gray-500">
                                {step === 1 ? 'Step 1 of 2: Upload Image & Clean Background' : 'Step 2 of 2: Calibrate Hinges & Optical Alignment'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleReset}
                        className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-700 flex items-center justify-center transition-colors cursor-pointer"
                    >
                        ✕
                    </button>
                </div>

                {/* Stepper Tabs */}
                <div className="grid grid-cols-2 gap-2 bg-gray-100/80 p-1 rounded-2xl">
                    <button
                        type="button"
                        onClick={() => setStep(1)}
                        className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                            step === 1 ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-500 hover:text-gray-900'
                        }`}
                    >
                        <span>1. Upload & Background</span>
                        {rawFrontImage && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            if (!rawFrontImage) return;
                            setStep(2);
                        }}
                        disabled={!rawFrontImage}
                        className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                            step === 2
                                ? 'bg-white text-indigo-700 shadow-sm'
                                : rawFrontImage ? 'text-gray-700 hover:text-gray-900' : 'text-gray-300 cursor-not-allowed'
                        }`}
                    >
                        <span>2. Optical Calibration</span>
                        <span className="text-[10px] px-1.5 py-0.2 bg-indigo-50 text-indigo-600 rounded-md">Precision</span>
                    </button>
                </div>

                {/* ──────────────── STEP 1: UPLOAD & BACKGROUND CLEANUP ──────────────── */}
                {step === 1 && (
                    <div className="space-y-4">
                        {/* Upload Mode Selector */}
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-gray-700">Upload Type</label>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => setUploadMode('SINGLE')}
                                    className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 border cursor-pointer ${
                                        uploadMode === 'SINGLE'
                                            ? 'bg-indigo-50 border-indigo-400 text-indigo-700'
                                            : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'
                                    }`}
                                >
                                    📷 1 Front Photo (Standard)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setUploadMode('MULTI')}
                                    className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 border cursor-pointer ${
                                        uploadMode === 'MULTI'
                                            ? 'bg-indigo-50 border-indigo-400 text-indigo-700'
                                            : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'
                                    }`}
                                >
                                    👓 3-Piece 2.5D (Front + Side Arms)
                                </button>
                            </div>
                        </div>

                        {/* Dropzone */}
                        <input
                            type="file"
                            ref={singleInputRef}
                            accept="image/*"
                            onChange={(e) => handleFileRead(e.target.files?.[0], setRawFrontImage)}
                            className="hidden"
                        />

                        {rawFrontImage ? (
                            <div className="space-y-3">
                                {/* Preview Card with Checkerboard Background */}
                                <div className="border border-gray-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4 bg-gray-50/50">
                                    <div
                                        className="w-48 h-28 rounded-xl border border-gray-300 flex items-center justify-center overflow-hidden shrink-0 shadow-inner"
                                        style={{
                                            backgroundImage: 'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                                            backgroundSize: '12px 12px',
                                            backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
                                            backgroundColor: '#f8fafc',
                                        }}
                                    >
                                        {cleanedFrontImage && (
                                            <img
                                                src={cleanedFrontImage}
                                                alt="Cleaned Frame"
                                                className="max-h-full max-w-full object-contain drop-shadow-sm"
                                            />
                                        )}
                                    </div>

                                    <div className="flex-1 space-y-2">
                                        <div className="flex items-center justify-between">
                                            <p className="text-xs font-bold text-gray-800">
                                                {autoRemoveBg ? 'Background Removed' : 'Original Photo'}
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => singleInputRef.current?.click()}
                                                className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                                            >
                                                Change Image
                                            </button>
                                        </div>

                                        {/* Background Removal Controls */}
                                        <div className="space-y-2 bg-white p-3 rounded-xl border border-gray-200/80">
                                            <label className="flex items-center justify-between text-xs font-semibold text-gray-700 cursor-pointer">
                                                <span>Auto Remove Background</span>
                                                <input
                                                    type="checkbox"
                                                    checked={autoRemoveBg}
                                                    onChange={(e) => setAutoRemoveBg(e.target.checked)}
                                                    className="w-4 h-4 text-indigo-600 rounded cursor-pointer"
                                                />
                                            </label>

                                            {autoRemoveBg && (
                                                <div className="space-y-1 pt-1">
                                                    <div className="flex justify-between text-[11px] text-gray-500 font-medium">
                                                        <span>Clean Sensitivity</span>
                                                        <span className="font-mono text-indigo-600 font-bold">{bgThreshold}</span>
                                                    </div>
                                                    <input
                                                        type="range"
                                                        min={10}
                                                        max={80}
                                                        value={bgThreshold}
                                                        onChange={(e) => setBgThreshold(parseInt(e.target.value, 10))}
                                                        className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                                                    />
                                                    <div className="flex justify-between text-[9px] text-gray-400">
                                                        <span>Preserve fine edges</span>
                                                        <span>Strip gray/shadows</span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div
                                onClick={() => singleInputRef.current?.click()}
                                className="border-2 border-dashed border-gray-300 hover:border-indigo-500 hover:bg-indigo-50/30 transition-all rounded-2xl p-8 text-center cursor-pointer flex flex-col items-center justify-center gap-2.5"
                            >
                                <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                    </svg>
                                </div>
                                <div>
                                    <p className="text-xs font-bold text-gray-800">Click or Drag & Drop front frame photo</p>
                                    <p className="text-[11px] text-gray-500 mt-0.5">Supports PNG, JPG with white background, or supplier catalog photos</p>
                                </div>
                            </div>
                        )}

                        {/* Optional Multi-Piece Temple Arms Inputs */}
                        {uploadMode === 'MULTI' && (
                            <div className="grid grid-cols-2 gap-3 pt-1">
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-700">Left Temple Arm (Optional)</label>
                                    <input
                                        type="file"
                                        ref={leftInputRef}
                                        accept="image/*"
                                        onChange={(e) => handleFileRead(e.target.files?.[0], setLeftImage)}
                                        className="hidden"
                                    />
                                    <div
                                        onClick={() => leftInputRef.current?.click()}
                                        className="border border-dashed border-gray-300 rounded-xl p-2.5 h-20 flex items-center justify-center text-center cursor-pointer hover:bg-gray-50"
                                    >
                                        {leftImage ? (
                                            <img src={leftImage} alt="Left Arm" className="max-h-full max-w-full object-contain" />
                                        ) : (
                                            <span className="text-[10px] text-gray-400 font-medium">+ Add Left Arm</span>
                                        )}
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold text-gray-700">Right Temple Arm (Optional)</label>
                                    <input
                                        type="file"
                                        ref={rightInputRef}
                                        accept="image/*"
                                        onChange={(e) => handleFileRead(e.target.files?.[0], setRightImage)}
                                        className="hidden"
                                    />
                                    <div
                                        onClick={() => rightInputRef.current?.click()}
                                        className="border border-dashed border-gray-300 rounded-xl p-2.5 h-20 flex items-center justify-center text-center cursor-pointer hover:bg-gray-50"
                                    >
                                        {rightImage ? (
                                            <img src={rightImage} alt="Right Arm" className="max-h-full max-w-full object-contain" />
                                        ) : (
                                            <span className="text-[10px] text-gray-400 font-medium">+ Add Right Arm</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Next Action */}
                        <div className="flex items-center justify-between pt-2">
                            <button
                                type="button"
                                onClick={handleReset}
                                className="px-4 py-2 text-xs font-bold text-gray-500 hover:text-gray-800 cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={!rawFrontImage || isProcessingBg}
                                onClick={() => setStep(2)}
                                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-500/20 flex items-center gap-2 cursor-pointer"
                            >
                                <span>Proceed to Optical Alignment</span>
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                                </svg>
                            </button>
                        </div>
                    </div>
                )}

                {/* ──────────────── STEP 2: OPTICAL CALIBRATION & ANCHORS ──────────────── */}
                {step === 2 && (
                    <div className="space-y-4">
                        {/* Calibration Canvas Instruction Bar */}
                        <div className="flex items-center justify-between bg-indigo-50/70 border border-indigo-200/80 px-3.5 py-2 rounded-xl text-xs text-indigo-900">
                            <div className="flex items-center gap-2">
                                <span className="font-bold">🎯 Calibration:</span>
                                <span>Drag the <strong>L Hinge</strong>, <strong>Bridge Saddle</strong>, and <strong>R Hinge</strong> markers directly on the frame.</span>
                            </div>
                            <button
                                type="button"
                                onClick={handleAutoLevel}
                                className="text-[11px] font-bold bg-white text-indigo-700 px-2.5 py-1 rounded-lg border border-indigo-300 hover:bg-indigo-100 transition-colors shrink-0 shadow-2xs cursor-pointer"
                                title="Auto-calculate tilt and make frame perfectly horizontal"
                            >
                                ⚖️ Auto-Level
                            </button>
                        </div>

                        {/* Interactive Canvas */}
                        <div className="relative border-2 border-indigo-200 rounded-2xl overflow-hidden bg-slate-900 shadow-inner flex items-center justify-center select-none">
                            <canvas
                                ref={calibrationCanvasRef}
                                width={580}
                                height={260}
                                onMouseDown={handleCanvasPointerDown}
                                onMouseMove={handleCanvasPointerMove}
                                onMouseUp={handleCanvasPointerUp}
                                onMouseLeave={handleCanvasPointerUp}
                                onTouchStart={handleCanvasPointerDown}
                                onTouchMove={handleCanvasPointerMove}
                                onTouchEnd={handleCanvasPointerUp}
                                className="w-full h-auto cursor-crosshair touch-none"
                            />
                        </div>

                        {/* Level / Tilt Fine-Tuning Slider */}
                        <div className="flex items-center gap-3 bg-gray-50 p-2.5 rounded-xl border border-gray-200/80 text-xs">
                            <span className="font-semibold text-gray-700 whitespace-nowrap">Tilt Correction:</span>
                            <input
                                type="range"
                                min={-30}
                                max={30}
                                step={0.5}
                                value={tiltAngleDeg}
                                onChange={(e) => setTiltAngleDeg(parseFloat(e.target.value))}
                                className="flex-1 h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                            />
                            <span className="font-mono text-indigo-700 font-bold w-12 text-right">{tiltAngleDeg}°</span>
                            <button
                                type="button"
                                onClick={() => setTiltAngleDeg(0)}
                                className="text-[11px] font-semibold text-gray-500 hover:text-indigo-600 px-1.5 py-0.5 rounded cursor-pointer"
                            >
                                Reset
                            </button>
                        </div>

                        {/* Physical Optical Specifications & Metadata */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                            <div className="col-span-2">
                                <label className="text-xs font-semibold text-gray-700">Frame Model Name</label>
                                <input
                                    type="text"
                                    value={frameName}
                                    onChange={(e) => setFrameName(e.target.value)}
                                    placeholder="e.g. My Titanium Flex"
                                    className="w-full mt-1 px-3 py-1.5 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-medium"
                                />
                            </div>

                            <div>
                                <label className="text-xs font-semibold text-gray-700">Shape</label>
                                <select
                                    value={shape}
                                    onChange={(e) => setShape(e.target.value)}
                                    className="w-full mt-1 px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 focus:outline-none font-medium bg-white"
                                >
                                    {FRAME_SHAPES.filter((s) => s.id !== 'ALL').map((s) => (
                                        <option key={s.id} value={s.id}>{s.label}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="text-xs font-semibold text-gray-700">Category</label>
                                <select
                                    value={category}
                                    onChange={(e) => setCategory(e.target.value)}
                                    className="w-full mt-1 px-2.5 py-1.5 text-xs rounded-xl border border-gray-200 focus:outline-none font-medium bg-white"
                                >
                                    {FRAME_CATEGORIES.filter((c) => c.id !== 'ALL').map((c) => (
                                        <option key={c.id} value={c.id}>{c.label}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Dimensions: Total Width and Bridge Width */}
                        <div className="grid grid-cols-2 gap-3 bg-gray-50/70 p-2.5 rounded-xl border border-gray-200/80">
                            <div>
                                <div className="flex justify-between text-[11px] font-semibold text-gray-700">
                                    <span>Frame Width (Lens to Lens)</span>
                                    <span className="font-mono text-indigo-600 font-bold">{frameWidthMm} mm</span>
                                </div>
                                <input
                                    type="range"
                                    min={120}
                                    max={155}
                                    value={frameWidthMm}
                                    onChange={(e) => setFrameWidthMm(parseInt(e.target.value, 10))}
                                    className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600 mt-1"
                                />
                            </div>

                            <div>
                                <div className="flex justify-between text-[11px] font-semibold text-gray-700">
                                    <span>Nose Bridge Width</span>
                                    <span className="font-mono text-indigo-600 font-bold">{bridgeWidthMm} mm</span>
                                </div>
                                <input
                                    type="range"
                                    min={12}
                                    max={24}
                                    value={bridgeWidthMm}
                                    onChange={(e) => setBridgeWidthMm(parseInt(e.target.value, 10))}
                                    className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-600 mt-1"
                                />
                            </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center justify-between pt-2">
                            <button
                                type="button"
                                onClick={() => setStep(1)}
                                className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-900 cursor-pointer"
                            >
                                ← Back to Upload
                            </button>
                            <button
                                type="button"
                                onClick={handleSubmit}
                                className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-500/20 flex items-center gap-2 cursor-pointer"
                            >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                Save Calibration & Try On
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
