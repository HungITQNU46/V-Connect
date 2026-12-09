const mongoose = require("mongoose");

async function connectDatabase() {
  const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/v-connect";

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log("Đã kết nối MongoDB");
}

module.exports = connectDatabase;
