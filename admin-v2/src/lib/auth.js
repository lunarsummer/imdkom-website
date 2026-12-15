import {
  auth,
  db,
  doc,
  getDoc,
  signOut,
} from "./firebase.js";

export const DOMAIN_CONFIG = {
  public: "https://imdkomputer.com",
  admin: "https://admin.imdkomputer.com",
  tentor: "https://tentor.imdkomputer.com",
};

export async function getUserProfile(uid) {
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (!snap.exists()) return null;
    return { uid, ...snap.data() };
  } catch (error) {
    console.error("Gagal mengambil profil:", error);
    return null;
  }
}

export async function logout() {
  await signOut(auth);
  window.location.hash = "#/login";
}
