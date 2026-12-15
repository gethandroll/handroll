// Bars · What a browser can measure: round trips to Handroll's edge, upload and download throughput,
// and latency while the line is busy (bufferbloat).
import { median } from './analysis.js';

const id = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const round = (n) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10) / 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A path with an extension that no file has: a small 404 straight from the edge, never cached.
async function ping(timeout = 2000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  const start = performance.now();
  try {
    const res = await fetch(`/ping-${id()}.txt`, { cache: 'no-store', signal: ctrl.signal });
    await res.arrayBuffer();
    return performance.now() - start;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function idlePings(n, onProgress) {
  await ping(); // warm the connection
  const times = [];
  let lost = 0;
  for (let i = 0; i < n; i++) {
    const t = await ping();
    if (t == null) lost++;
    else times.push(t);
    onProgress?.((i + 1) / n);
    await sleep(60);
  }
  let jitter = null;
  if (times.length > 1) {
    const diffs = times.slice(1).map((t, i) => Math.abs(t - times[i]));
    jitter = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  }
  return { latency_ms: round(median(times)), jitter_ms: round(jitter), loss_pct: round((lost / n) * 100) };
}

// Pings while something else loads the line, until stop() is called.
function loadedPings() {
  const times = [];
  let on = true;
  const done = (async () => {
    await sleep(800); // let the load ramp up first
    while (on) {
      const t = await ping(3000);
      if (t != null && on) times.push(t);
      await sleep(150);
    }
  })();
  return async () => { on = false; await done; return round(median(times)); };
}

// Upload: POSTs of random bytes to a path that doesn't exist. The server reads the body and answers 404;
// POSTs are never cached, so this always crosses the wifi.
let payload;
function chunk() {
  if (!payload) {
    payload = new Uint8Array(512 * 1024);
    for (let i = 0; i < payload.length; i += 65536) crypto.getRandomValues(payload.subarray(i, i + 65536));
  }
  return payload;
}

async function upload(seconds, onProgress) {
  const start = performance.now();
  const end = start + seconds * 1000;
  let bytes = 0;
  const body = chunk();
  const tick = setInterval(() => onProgress?.(Math.min(1, (performance.now() - start) / (seconds * 1000))), 200);
  async function worker() {
    while (performance.now() < end) {
      const res = await fetch(`/up-${id()}.bin`, { method: 'POST', body, cache: 'no-store' });
      await res.arrayBuffer();
      if (performance.now() <= end + 1500) bytes += body.byteLength;
    }
  }
  let error = null;
  try { await Promise.all([worker(), worker(), worker()]); } catch (e) { error = e; }
  clearInterval(tick);
  onProgress?.(1);
  const secs = (performance.now() - start) / 1000;
  if (!bytes) return { mbps: null, note: `upload failed${error ? `: ${error.message}` : ''}` };
  return { mbps: round((bytes * 8) / secs / 1e6) };
}

// Download: probe.bin, fetched again and again by many requests at once for a fixed time, counting the bytes that
// arrive. Every file of this app is text that an agent can read in one answer, so the probe is small: about 48 kB of
// random base64. It is served as application/octet-stream, which is sent as it is, not compressed. Each request is made
// with `cache: 'no-store'`, so neither the browser's cache nor the installed app's service worker answers it: Handroll's
// worker leaves such a request to the network. A file that small needs many requests in flight to keep a fast link
// busy: at 300 Mbps and a 30 ms round trip about 1.1 MB is on its way at any moment, which is some 24 probes.
const IN_FLIGHT = 24;

async function download(seconds, onProgress) {
  const ctrl = new AbortController();
  const start = performance.now();
  const end = start + seconds * 1000;
  let bytes = 0;
  let firstByte = null;
  const tick = setInterval(() => onProgress?.(Math.min(1, (performance.now() - start) / (seconds * 1000))), 200);
  async function worker() {
    while (performance.now() < end) {
      const res = await fetch(`probe.bin?n=${id()}`, { cache: 'no-store', signal: ctrl.signal });
      if (!res.ok || !res.body) throw new Error(`status ${res.status}`);
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (firstByte == null) firstByte = performance.now();
        bytes += value.byteLength;
        if (performance.now() >= end) { ctrl.abort(); return; }
      }
    }
  }
  let error = null;
  try { await Promise.all(Array.from({ length: IN_FLIGHT }, () => worker())); } catch (e) { if (e.name !== 'AbortError') error = e; }
  ctrl.abort(); // a request that failed ends the others with it
  clearInterval(tick);
  onProgress?.(1);
  if (!bytes) return { mbps: null, note: `download failed${error ? `: ${error.message}` : ''}` };
  const secs = (performance.now() - (firstByte ?? start)) / 1000;
  return { mbps: round((bytes * 8) / secs / 1e6) };
}

export async function runTest(onStage) {
  onStage('Checking latency…', 0);
  const idle = await idlePings(15, (f) => onStage('Checking latency…', f * 0.2));

  onStage('Measuring upload…', 0.2);
  const stopUp = loadedPings();
  const up = await upload(6, (f) => onStage('Measuring upload…', 0.2 + f * 0.4));
  const loadedUp = await stopUp();

  onStage('Measuring download…', 0.6);
  const stopDown = loadedPings();
  const down = await download(5, (f) => onStage('Measuring download…', 0.6 + f * 0.4));
  const loadedDown = await stopDown();

  const loaded = [loadedUp, down.mbps != null ? loadedDown : null].filter(Number.isFinite);
  const out = { ...idle, up_mbps: up.mbps, down_mbps: down.mbps, loaded_latency_ms: loaded.length ? Math.max(...loaded) : null };
  const notes = [up.note, down.note].filter(Boolean);
  if (notes.length) out.notes = notes.join('; ');
  const c = navigator.connection || {};
  if (c.effectiveType) out.net_type = String(c.type && c.type !== 'unknown' ? c.type : c.effectiveType);
  if (Number.isFinite(c.downlink)) out.net_downlink = c.downlink;
  if (Number.isFinite(c.rtt)) out.net_rtt = c.rtt;
  return out;
}

export function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'Browser';
}
