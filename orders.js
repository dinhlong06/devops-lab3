const express = require("express");

const app = express();
const port = Number(process.env.PORT ?? 8002);

app.get("/orders", (_req, res) => {
  res.json([{ id: 101, productId: 1, quantity: 2, status: "pending" }]);
});

const server = app.listen(port, "0.0.0.0", () => {
  console.log("Orders listening on port " + server.address().port);
});
