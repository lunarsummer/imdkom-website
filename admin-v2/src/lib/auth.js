import {
  auth,
  db,
  doc,
  getDoc,
  signOut,
} from "./firebase.js";

export const DOMAIN_CONFIG = {
  public: "https://imdkomyogyakarta.netlify.app",
  admin: "https://admin.imdkomputer.id",
  tentor: "https://tentor.imdkomputer.id",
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
