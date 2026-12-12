const express = require("express");
const app = express();

const port = Number(process.env.PORT ?? 8000);
const catalogUrl = process.env.CATALOG_URL ?? "http://localhost:8001";
const ordersUrl = process.env.ORDERS_URL ?? "http://localhost:8002";

async function readJson(baseUrl, path) {
  const response = await fetch(new URL(path, baseUrl), {
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }
  return response.json();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

app.get("/", async (_req, res) => {
  try {
    const [products, orders] = await Promise.all([
      readJson(catalogUrl, "/products"),
      readJson(ordersUrl, "/orders"),
    ]);
    const productNames = new Map(products.map(product => [product.id, product.name]));
    const items = orders.map(order => {
      const name = productNames.get(order.productId) ?? `Product ${order.productId}`;
      return `<li>Order ${escapeHtml(order.id)}: ${escapeHtml(order.quantity)} × ${escapeHtml(name)} (${escapeHtml(order.status)})</li>`;
    }).join("");

    res.send(`<h1>Orders</h1><ul>${items}</ul><p><a href="/products">View products</a></p>`);
  } catch (error) {
    console.error("Could not load orders page:", error.message);
    res.status(502).send("Could not load products or orders.");
  }
});

app.get("/products", async (_req, res) => {
  try {
    const products = await readJson(catalogUrl, "/products");
    const items = products.map(product =>
      `<li>${escapeHtml(product.name)} (${escapeHtml(product.id)})</li>`
    ).join("");

    res.send(`<h1>Products</h1><ul>${items}</ul><p><a href="/">View orders</a></p>`);
  } catch (error) {
    console.error("Could not load products page:", error.message);
    res.status(502).send("Could not load products.");
  }
});

const server = app.listen(port, "0.0.0.0", () => {
  console.log("Frontend listening on port " + server.address().port);
});
