import app from "./src/app.ts";
import config from "./src/config/config.ts";
import { connectDb } from "./src/config/db.ts";

connectDb();

app.listen(config.PORT, () => {
  console.log(`Transaction server is running on http://localhost:${config.PORT}`);
});
