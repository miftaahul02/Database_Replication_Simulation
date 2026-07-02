const express = require("express");
const path    = require("path");
const app     = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Map semua node ke URL internal Docker
const NODES = {
  // Master-Slave Async
  "ms-async-master":  "http://ms-async-master:5000",
  "ms-async-slave1":  "http://ms-async-slave1:5000",
  "ms-async-slave2":  "http://ms-async-slave2:5000",
  // Master-Slave Sync
  "ms-sync-master":   "http://ms-sync-master:5000",
  "ms-sync-slave1":   "http://ms-sync-slave1:5000",
  "ms-sync-slave2":   "http://ms-sync-slave2:5000",
  // Master-Master Async
  "mm-async-m1":      "http://mm-async-m1:5000",
  "mm-async-m2":      "http://mm-async-m2:5000",
  // Master-Master Sync
  "mm-sync-m1":       "http://mm-sync-m1:5000",
  "mm-sync-m2":       "http://mm-sync-m2:5000",
};

async function proxy(nodeId, method, endpoint, body) {
  const base = NODES[nodeId];
  if (!base) throw new Error(`Node '${nodeId}' tidak ditemukan`);
  const ctrl = new AbortController();
  const tid  = setTimeout(() => ctrl.abort(), 2500);
  try {
    const opts = { method, headers: { "Content-Type": "application/json" }, signal: ctrl.signal };
    if (body) opts.body = JSON.stringify(body);
    const res  = await fetch(`${base}${endpoint}`, opts);
    return { status: res.status, data: await res.json() };
  } finally { clearTimeout(tid); }
}

// Ambil semua status sekaligus
app.get("/api/all-health", async (req, res) => {
  const result = {};
  await Promise.all(Object.keys(NODES).map(async id => {
    try {
      const { data } = await proxy(id, "GET", "/health");
      result[id] = { ...data, reachable: true };
    } catch {
      result[id] = { node_id: id, reachable: false, status: "down" };
    }
  }));
  res.json(result);
});

// Ambil semua data sekaligus
app.get("/api/all-data", async (req, res) => {
  const result = {};
  await Promise.all(Object.keys(NODES).map(async id => {
    try {
      const { data } = await proxy(id, "GET", "/db");
      result[id] = { ...data, reachable: true };
    } catch {
      result[id] = { node_id: id, reachable: false, data: {} };
    }
  }));
  res.json(result);
});

// Write ke node tertentu
app.put("/api/:nodeId/db/:key", async (req, res) => {
  const { nodeId, key } = req.params;
  try {
    const { status, data } = await proxy(nodeId, "PUT", `/db/${key}`, req.body);
    res.status(status).json(data);
  } catch (e) { res.status(503).json({ ok: false, error: e.message }); }
});

// Log per node
app.get("/api/:nodeId/log", async (req, res) => {
  try {
    const { data } = await proxy(req.params.nodeId, "GET", "/log");
    res.json(data);
  } catch (e) { res.status(503).json({ error: e.message }); }
});

// Konflik (Master-Master)
app.get("/api/:nodeId/conflicts", async (req, res) => {
  try {
    const { data } = await proxy(req.params.nodeId, "GET", "/conflicts");
    res.json(data);
  } catch (e) { res.status(503).json({ error: e.message }); }
});

app.listen(80, () => console.log("Dashboard DB Replication → port 80"));
