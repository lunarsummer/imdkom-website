import {
  db,
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  writeBatch,
} from "./firebase.js";

export function nowISO() {
  return new Date().toISOString();
}

export async function fetchCollection(name, ...constraints) {
  const snap = await getDocs(query(collection(db, name), ...constraints));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function fetchDoc(name, id) {
  const snap = await getDoc(doc(db, name, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export function createDoc(name, data) {
  return addDoc(collection(db, name), data);
}

export function setDocument(name, id, data, merge = true) {
  return setDoc(doc(db, name, id), data, { merge });
}

export function updateDocument(name, id, data) {
  return updateDoc(doc(db, name, id), data);
}

export function deleteDocument(name, id) {
  return deleteDoc(doc(db, name, id));
}

export function sortByOrder(rows) {
  return [...rows].sort((a, b) => {
    const oa = Number(a.order) || 1;
    const ob = Number(b.order) || 1;
    if (oa !== ob) return oa - ob;
    return String(a.nama || a.judul || "").localeCompare(
      String(b.nama || b.judul || ""),
      "id"
    );
  });
}

export function nextOrder(rows, inScope = () => true) {
  return (
    rows
      .filter(inScope)
      .reduce((max, row) => Math.max(max, Number(row.order) || 0), 0) + 1
  );
}

export async function updateOrders(name, updates) {
  if (!updates.length) return;
  const batch = writeBatch(db);
  updates.forEach(({ id, order }) => {
    batch.update(doc(db, name, id), { order });
  });
  await batch.commit();
}

export const SERVICE_LABELS = {
  laptop: "Service Laptop",
  pc: "Service PC",
  network: "Service Jaringan",
  printer: "Service Printer",
  panggil: "Service Panggil",
  sparepart: "Sparepart",
};

export const DOC_SERVICE_LABELS = {
  ...SERVICE_LABELS,
  kursus: "Kursus & Pelatihan",
};

export function serviceLabel(slug) {
  return SERVICE_LABELS[slug] || slug || "Lainnya";
}
