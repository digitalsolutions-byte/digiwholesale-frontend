/**
 * customModels3dStorage.js
 *
 * IndexedDB-backed persistent storage for user-uploaded 3D eyewear models
 * (.glb, .gltf, .obj + optional .mtl) along with orientation calibration,
 * lens mesh mapping, and auto-captured 3D thumbnail previews.
 */

const DB_NAME = 'digioptics_tryon_3d_db';
const DB_VERSION = 1;
const STORE_NAME = 'models3d';

function openDatabase() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB is unavailable in this browser.'));
            return;
        }
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
    });
}

export async function getCustom3DModels() {
    try {
        const db = await openDatabase();
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.getAll();
            req.onsuccess = () => {
                const list = Array.isArray(req.result) ? req.result : [];
                list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                resolve(list);
            };
            req.onerror = () => reject(req.error);
        });
    } catch (err) {
        console.warn('Unable to load custom 3D models from IndexedDB:', err);
        return [];
    }
}

export async function saveCustom3DModel(modelRecord) {
    try {
        const db = await openDatabase();
        const enriched = {
            ...modelRecord,
            isCustom: true,
            isCustom3D: true,
            is3dReady: true,
            createdAt: modelRecord.createdAt || Date.now(),
            updatedAt: Date.now(),
        };

        await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            const req = store.put(enriched);
            req.onsuccess = () => resolve(true);
            req.onerror = () => reject(req.error);
        });

        return enriched;
    } catch (err) {
        console.error('Failed to save custom 3D model to IndexedDB:', err);
        return modelRecord;
    }
}

export async function deleteCustom3DModel(id) {
    try {
        const db = await openDatabase();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            const req = store.delete(id);
            req.onsuccess = () => resolve(true);
            req.onerror = () => reject(req.error);
        });
        return await getCustom3DModels();
    } catch (err) {
        console.error('Failed to delete custom 3D model from IndexedDB:', err);
        return await getCustom3DModels();
    }
}

export async function getCustom3DModelById(id) {
    try {
        const db = await openDatabase();
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.get(id);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => reject(req.error);
        });
    } catch {
        return null;
    }
}
