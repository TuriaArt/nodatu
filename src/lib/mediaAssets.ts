/** Local media is stored independently of project snapshots, so copies and undo
 * can safely reference the same asset without duplicating the file. */
const DB_NAME = "nodatu-media-v1";
const STORE_NAME = "assets";
export const MEDIA_PREFIX = "nodatu-media:";

export function isLocalMedia(src: unknown): src is string {
  return typeof src === "string" && src.startsWith(MEDIA_PREFIX);
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("IndexedDB недоступен")); return; }
    let blocked = false;
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE_NAME); };
    request.onsuccess = () => { if (blocked) request.result.close(); else resolve(request.result); };
    request.onerror = () => reject(request.error ?? new Error("Не удалось открыть хранилище медиа"));
    request.onblocked = () => { blocked = true; reject(new Error("Хранилище медиа заблокировано другой вкладкой")); };
  });
}

export async function saveMedia(file: File): Promise<string> {
  const id = `${MEDIA_PREFIX}${crypto.randomUUID()}`;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).add(file, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Не удалось сохранить файл"));
      tx.onabort = () => reject(tx.error ?? new Error("Сохранение файла отменено"));
    });
    return id;
  } finally { db.close(); }
}

export async function loadMedia(id: string): Promise<Blob | null> {
  if (!isLocalMedia(id)) return null;
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
      request.onerror = () => reject(request.error ?? new Error("Не удалось прочитать файл"));
      tx.onabort = () => reject(tx.error ?? new Error("Чтение файла отменено"));
    });
  } finally { db.close(); }
}

/** Only used for a newly written asset that was never attached to any graph. */
export async function deleteMedia(id: string): Promise<void> {
  if (!isLocalMedia(id)) return;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Не удалось удалить файл"));
      tx.onabort = () => reject(tx.error ?? new Error("Удаление файла отменено"));
    });
  } finally { db.close(); }
}
