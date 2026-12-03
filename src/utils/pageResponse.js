function unavailable(req, res) {
  return res
    .status(503)
    .type("text/plain")
    .send("Giao diện đang được xây dựng.");
}

module.exports = { unavailable };
