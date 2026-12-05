import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ADMIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = path.resolve(ADMIN_ROOT, "..");
const CONFIG = path.join(REPO_ROOT, "firebase.json");

function resolveJavaHome() {
  if (process.env.JAVA_HOME && existsSync(process.env.JAVA_HOME)) return process.env.JAVA_HOME;
  const roots = [
    "C:\\Program Files\\Eclipse Adoptium",
    "C:\\Program Files\\Microsoft",
    "C:\\Program Files\\Java",
  ];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const hit = readdirSync(root).find((name) => /jdk|jre|java/i.test(name));
    if (hit) return path.join(root, hit);
  }
  return null;
}

const javaHome = resolveJavaHome();
if (!javaHome) {
  console.error(
    "Java tidak ditemukan. Firestore emulator membutuhkan JDK 11+. Install OpenJDK lalu set JAVA_HOME."
  );
  process.exit(1);
}

if (!existsSync(CONFIG)) {
  console.error(`firebase.json tidak ditemukan di ${CONFIG}`);
  process.exit(1);
}

const env = {
  ...process.env,
  JAVA_HOME: javaHome,
  PATH: `${path.join(javaHome, "bin")};${process.env.PATH || ""}`,
  CI: "1",
};

const firebaseBin = path.join(ADMIN_ROOT, "node_modules", "firebase-tools", "lib", "bin", "firebase.js");
const e2eScript = path.join(ADMIN_ROOT, "scripts", "e2e-emulator.mjs");
const args = [
  firebaseBin,
  "--config",
  CONFIG,
  "emulators:exec",
  "--only",
  "auth,firestore",
  "--project",
  "imdkomyk-9695a",
  `node "${e2eScript}"`,
];

console.log(`JAVA_HOME=${javaHome}`);
console.log(`FIREBASE_CONFIG=${CONFIG}`);
console.log("Menjalankan Firebase emulators:exec (auth + firestore) + E2E...\n");

const child = spawn(process.execPath, args, { cwd: ADMIN_ROOT, env, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 1));
