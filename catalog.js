const express = require("express");
const { Counter, Histogram, register } = require("@prometheus-io/client");

const app = express();
const port = Number(process.env.PORT ?? 8001);

register.setDefaultLabels({ app: "catalog" });

const requests = new Counter({
  name: "http_requests_total",
  help: "Total product requests",
  labelNames: ["status"],
});

const duration = new Histogram({
  name: "http_request_duration_seconds",
  help: "Product request duration in seconds",
});

app.get("/products", (req, res) => {
  const stopTimer = duration.startTimer();

  res.once("finish", () => {
    requests.labels(String(res.statusCode)).inc();
    stopTimer();
  });

  if (req.query.fail === "1") {
    return res.status(503).json({ error: "Simulated lab failure" });
  }

  res.json([{ id: 1, name: "Keyboard" }]);
});

app.get("/metrics", async (_req, res) => {
  res.set("Content-Type", register.contentType);
  res.send(await register.metrics());
});

const server = app.listen(port, "0.0.0.0", () => {
  console.log("Catalog listening on port " + server.address().port);
});
