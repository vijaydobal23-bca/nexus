import app from "./src/app.ts";

const PORT = 3000;

app.listen(PORT, () => {
  console.log(`Gateway server listening on port ${PORT}`);
});
