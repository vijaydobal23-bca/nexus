import app from "./src/app.ts";

const PORT = Number(process.env.PORT) || 3003;

app.listen(PORT, () => {
  console.log(`Transaction server is running on http://localhost:${PORT}`);
});
