import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ADMIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = path.resolve(ADMIN_ROOT, "..");
const CONFIG = path.join(REPO_ROOT, "firebase.json");

function resolveJavaHome() {
  if (process.env.JAVA_HOME && existsSync(process.env.JAVA_HOME)) return process.env.JAVA_HOME;
  for (const root of ["C:\\Program Files\\Eclipse Adoptium", "C:\\Program Files\\Microsoft", "C:\\Program Files\\Java"]) {
    if (!existsSync(root)) continue;
    const hit = readdirSync(root).find((name) => /jdk|jre|java/i.test(name));
    if (hit) return path.join(root, hit);
  }
  return null;
}

const javaHome = resolveJavaHome();
if (!javaHome) {
  console.error("Java tidak ditemukan. Install OpenJDK 11+ lalu set JAVA_HOME.");
  process.exit(1);
}

const env = {
  ...process.env,
  JAVA_HOME: javaHome,
  PATH: `${path.join(javaHome, "bin")};${process.env.PATH || ""}`,
};

console.log(`JAVA_HOME=${javaHome}`);
console.log("Emulator: Auth http://127.0.0.1:9099 · Firestore http://127.0.0.1:8080 · UI http://127.0.0.1:4000\n");

const firebaseBin = path.join(ADMIN_ROOT, "node_modules", "firebase-tools", "lib", "bin", "firebase.js");
const child = spawn(
  process.execPath,
  [firebaseBin, "--config", CONFIG, "emulators:start", "--only", "auth,firestore", "--project", "imdkomyk-9695a"],
  { cwd: ADMIN_ROOT, env, stdio: "inherit" }
);
child.on("exit", (code) => process.exit(code ?? 1));
