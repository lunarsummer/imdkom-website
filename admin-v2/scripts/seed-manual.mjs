process.env.FIRESTORE_EMULATOR_HOST ||= "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= "127.0.0.1:9099";
process.env.GCLOUD_PROJECT ||= "imdkomyk-9695a";

const { seedEmulator } = await import("./seed-emulator.mjs");

try {
  const summary = await seedEmulator();
  console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  console.error(error.message || error);
  process.exit(1);
}
