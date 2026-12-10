const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

initializeApp({ projectId: "umuhuza-online" });

async function main() {
  const db = getFirestore();
  const collections = await db.listCollections();

  console.log("\n===== FIRESTORE EMULATOR COLLECTIONS =====");

  for (const collection of collections) {
    const snapshot = await collection.get();
    console.log(collection.id + ":", snapshot.size, "documents");
  }

  console.log("\nProject:", db.projectId || "umuhuza-online");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
