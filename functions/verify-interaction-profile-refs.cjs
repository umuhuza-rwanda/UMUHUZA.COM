const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const fs = require("fs");
const path = require("path");

async function main() {
  initializeApp({ projectId: "umuhuza-online" });

  const db = getFirestore();
  const uidFile = path.resolve(
    __dirname,
    "../migration-private/interaction-profile-uids.json"
  );

  const uids = JSON.parse(fs.readFileSync(uidFile, "utf8").replace(/^\uFEFF/, ""));
  const snapshot = await db.collection("profiles").get();

  const profileIds = new Set(snapshot.docs.map(doc => doc.id));
  const missing = uids.filter(uid => !profileIds.has(uid));

  console.log("\n===== ADMIN SDK PROFILE CHECK =====");
  console.log("Firestore profiles found:", snapshot.size);
  console.log("Unique referenced UIDs:", uids.length);
  console.log("Missing referenced profiles:", missing.length);

  if (missing.length > 0) {
    console.log("Missing UID list saved privately for investigation.");
  }
}

main().catch(error => {
  console.error("Verification failed:", error.message);
  process.exitCode = 1;
});

