/**
 * Database Replication Node (Express/Node.js)
 *
 * Satu binary ini bisa berjalan sebagai:
 *   - master      : menerima write, mereplikasi ke slave(s)
 *   - slave       : read-only, menerima replikasi dari master
 *   - master (MM) : menerima write, mereplikasi ke master lain (Master-Master)
 *
 * REPL_MODE=sync  → master menunggu ACK dari semua replika sebelum balas client
 * REPL_MODE=async → master langsung balas client, replikasi di background
 *
 * ENV VARS
 *   NODE_ID       : identitas unik node (cth: "ms-async-master")
 *   ROLE          : "master" | "slave"
 *   REPL_MODE     : "sync" | "async"
 *   REPL_DELAY_MS : delay buatan (ms) sebelum kirim replikasi (simulasikan lag jaringan)
 *   REPLICAS      : comma-separated host:port tujuan replikasi
 *   TOPOLOGY      : "ms-async" | "ms-sync" | "mm-async" | "mm-sync"
 */

const express = require("express");
const app = express();
app.use(express.json());

const NODE_ID       = process.env.NODE_ID       || "node";
const ROLE          = process.env.ROLE          || "master";      // master | slave
const REPL_MODE     = process.env.REPL_MODE     || "async";       // sync | async
const REPL_DELAY_MS = parseInt(process.env.REPL_DELAY_MS || "0"); // ms buatan
const TOPOLOGY      = process.env.TOPOLOGY      || "ms-async";
const REPLICAS      = (process.env.REPLICAS || "").split(",").filter(Boolean);
const PORT          = parseInt(process.env.PORT  || "5000");

// ── State ──────────────────────────────────────────────────────────────────
const store = new Map();   // key → { value, version, ts, source }
const writeLog = [];       // log 30 operasi terakhir
const conflicts = [];      // konflik Master-Master
let totalWrites   = 0;
let totalRepl     = 0;     // berhasil tereplika
let totalReplFail = 0;
let avgReplLagMs  = null;  // rata-rata lag masuk (slave)
const lagSamples  = [];

function addLog(entry) {
  writeLog.unshift({ ...entry, ts: Date.now() });
  if (writeLog.length > 30) writeLog.pop();
}

// ── HTTP helper ────────────────────────────────────────────────────────────
async function httpPost(url, body, timeoutMs = 2000) {
  const ctrl = new AbortController();
  const tid  = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(tid);
  }
}

// ── Replication ────────────────────────────────────────────────────────────
async function replicateToOne(replica, key, value, version, masterTs, from) {
  try {
    const { ok } = await httpPost(`http://${replica}/internal/replicate`, {
      key, value, version, master_ts: masterTs, from: NODE_ID,
    });
    return ok;
  } catch { return false; }
}

async function replicateAll(key, value, version, masterTs, skipPeer = null) {
  const targets = REPLICAS.filter(r => r !== skipPeer);

  const replicate = async (replica) => {
    // Delay buatan untuk simulasikan network lag di mode async
    if (REPL_DELAY_MS > 0) await new Promise(r => setTimeout(r, REPL_DELAY_MS));
    return replicateToOne(replica, key, value, version, masterTs, NODE_ID);
  };

  if (REPL_MODE === "sync") {
    // SYNC: tunggu semua replika sebelum return
    const results = await Promise.all(targets.map(r => replicate(r)));
    const failed  = targets.filter((_, i) => !results[i]);
    return { acked: targets.filter((_, i) => results[i]), failed };
  } else {
    // ASYNC: fire-and-forget, replikasi di background
    Promise.all(targets.map(r => replicate(r).then(ok => {
      if (ok) totalRepl++; else totalReplFail++;
    })));
    return { acked: [], failed: [], async: true };
  }
}

// ── Internal: terima replikasi dari node lain ──────────────────────────────
app.post("/internal/replicate", (req, res) => {
  const { key, value, version, master_ts, from } = req.body;
  const current = store.get(key);

  // Master-Master: deteksi konflik (versi sama tapi value berbeda)
  if (current && current.version === version && current.value !== value) {
    const conflict = {
      key, version,
      local: { value: current.value, source: current.source, ts: current.ts },
      incoming: { value, source: from, ts: master_ts },
      resolved_to: master_ts > current.ts ? value : current.value,
      detected_at: Date.now(),
    };
    conflicts.unshift(conflict);
    if (conflicts.length > 20) conflicts.pop();
    // Resolusi: last-write-wins berdasarkan timestamp master
    if (master_ts > current.ts) {
      store.set(key, { value, version, ts: master_ts, source: from });
    }
    return res.json({ ok: true, conflict: true });
  }

  // Last-write-wins berdasarkan version
  if (!current || version > current.version) {
    store.set(key, { value, version, ts: master_ts, source: from });

    // Hitung lag (slave) → selisih waktu master tulis vs slave terima
    const lagMs = Date.now() - master_ts;
    lagSamples.push(lagMs);
    if (lagSamples.length > 50) lagSamples.shift();
    avgReplLagMs = Math.round(lagSamples.reduce((a, b) => a + b, 0) / lagSamples.length);
  }

  // Master-Master: teruskan replikasi ke master lain (hindari loop dengan skipPeer)
  if (TOPOLOGY === "mm-async" || TOPOLOGY === "mm-sync") {
    replicateAll(key, value, version, master_ts, from);
  }

  return res.json({ ok: true });
});

// ── Write ──────────────────────────────────────────────────────────────────
app.put("/db/:key", async (req, res) => {
  const key   = req.params.key;
  const value = req.body?.value;

  // Slave menolak write
  if (ROLE === "slave") {
    return res.status(405).json({
      ok: false,
      error: "READ_ONLY",
      message: `Node '${NODE_ID}' adalah slave (read-only). Kirim write ke master.`,
    });
  }

  const current    = store.get(key);
  const newVersion = (current?.version || 0) + 1;
  const masterTs   = Date.now();

  if (REPL_MODE === "sync") {
    // SYNC: replikasi dulu, baru simpan jika semua berhasil
    const { acked, failed } = await replicateAll(key, value, newVersion, masterTs);

    if (failed.length > 0 && TOPOLOGY !== "mm-sync") {
      // Master-Slave Sync: tolak write jika ada slave yang tidak ack
      addLog({ op: "PUT", key, value, version: newVersion, status: "REJECTED", failed });
      return res.status(503).json({
        ok: false,
        error: "REPLICA_UNAVAILABLE",
        message: `Write DITOLAK (sync): slave [${failed.join(", ")}] tidak merespons. Konsistensi dijaga.`,
        failed,
      });
    }

    // Semua ack → simpan di master
    store.set(key, { value, version: newVersion, ts: masterTs, source: NODE_ID });
    totalWrites++;
    addLog({ op: "PUT", key, value, version: newVersion, status: "OK_SYNC", acked });

    return res.json({
      ok: true, mode: "SYNC", key, value,
      version: newVersion, acked_by: [NODE_ID, ...acked],
    });

  } else {
    // ASYNC: simpan lokal, langsung balas, replikasi di background
    store.set(key, { value, version: newVersion, ts: masterTs, source: NODE_ID });
    totalWrites++;
    addLog({ op: "PUT", key, value, version: newVersion, status: "OK_ASYNC" });

    // Fire-and-forget replikasi
    replicateAll(key, value, newVersion, masterTs).then(({ acked, failed }) => {
      totalRepl += acked.length;
      totalReplFail += failed.length;
    });

    return res.json({
      ok: true, mode: "ASYNC", key, value,
      version: newVersion, note: "Write diterima, replikasi berjalan di background.",
    });
  }
});

// ── Read ───────────────────────────────────────────────────────────────────
app.get("/db/:key", (req, res) => {
  const entry = store.get(req.params.key);
  if (!entry) return res.status(404).json({ ok: false, error: "NOT_FOUND" });
  res.json({ ok: true, node_id: NODE_ID, role: ROLE, ...entry, key: req.params.key });
});

app.get("/db", (req, res) => {
  const data = {};
  for (const [k, v] of store) data[k] = v;
  res.json({ node_id: NODE_ID, role: ROLE, repl_mode: REPL_MODE, topology: TOPOLOGY, data });
});

// ── Status & metrics ───────────────────────────────────────────────────────
app.get("/health", (req, res) => {
  res.json({
    node_id: NODE_ID, role: ROLE, topology: TOPOLOGY,
    repl_mode: REPL_MODE, repl_delay_ms: REPL_DELAY_MS,
    replicas: REPLICAS, status: "up",
    metrics: {
      total_writes: totalWrites,
      total_repl_ok: totalRepl,
      total_repl_fail: totalReplFail,
      avg_repl_lag_ms: avgReplLagMs,
      store_size: store.size,
      conflicts: conflicts.length,
    },
  });
});

app.get("/log",       (req, res) => res.json({ node_id: NODE_ID, log: writeLog }));
app.get("/conflicts", (req, res) => res.json({ node_id: NODE_ID, conflicts }));

app.listen(PORT, "0.0.0.0", () => {
  console.log(`[${NODE_ID}] ${ROLE.toUpperCase()} | ${TOPOLOGY} | ${REPL_MODE} | port ${PORT}`);
});
