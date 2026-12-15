// Pure functions: scoring, grades and findings. No DOM, no network.

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function median(xs) {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// 0–100 for one reading. Download weighs most; missing parts are left out.
export function score(r) {
  const parts = [];
  const logScale = (v, lo, hi) => clamp((Math.log10(Math.max(v, 0.1)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)), 0, 1) * 100;
  if (Number.isFinite(r.down_mbps)) parts.push([logScale(r.down_mbps, 5, 300), 25]);
  if (Number.isFinite(r.up_mbps)) parts.push([logScale(r.up_mbps, 3, 200), 20]);
  if (Number.isFinite(r.latency_ms)) parts.push([clamp(100 - (r.latency_ms - 50) * 0.5, 0, 100), 20]);
  if (Number.isFinite(r.jitter_ms)) parts.push([clamp(100 - (r.jitter_ms - 4) * 2, 0, 100), 15]);
  if (Number.isFinite(r.loss_pct)) parts.push([clamp(100 - r.loss_pct * 12, 0, 100), 10]);
  const bloat = bloatOf(r);
  if (bloat != null) parts.push([clamp(100 - (bloat - 30) * 0.37, 0, 100), 10]);
  if (!parts.length) return null;
  const w = parts.reduce((a, [, w]) => a + w, 0);
  return Math.round(parts.reduce((a, [v, w]) => a + v * w, 0) / w);
}

// How much latency rises when the line is busy.
export function bloatOf(r) {
  return Number.isFinite(r.loaded_latency_ms) && Number.isFinite(r.latency_ms) ? Math.max(0, r.loaded_latency_ms - r.latency_ms) : null;
}

export function grade(s) {
  if (!Number.isFinite(s)) return { word: 'Untested', tone: 'none' };
  if (s >= 80) return { word: 'Great', tone: 'great' };
  if (s >= 60) return { word: 'Good', tone: 'good' };
  if (s >= 40) return { word: 'Fair', tone: 'fair' };
  return { word: 'Poor', tone: 'poor' };
}

export const scoreOf = (rec) => (Number.isFinite(rec.data.score) ? rec.data.score : score(rec.data));
export const timeOf = (rec) => rec.created;

// Latest reading per room, optionally only within one setup.
export function latestByRoom(records, setup) {
  const map = new Map();
  for (const r of records) {
    if (setup && (r.data.setup || 'Current') !== setup) continue;
    const key = r.data.room;
    const prev = map.get(key);
    if (!prev || timeOf(r) > timeOf(prev)) map.set(key, r);
  }
  return map;
}

// The setups in the order they were first used, newest last.
export function setupsInOrder(records) {
  const first = new Map();
  for (const r of records) {
    const s = r.data.setup || 'Current';
    const t = timeOf(r);
    if (!first.has(s) || t < first.get(s)) first.set(s, t);
  }
  return [...first.entries()].sort((a, b) => a[1] - b[1]).map(([s]) => s);
}

// Findings for the current setup: what the numbers say, in plain words.
export function findings(records, setup) {
  const out = [];
  let latest = latestByRoom(records, setup);
  if (!latest.size) latest = latestByRoom(records);
  const rooms = [...latest.values()];
  if (!rooms.length) return out;

  if (rooms.length < 3) {
    out.push({ severity: 'tip', title: 'Test a few more rooms', body: 'Findings get sharper once you have at least three rooms, ideally the one next to the router and the one you suspect is worst.' });
  }

  const lat = rooms.map((r) => r.data.latency_ms).filter(Number.isFinite);
  const down = rooms.map((r) => r.data.down_mbps).filter(Number.isFinite);
  const bestLat = lat.length ? Math.min(...lat) : null;
  const bestDown = down.length ? Math.max(...down) : null;
  const up = rooms.map((r) => r.data.up_mbps).filter(Number.isFinite);
  const bestUp = up.length ? Math.max(...up) : null;
  const bloats = rooms.map((r) => bloatOf(r.data)).filter((b) => b != null);
  const best = rooms.reduce((a, b) => ((scoreOf(b) ?? -1) > (scoreOf(a) ?? -1) ? b : a));

  if (bestLat != null && bestLat > 150) {
    out.push({ severity: 'warn', title: 'Slow everywhere, even near the router', body: `Your best room still waits ${Math.round(bestLat)} ms. When every room is slow, the trouble is upstream of the wifi: restart the modem and router, then test with a laptop on a cable. If that is slow too, it is the ISP or the modem.` });
  }

  const jit = median(rooms.map((r) => r.data.jitter_ms));
  if (jit != null && jit > 25) {
    out.push({ severity: 'warn', title: 'Unsteady connection across the house', body: `Typical jitter is ${Math.round(jit)} ms. That is congestion: a crowded channel or something saturating the line. Move the router to a less busy channel, prefer 5 GHz, and check for big uploads (backups, cameras).` });
  }

  if (bloats.length && Math.min(...bloats) > 100) {
    out.push({ severity: 'fix', title: 'Lag jumps when the line is busy', body: `Even in your best room, latency rises by ${Math.round(Math.min(...bloats))} ms while uploading. That is bufferbloat in the router or modem, and it makes video calls and games stutter whenever someone uploads. Turn on SQM or Smart QoS in the router, set to about 90% of your plan's speeds.` });
  }

  for (const r of rooms) {
    const d = r.data;
    const why = [];
    if (Number.isFinite(d.loss_pct) && d.loss_pct >= 1) why.push(`${fmt(d.loss_pct)}% of pings lost`);
    if (bestLat != null && Number.isFinite(d.latency_ms) && d.latency_ms > Math.max(bestLat * 1.6, bestLat + 30)) why.push(`latency ${Math.round(d.latency_ms)} ms vs ${Math.round(bestLat)} ms in ${best.data.room}`);
    if (bestDown != null && Number.isFinite(d.down_mbps) && d.down_mbps < bestDown * 0.4) why.push(`${fmt(d.down_mbps)} Mbps vs ${fmt(bestDown)} Mbps at best`);
    if (bestUp != null && Number.isFinite(d.up_mbps) && d.up_mbps < bestUp * 0.4) why.push(`upload ${fmt(d.up_mbps)} Mbps vs ${fmt(bestUp)} Mbps at best`);
    const b = bloatOf(d);
    if (b != null && bloats.length > 1 && b > Math.max(80, Math.min(...bloats) * 2.5)) why.push(`latency jumps ${Math.round(b)} ms under load`);
    if (Number.isFinite(d.rssi_dbm) && d.rssi_dbm < -72) why.push(`signal ${d.rssi_dbm} dBm`);
    if (!why.length) continue;
    out.push({ severity: why.length > 1 ? 'fix' : 'warn', room: d.room, title: `${d.room} is a weak spot`, body: `${cap(why.join(', '))}. Try, in order: clear the path (the router out of cabinets, off the floor), then a mesh node or access point about halfway between the router and ${d.room}. A wired backhaul beats a wireless one.` });
  }

  // Before and after: compare each room's latest reading in the previous setup.
  const order = setupsInOrder(records);
  const cur = setup && order.includes(setup) ? setup : order[order.length - 1];
  const prevSetup = order[order.indexOf(cur) - 1];
  if (prevSetup) {
    const before = latestByRoom(records, prevSetup);
    const after = latestByRoom(records, cur);
    const lines = [];
    for (const [room, a] of after) {
      const b = before.get(room);
      if (!b) continue;
      const sa = scoreOf(a), sb = scoreOf(b);
      if (sa == null || sb == null) continue;
      lines.push({ room, delta: sa - sb, from: grade(sb).word, to: grade(sa).word });
    }
    if (lines.length) {
      const net = lines.reduce((a, l) => a + l.delta, 0) / lines.length;
      const verdict = net > 5 ? 'helped' : net < -5 ? 'made things worse' : 'made little difference';
      out.push({
        severity: net < -5 ? 'warn' : 'tip',
        title: `“${cur}” ${verdict}`,
        body: lines.map((l) => `${l.room}: ${l.from} → ${l.to} (${l.delta >= 0 ? '+' : ''}${Math.round(l.delta)})`).join('. ') + `. Compared with “${prevSetup}”.`,
      });
    }
  }
  return out;
}

const fmt = (n) => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10).toString();
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const playbook = [
  ['Put the router in the open', 'Central, high and out of cabinets. Walls of brick, tile, mirrors and fish tanks eat signal; a router on the floor behind a TV loses a lot.'],
  ['Restart, then update firmware', 'A restart clears a stuck router. Firmware updates often fix speed and stability bugs.'],
  ['Use 5 GHz (or 6 GHz) where you can', 'Faster and less crowded than 2.4 GHz, though it carries less far. Keep 2.4 GHz for far rooms and smart-home gear.'],
  ['Pick a quieter channel', 'Neighbours share your channels. On 2.4 GHz use 1, 6 or 11; on 5 GHz let the router choose, or pick a channel no one near you uses.'],
  ['Add mesh, wired if possible', 'For a true dead zone, a mesh node halfway between the router and the room. Running an Ethernet cable to it (wired backhaul) roughly doubles what it can deliver.'],
  ['Wire what doesn’t move', 'A TV, desktop or console on a cable frees air time for everything else.'],
  ['Find what hogs the line', 'Cloud backups, camera uploads and big downloads raise jitter for everyone. Turn on QoS or schedule them overnight.'],
  ['Turn on SQM or Smart QoS', 'If latency jumps when the line is busy (the “Under load” number), the router is queueing too much. SQM or Smart QoS fixes it; set the limits to about 90% of your plan’s speeds.'],
  ['Test the line itself', 'Run a test on a laptop plugged into the router. If it is slow too, the problem is the modem or ISP, not the wifi.'],
];
