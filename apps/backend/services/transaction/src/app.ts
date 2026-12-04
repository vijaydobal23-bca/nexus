import express from "express";
import cookieParser from "cookie-parser";
import transactionRouter from "./routes/transaction.routes.js";

const app = express();

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (_req, res) => {
  res.send("Transaction Service Running");
});

app.use("/api/transaction", transactionRouter);

export default app;
