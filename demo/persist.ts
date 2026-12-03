// Keeps the database bytes in IndexedDB so a run survives a reload.

const DB_NAME = "blackjack-engine-demo";
const STORE = "files";
const KEY = "hands.sqlite";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = fn(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function loadSaved(): Promise<Uint8Array | null> {
  const value = await run<Uint8Array | undefined>("readonly", (s) => s.get(KEY));
  return value ?? null;
}

export async function save(bytes: Uint8Array): Promise<void> {
  await run("readwrite", (s) => s.put(bytes, KEY));
}

export async function forget(): Promise<void> {
  await run("readwrite", (s) => s.delete(KEY));
}
