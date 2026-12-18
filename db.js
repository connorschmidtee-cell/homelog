import { defaultSettings, normalizeProject, normalizeRoom, normalizeSettings, normalizeTask } from "./logic.js";

const DB_NAME = "homelog";
const DB_VERSION = 1;
const STORES = ["projects", "maintenance", "rooms", "settings"];

let dbPromise = null;

export function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

function done(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transactionDone(transaction) {
  await new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error("Transaction aborted"));
  });
}

export async function getAll(store) {
  const db = await openDatabase();
  return done(db.transaction(store, "readonly").objectStore(store).getAll());
}

export async function getOne(store, id) {
  const db = await openDatabase();
  return done(db.transaction(store, "readonly").objectStore(store).get(id));
}

export async function put(store, value) {
  const db = await openDatabase();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).put(value);
  await transactionDone(tx);
  return value;
}

export async function remove(store, id) {
  const db = await openDatabase();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).delete(id);
  await transactionDone(tx);
}

export async function saveSettings(settings) {
  await put("settings", { id: "app", ...settings });
  return settings;
}

export async function loadAll() {
  const [projects, maintenance, rooms, settingsRecord] = await Promise.all([
    getAll("projects"),
    getAll("maintenance"),
    getAll("rooms"),
    getOne("settings", "app"),
  ]);
  const stored = settingsRecord ? (({ id, ...rest }) => rest)(settingsRecord) : {};
  const settings = normalizeSettings(stored);
  return {
    settings: settings.ok ? settings.value : defaultSettings(),
    projects: keepValid(projects, normalizeProject),
    maintenance: keepValid(maintenance, normalizeTask),
    rooms: keepValid(rooms, normalizeRoom),
  };
}

function keepValid(records, normalize) {
  const values = [];
  for (const record of records) {
    const result = normalize(record);
    if (result.ok) values.push(result.value);
  }
  return values;
}

export async function replaceAll(data) {
  const db = await openDatabase();
  const tx = db.transaction(STORES, "readwrite");
  for (const name of STORES) tx.objectStore(name).clear();
  for (const project of data.projects) tx.objectStore("projects").put(project);
  for (const task of data.maintenance) tx.objectStore("maintenance").put(task);
  for (const room of data.rooms) tx.objectStore("rooms").put(room);
  tx.objectStore("settings").put({ id: "app", ...data.settings });
  await transactionDone(tx);
}
