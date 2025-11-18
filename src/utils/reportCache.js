// Lightweight IndexedDB wrapper for storing report drafts and statuses
// Works in modern browsers (including dev browsers). Stores media as Blob/File.
const DB_NAME = "bites_reports_db";
const STORE_NAME = "reports";
const DB_VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDB not supported"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (ev) => {
      const db = ev.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function promisifyRequest(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function addReport(report) {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, "readwrite");
  const store = tx.objectStore(STORE_NAME);
  const req = store.add(report);
  const result = await promisifyRequest(req);
  await promisifyRequest(tx.complete || tx.done || tx);
  db.close();
  return result;
}

export async function putReport(report) {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, "readwrite");
  const store = tx.objectStore(STORE_NAME);
  const req = store.put(report);
  const result = await promisifyRequest(req);
  await promisifyRequest(tx.complete || tx.done || tx);
  db.close();
  return result;
}

export async function getAllReports() {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, "readonly");
  const store = tx.objectStore(STORE_NAME);
  const req = store.getAll();
  const result = await promisifyRequest(req);
  db.close();
  // return newest first
  return (result || []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function getPendingReports() {
  const all = await getAllReports();
  return all.filter((r) => r.status === "pending");
}

export async function getReport(id) {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, "readonly");
  const store = tx.objectStore(STORE_NAME);
  const req = store.get(id);
  const result = await promisifyRequest(req);
  db.close();
  return result;
}

export async function deleteReport(id) {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, "readwrite");
  const store = tx.objectStore(STORE_NAME);
  const req = store.delete(id);
  const result = await promisifyRequest(req);
  await promisifyRequest(tx.complete || tx.done || tx);
  db.close();
  return result;
}
