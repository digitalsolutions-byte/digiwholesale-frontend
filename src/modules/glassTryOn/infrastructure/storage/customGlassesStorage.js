/**
 * customGlassesStorage.js
 * 
 * Local persistence engine for user-uploaded & calibrated custom eyewear frames.
 * Keeps uploaded test frames persistent across page reloads and sessions.
 */

const STORAGE_KEY = 'digioptics_custom_glasses_v1';

export function getCustomGlasses() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        console.warn('Failed to load custom glasses from localStorage:', err);
        return [];
    }
}

export function saveCustomGlass(glass) {
    try {
        const existing = getCustomGlasses();
        // Check if glass with same id exists, replace or prepend
        const index = existing.findIndex((g) => g.id === glass.id);
        let updated;
        if (index >= 0) {
            updated = [...existing];
            updated[index] = { ...existing[index], ...glass, updatedAt: Date.now() };
        } else {
            updated = [{ ...glass, createdAt: Date.now() }, ...existing];
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        return updated;
    } catch (err) {
        console.error('Failed to save custom glass to localStorage:', err);
        return getCustomGlasses();
    }
}

export function deleteCustomGlass(id) {
    try {
        const existing = getCustomGlasses();
        const filtered = existing.filter((g) => g.id !== id);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
        return filtered;
    } catch (err) {
        console.error('Failed to delete custom glass from localStorage:', err);
        return getCustomGlasses();
    }
}

export function updateCustomGlass(id, updates) {
    try {
        const existing = getCustomGlasses();
        const index = existing.findIndex((g) => g.id === id);
        if (index === -1) return existing;
        const updated = [...existing];
        updated[index] = { ...existing[index], ...updates, updatedAt: Date.now() };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        return updated;
    } catch (err) {
        console.error('Failed to update custom glass:', err);
        return getCustomGlasses();
    }
}
