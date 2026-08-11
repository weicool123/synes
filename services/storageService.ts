
import { Asset } from '../types';
// Note: Removed static import of cloudService to prevent circular dependency
// We will use dynamic import('cloudService') for synchronization logic.

const DB_NAME = 'AIDirectorStudioDB';
const STORE_NAME = 'project_data';
const ASSET_STORE_NAME = 'assets'; 
const FILE_CACHE_NAME = 'file_cache'; // NEW: 重资产缓存表
const DB_VERSION = 4; 

export const initDB = async (): Promise<void> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
        console.error("IndexedDB error:", request.error);
        reject('Error opening DB');
    };

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;
      
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }

      if (!db.objectStoreNames.contains(ASSET_STORE_NAME)) {
        const assetStore = db.createObjectStore(ASSET_STORE_NAME, { keyPath: 'id' });
        assetStore.createIndex('type', 'type', { unique: false });
        assetStore.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(FILE_CACHE_NAME)) {
        db.createObjectStore(FILE_CACHE_NAME);
      }
    };

    request.onsuccess = () => resolve();
  });
};

// --- FILE CACHE OPERATIONS ---

export const saveFileToCache = async (key: string, blob: Blob): Promise<void> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(FILE_CACHE_NAME, 'readwrite');
      const store = transaction.objectStore(FILE_CACHE_NAME);
      store.put(blob, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    };
    request.onerror = () => reject(request.error);
  });
};

export const getFileFromCache = async (key: string): Promise<Blob | null> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(FILE_CACHE_NAME, 'readonly');
      const store = transaction.objectStore(FILE_CACHE_NAME);
      const getRequest = store.get(key);
      
      getRequest.onsuccess = () => {
        resolve(getRequest.result || null);
      };
      getRequest.onerror = () => reject(getRequest.error);
    };
    request.onerror = () => reject(request.error);
  });
};

// --- PROJECT OPERATIONS ---

export const saveProjectToDB = async (projectId: string, data: any): Promise<void> => {
  // 1. Save locally
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      store.put(data, projectId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    };
    request.onerror = () => reject(request.error);
  });
  // Note: Project cloud sync is handled explicitly by App's auto-save effect calling cloudService.syncProject
};

export const loadProjectFromDB = async (projectId: string): Promise<any | null> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const getRequest = store.get(projectId);
      
      getRequest.onsuccess = () => {
        resolve(getRequest.result || null);
      };
      getRequest.onerror = () => reject(getRequest.error);
    };
    request.onerror = () => reject(request.error);
  });
};

export const deleteProjectFromDB = async (projectId: string): Promise<void> => {
  // 1. Delete Local
  await new Promise<void>((resolve, reject) => {
     const request = indexedDB.open(DB_NAME, DB_VERSION);
     request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        store.delete(projectId);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
     };
     request.onerror = () => reject(request.error);
  });

  // 2. Trigger Cloud Delete (Dynamic Import to avoid cycle)
  try {
      const { cloudService } = await import('./cloudService');
      await cloudService.deleteProject(projectId);
  } catch (e) {
      console.error("Cloud project deletion failed:", e);
  }
};

// NEW: Rename Helper to ensure Cloud Sync for Metadata
export const updateProjectTitleInDB = async (projectId: string, newTitle: string): Promise<void> => {
    // 1. Load, Update, Save Local
    const projectData = await loadProjectFromDB(projectId);
    if (projectData) {
        // Assuming structure projectData = { title: "...", scenes: [...] } or handled at app level.
        // Usually, the app logic handles the 'projectData' content update. 
        // But we need to sync the title metadata to the Cloud DB 'projects' table explicitly.
    }

    // 2. Trigger Cloud Metadata Update
    try {
        const { cloudService } = await import('./cloudService');
        await cloudService.updateProjectMetadata(projectId, { title: newTitle });
    } catch (e) {
        console.error("Cloud project rename failed:", e);
    }
};

// --- ASSET LIBRARY FUNCTIONS ---

export const saveAssetToDB = async (asset: Asset, skipCloudSync: boolean = false): Promise<string> => {
    // 1. Save Locally
    await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onsuccess = () => {
            const db = request.result;
            const transaction = db.transaction(ASSET_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(ASSET_STORE_NAME);
            store.put(asset);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        };
        request.onerror = () => reject(request.error);
    });

    let finalUrl = asset.url;

    // 2. Trigger Cloud Sync
    if (!skipCloudSync) {
        try {
            const { cloudService } = await import('./cloudService');
            // syncAsset returns the final R2 key/url
            const syncedUrl = await cloudService.syncAsset(asset);
            if (syncedUrl) finalUrl = syncedUrl;
        } catch (e) {
            console.error("Cloud Asset Sync Failed", e);
        }
    }
    
    return finalUrl;
};

export const getAssetsFromDB = async (): Promise<Asset[]> => {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onsuccess = () => {
            const db = request.result;
            const transaction = db.transaction(ASSET_STORE_NAME, 'readonly');
            const store = transaction.objectStore(ASSET_STORE_NAME);
            const index = store.index('createdAt');
            const getRequest = index.getAll();
            
            getRequest.onsuccess = () => {
                resolve((getRequest.result || []).reverse());
            };
            getRequest.onerror = () => reject(getRequest.error);
        };
        request.onerror = () => reject(request.error);
    });
};

export const deleteAssetFromDB = async (assetId: string): Promise<void> => {
    // 1. Delete Local
    await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onsuccess = () => {
            const db = request.result;
            const transaction = db.transaction(ASSET_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(ASSET_STORE_NAME);
            store.delete(assetId);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        };
        request.onerror = () => reject(request.error);
    });

    // 2. Trigger Cloud Delete
    try {
        const { cloudService } = await import('./cloudService');
        await cloudService.deleteAsset(assetId);
    } catch (e) {
        console.error("Cloud asset deletion failed:", e);
    }
};

export const toggleAssetFavorite = async (assetId: string): Promise<void> => {
    // 1. Local Update
    let updatedAsset: Asset | undefined;
    await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onsuccess = () => {
            const db = request.result;
            const transaction = db.transaction(ASSET_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(ASSET_STORE_NAME);
            const getRequest = store.get(assetId);

            getRequest.onsuccess = () => {
                const asset = getRequest.result;
                if (asset) {
                    asset.isFavorite = !asset.isFavorite;
                    store.put(asset);
                    updatedAsset = asset;
                }
            };
            
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        };
        request.onerror = () => reject(request.error);
    });

    // 2. Cloud Sync (Update)
    if (updatedAsset) {
        try {
            const { cloudService } = await import('./cloudService');
            await cloudService.syncAsset(updatedAsset);
        } catch (e) {
            console.error("Cloud asset update failed:", e);
        }
    }
};

// NEW: Wipe all data on logout
export const clearAllLocalData = async (): Promise<void> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction([STORE_NAME, ASSET_STORE_NAME, FILE_CACHE_NAME], 'readwrite');
      
      transaction.objectStore(STORE_NAME).clear();
      transaction.objectStore(ASSET_STORE_NAME).clear();
      transaction.objectStore(FILE_CACHE_NAME).clear();

      transaction.oncomplete = () => resolve();
      transaction.onerror = (e) => {
          console.error("Error clearing DB:", e);
          reject(transaction.error);
      };
    };
    request.onerror = (e) => reject(request.error);
  });
};
