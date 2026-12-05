/**
 * Creates (or promotes) an admin account. The admin role is stored as "manager".
 *
 *   npx tsx scripts/create-admin.ts <email> <password> [name]
 *
 * Run from apps/backend/services/auth so its .env (AUTH_MONGO_URI) is loaded.
 * If the email exists, the user is promoted to manager, re-enabled, and the password is reset.
 */
import { connectDb, disconnectDb } from "../src/config/db.js";
import userModel from "../src/model/user.model.js";
import { UserRole, UserStatus } from "../src/types/user.types.js";

const [email, password, name = "Admin"] = process.argv.slice(2);

if (!email || !password) {
  console.error("Usage: npx tsx scripts/create-admin.ts <email> <password> [name]");
  process.exit(1);
}

async function main() {
await connectDb();
try {
  const existing = await userModel.findOne({ email: email.toLowerCase() });
  if (existing) {
    existing.role = UserRole.MANAGER;
    existing.status = UserStatus.ACTIVE;
    existing.password = password; // re-hashed by the pre-save hook
    await existing.save();
    console.log(`Promoted existing user ${existing.email} to admin (manager).`);
  } else {
    const user = await userModel.create({ name, email, password, role: UserRole.MANAGER });
    console.log(`Created admin ${user.email} (role: ${user.role}).`);
  }
} finally {
  await disconnectDb();
}
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
