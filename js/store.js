const DB_NAME = 'paperleaf';
const DB_VERSION = 1;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function run(storeName, mode, action) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    let request;
    try {
      request = action(tx.objectStore(storeName));
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const listDocs = () => run('docs', 'readonly', (store) => store.getAll());
export const getDoc = (id) => run('docs', 'readonly', (store) => store.get(id));
export const putDoc = (doc) => run('docs', 'readwrite', (store) => store.put(doc));
export const getFile = (id) => run('files', 'readonly', (store) => store.get(id));
export const putFile = (id, buffer) => run('files', 'readwrite', (store) => store.put(buffer, id));

export async function deleteDoc(id) {
  await run('docs', 'readwrite', (store) => store.delete(id));
  await run('files', 'readwrite', (store) => store.delete(id));
}
