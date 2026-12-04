import app from "./src/app.ts";
import config from "./src/config/config.ts";
import { connectDb } from "./src/config/db.ts";
import { startAdminConsumers } from "./src/messaging/admin.consumer.ts";

async function startServer() {
  await connectDb();
  await startAdminConsumers();

  app.listen(config.PORT, () => {
    console.log(`Admin server is running on http://localhost:${config.PORT}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start admin server:", error);
  process.exit(1);
});
