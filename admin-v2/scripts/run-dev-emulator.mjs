import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const viteBin = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");

async function check(url) {
  try {
    const res = await fetch(url);
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

const [authUp, fireUp] = await Promise.all([
  check("http://127.0.0.1:9099/"),
  check("http://127.0.0.1:8080/"),
]);
if (!authUp || !fireUp) {
  console.warn("Peringatan: emulator belum terdeteksi. Jalankan `npm run emulators` di terminal lain lebih dulu.\n");
}

console.log("Dev server (mode emulator) di http://127.0.0.1:5173\n");
const child = spawn(
  process.execPath,
  [viteBin, "--port", "5173", "--strictPort", "--host", "127.0.0.1"],
  { cwd: ROOT, env: { ...process.env, VITE_USE_EMULATOR: "true" }, stdio: "inherit" }
);
child.on("exit", (code) => process.exit(code ?? 0));
