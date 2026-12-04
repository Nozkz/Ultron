// Real PC telemetry for the panel's System page: CPU from os.cpus() deltas, RAM, the system drive, uptime, and an
// NVIDIA GPU through nvidia-smi when it's there. Anything that can't be measured is null with a reason, never 0.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';

let lastCpu = null;
function cpuPct() {
  const now = os.cpus().map((c) => c.times);
  if (!lastCpu) { lastCpu = now; return null; }
  let idle = 0, total = 0;
  now.forEach((t, i) => {
    const p = lastCpu[i] ?? t;
    const all = (x) => x.user + x.nice + x.sys + x.idle + x.irq;
    total += all(t) - all(p); idle += t.idle - p.idle;
  });
  lastCpu = now;
  return total > 0 ? Math.round((1 - idle / total) * 1000) / 10 : null;
}

let gpuCache = { at: 0, value: { available: false, reason: 'not checked yet' } }, gpuBusy = false;
function refreshGpu(run = execFile) {
  if (gpuBusy || Date.now() - gpuCache.at < 3000) return;
  gpuBusy = true;
  run('nvidia-smi', ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu', '--format=csv,noheader,nounits'],
    { timeout: 3000, windowsHide: true }, (err, out) => {
      gpuBusy = false;
      if (err || !String(out).trim()) { gpuCache = { at: Date.now(), value: { available: false, reason: err?.code === 'ENOENT' ? 'No NVIDIA driver tools found (nvidia-smi)' : 'nvidia-smi gave no data' } }; return; }
      const [name, util, used, total, temp] = String(out).trim().split('\n')[0].split(',').map((x) => x.trim());
      gpuCache = { at: Date.now(), value: { available: true, name, util: Number(util), vramUsed: Number(used), vramTotal: Number(total), temp: Number(temp) } };
    });
}

export async function telemetry({ run } = {}) {
  refreshGpu(run);
  let disk = null;
  try {
    const s = await fs.statfs(process.platform === 'win32' ? 'C:\\' : '/');
    const total = s.blocks * s.bsize, free = s.bavail * s.bsize;
    disk = { usedGb: Math.round((total - free) / 1e8) / 10, totalGb: Math.round(total / 1e8) / 10, pct: Math.round(((total - free) / total) * 1000) / 10 };
  } catch {}
  const tot = os.totalmem(), free = os.freemem();
  return {
    at: Date.now(),
    cpu: { pct: cpuPct(), threads: os.cpus().length, model: os.cpus()[0]?.model?.trim() ?? '' },
    ram: { usedGb: Math.round((tot - free) / 1e8) / 10, totalGb: Math.round(tot / 1e8) / 10, pct: Math.round(((tot - free) / tot) * 1000) / 10 },
    disk, gpu: gpuCache.value, uptimeS: Math.round(os.uptime()), appUptimeS: Math.round(process.uptime()),
  };
}
