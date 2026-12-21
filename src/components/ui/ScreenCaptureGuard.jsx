import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Icon } from '@iconify/react';

const SESSION_SUPPRESS_KEY = 'digioptics_capture_warning_suppressed';
export const DEMO_GUARD_STORAGE_KEY = 'digioptics_demo_guard_enabled';
const REPEAT_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

export const isDemoGuardActive = () => {
    try {
        return localStorage.getItem(DEMO_GUARD_STORAGE_KEY) === 'true';
    } catch {
        return false;
    }
};

/**
 * ScreenCaptureGuard
 *
 * 1. Supports a toggleable "Demo Guard" mode (for client screen-share demos):
 *    when enabled, displays the dismissible English legal warning immediately
 *    and automatically re-displays it every 2 minutes after dismissal until
 *    Demo Guard is turned off.
 * 2. Also monitors in-browser getDisplayMedia, display-capture permissions,
 *    Picture-in-Picture, and common OS screenshot / screen-recording shortcuts.
 */
const ScreenCaptureGuard = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [triggerReason, setTriggerReason] = useState('Screen Recording / Sharing Detected');
    const [guardEnabled, setGuardEnabled] = useState(() => {
        try {
            return localStorage.getItem(DEMO_GUARD_STORAGE_KEY) === 'true';
        } catch {
            return false;
        }
    });
    const lastTriggeredRef = useRef(0);

    const isSuppressed = () => {
        try {
            return sessionStorage.getItem(SESSION_SUPPRESS_KEY) === 'true';
        } catch {
            return false;
        }
    };

        const showWarning = useCallback((reason = 'Screen Recording / Sharing Detected', force = false) => {
            if (!force && isSuppressed()) return;
            const now = Date.now();
            if (!force && now - lastTriggeredRef.current < 3000) return;
            lastTriggeredRef.current = now;
            setTriggerReason(reason);
            setIsOpen(true);
        }, []);

        const handleDismiss = useCallback(() => {
            setIsOpen(false);
        }, []);

        const handleDisableGuard = useCallback(() => {
            try {
                localStorage.setItem(DEMO_GUARD_STORAGE_KEY, 'false');
            } catch {
                // Ignore storage errors
            }
            setGuardEnabled(false);
            setIsOpen(false);
            window.dispatchEvent(new CustomEvent('demo-guard-changed', { detail: { enabled: false } }));
        }, []);

        const handleSuppressForSession = useCallback(() => {
            try {
                sessionStorage.setItem(SESSION_SUPPRESS_KEY, 'true');
            } catch {
                // Ignore storage errors
            }
            setIsOpen(false);
        }, []);

        // Listen for Demo Guard toggle events from Topbar or elsewhere
        useEffect(() => {
            const handleGuardChanged = (e) => {
                const nextEnabled = Boolean(e?.detail?.enabled);
                setGuardEnabled(nextEnabled);
                if (nextEnabled) {
                    try {
                        sessionStorage.removeItem(SESSION_SUPPRESS_KEY);
                    } catch {
                        // Ignore
                    }
                    showWarning('Client Demo / Screen Share Guard Active', true);
                } else {
                    setIsOpen(false);
                }
            };

            window.addEventListener('demo-guard-changed', handleGuardChanged);
            return () => window.removeEventListener('demo-guard-changed', handleGuardChanged);
        }, [showWarning]);

        // Repeat warning every 5 minutes while Demo Guard is enabled and popup is dismissed
        useEffect(() => {
            if (!guardEnabled || isOpen) return;

            const timer = setTimeout(() => {
                showWarning('Active Screen Share / Demo Session Reminder (5-Min Interval)', true);
            }, REPEAT_INTERVAL_MS);

            return () => clearTimeout(timer);
        }, [guardEnabled, isOpen, showWarning]);

        // Close on Escape key
        useEffect(() => {
            if (!isOpen) return;
            const onKeyDown = (e) => {
                if (e.key === 'Escape') {
                    handleDismiss();
                }
            };
            window.addEventListener('keydown', onKeyDown);
            return () => window.removeEventListener('keydown', onKeyDown);
        }, [isOpen, handleDismiss]);

        useEffect(() => {
            // 1. Intercept navigator.mediaDevices.getDisplayMedia (in-browser screen share / record)
            let originalGetDisplayMedia = null;
            const mediaDevices = navigator?.mediaDevices;
            if (mediaDevices && typeof mediaDevices.getDisplayMedia === 'function') {
                originalGetDisplayMedia = mediaDevices.getDisplayMedia.bind(mediaDevices);
                mediaDevices.getDisplayMedia = function (...args) {
                    showWarning('Browser Screen Sharing / Display Capture Initiated');
                    return originalGetDisplayMedia(...args);
                };
            }

            // 2. Monitor display-capture permission state where supported
            let permStatus = null;
            if (navigator?.permissions?.query) {
                navigator.permissions
                    .query({ name: 'display-capture' })
                    .then((status) => {
                        permStatus = status;
                        if (status.state === 'granted') {
                            showWarning('Active Display Capture Permission Detected');
                        }
                        status.onchange = () => {
                            if (status.state === 'granted') {
                                showWarning('Display Capture Permission Granted');
                            }
                        };
                    })
                    .catch(() => {
                        // Unsupported permission name in some browsers; ignore
                    });
            }

            // 3. Detect common screen recording & screenshot keyboard shortcuts
            const handleKeyCapture = (e) => {
                const key = (e.key || '').toLowerCase();

                if (e.key === 'PrintScreen' || e.keyCode === 44) {
                    showWarning('Screen Capture Shortcut (PrintScreen) Detected');
                    return;
                }
                if (e.metaKey && e.altKey && key === 'r') {
                    showWarning('Screen Recording Shortcut (Win + Alt + R) Detected');
                    return;
                }
                if (e.metaKey && e.shiftKey && key === 's') {
                    showWarning('Screen Capture Shortcut (Win + Shift + S) Detected');
                    return;
                }
                if (e.metaKey && e.shiftKey && ['3', '4', '5'].includes(key)) {
                    showWarning(`Screen Capture Shortcut (Cmd + Shift + ${key}) Detected`);
                    return;
                }
                if (e.ctrlKey && e.shiftKey && key === 's') {
                    showWarning('Screen Capture Shortcut (Ctrl + Shift + S) Detected');
                }
            };

            // 4. Detect Picture-in-Picture capture
            const handlePip = () => {
                showWarning('Picture-in-Picture / Media Capture Detected');
            };

            // 5. Custom event hook
            const handleCustomTrigger = (e) => {
                showWarning(e?.detail?.reason || 'Screen Recording / Sharing Detected', true);
            };

            window.addEventListener('keydown', handleKeyCapture, true);
            window.addEventListener('keyup', handleKeyCapture, true);
            document.addEventListener('enterpictureinpicture', handlePip, true);
            window.addEventListener('trigger-screen-capture-warning', handleCustomTrigger);

            return () => {
                if (mediaDevices && originalGetDisplayMedia) {
                    mediaDevices.getDisplayMedia = originalGetDisplayMedia;
                }
                if (permStatus) {
                    permStatus.onchange = null;
                }
                window.removeEventListener('keydown', handleKeyCapture, true);
                window.removeEventListener('keyup', handleKeyCapture, true);
                document.removeEventListener('enterpictureinpicture', handlePip, true);
                window.removeEventListener('trigger-screen-capture-warning', handleCustomTrigger);
            };
        }, [showWarning]);

        if (!isOpen) return null;

        return (
            <div
                className="fixed inset-0 z-[100000] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200"
                onClick={handleDismiss}
                role="dialog"
                aria-modal="true"
                aria-labelledby="screen-capture-warning-title"
            >
                <div
                    className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-red-200 overflow-hidden animate-in zoom-in-95 duration-200"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Top Red Alert Banner */}
                    <div className="bg-gradient-to-r from-red-700 via-red-600 to-rose-600 px-5 py-4 text-white flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center flex-shrink-0">
                                <Icon icon="lucide:shield-alert" className="text-2xl text-amber-200" />
                            </div>
                            <div>
                                <span className="inline-block text-[10px] font-black uppercase tracking-widest bg-white/20 text-amber-100 px-2 py-0.5 rounded-full mb-1">
                                    Legal &amp; Security Warning
                                </span>
                                <h3 id="screen-capture-warning-title" className="text-base sm:text-lg font-black leading-tight">
                                    Screen Recording &amp; Sharing Prohibited
                                </h3>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={handleDismiss}
                            aria-label="Close warning"
                            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/25 text-white transition-colors"
                        >
                            <Icon icon="lucide:x" className="text-lg" />
                        </button>
                    </div>

                    {/* Warning Body */}
                    <div className="p-5 sm:p-6 space-y-4 text-slate-700">
                        <div className="flex items-center gap-2 text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2">
                            <Icon icon="lucide:alert-triangle" className="text-base flex-shrink-0" />
                            <span>Notice: {triggerReason}</span>
                        </div>

                        <p className="text-sm font-semibold text-slate-900 leading-relaxed">
                            Recording, capturing screenshots, or unauthorized screen sharing of this proprietary software is strictly prohibited and constitutes a punishable legal offense.
                        </p>

                        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs text-slate-600 leading-relaxed">
                            <div className="flex items-start gap-2">
                                <Icon icon="lucide:scale" className="text-red-600 text-base flex-shrink-0 mt-0.5" />
                                <span>
                                    <strong className="text-slate-800">Legal Consequences:</strong> Unauthorized recording, reproduction, or distribution of this software, its user interface, or confidential business data may result in civil and criminal legal action, including copyright infringement and Information Technology Act prosecution.
                                </span>
                            </div>
                            <div className="flex items-start gap-2">
                                <Icon icon="lucide:lock" className="text-red-600 text-base flex-shrink-0 mt-0.5" />
                                <span>
                                    <strong className="text-slate-800">Authorized Demonstration:</strong> You may dismiss this notice to continue viewing. {guardEnabled ? 'This legal reminder will automatically reappear every 5 minutes during an active screen-share session.' : ''}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Footer Actions */}
                    <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-end gap-2.5">
                        {guardEnabled ? (
                            <button
                                type="button"
                                onClick={handleDisableGuard}
                                className="w-full sm:w-auto px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors"
                            >
                                Turn Off Demo Guard
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={handleSuppressForSession}
                                className="w-full sm:w-auto px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors"
                            >
                                Suppress for This Session
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={handleDismiss}
                            className="w-full sm:w-auto px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm transition-colors flex items-center justify-center gap-1.5"
                        >
                            <Icon icon="lucide:check" className="text-sm" />
                            <span>I Understand &amp; Dismiss</span>
                        </button>
                    </div>
                </div>
            </div>
        );
    };

    export default ScreenCaptureGuard;
