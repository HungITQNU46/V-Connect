require("dotenv").config();

const path = require("path");
const express = require("express");
const connectDatabase = require("./src/config/database");
const routes = require("./src/routes");
const errorMiddleware = require("./src/middleware/errorMiddleware");

const app = express();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "src", "views"));

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use("/uploads/images", express.static(path.join(__dirname, "uploads", "images")));
app.use(express.static(path.join(__dirname, "public")));

app.use("/", routes);
app.use(errorMiddleware.notFound);
app.use(errorMiddleware.handleError);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  try {
    await connectDatabase();
  } catch (error) {
    console.warn(`MongoDB chưa kết nối: ${error.message}`);
  }

  app.listen(PORT, () => {
    console.log(`V-Connect đang chạy tại http://localhost:${PORT}`);
  });
}

startServer();
