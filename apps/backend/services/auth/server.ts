import app from "./src/app.ts";
import { connectDb } from "./src/config/db.ts";

const PORT = 3000;
connectDb();
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});