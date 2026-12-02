export function formatBytes(bytes: number, forceUnit?: 'KB' | 'MB'): {
  kb: string;
  mb: string;
  best: string;
} {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  const kbNum = safe / 1024;
  const mbNum = safe / (1024 * 1024);
  const kb = `${kbNum.toFixed(kbNum >= 100 ? 0 : 1)} KB`;
  const mb = `${mbNum.toFixed(2)} MB`;
  if (forceUnit === 'KB') return { kb, mb, best: kb };
  if (forceUnit === 'MB') return { kb, mb, best: mb };
  const best = mbNum >= 1 ? mb : kb;
  return { kb, mb, best };
}

export function formatDualSize(bytes: number): string {
  const { kb, mb } = formatBytes(bytes);
  return `${kb} (${mb})`;
}

export function formatSavings(originalBytes: number, outputBytes: number): {
  savedBytes: number;
  savedPercent: number;
  label: string;
} {
  if (originalBytes <= 0) {
    return { savedBytes: 0, savedPercent: 0, label: '0%' };
  }
  const diff = originalBytes - outputBytes;
  const pct = Number(((diff / originalBytes) * 100).toFixed(1));
  if (diff >= 0) {
    return { savedBytes: diff, savedPercent: pct, label: `${pct}% saved` };
  }
  return {
    savedBytes: 0,
    savedPercent: pct,
    label: `+${Math.abs(pct).toFixed(1)}% larger`,
  };
}

export function formatDateTime(ts: unknown): string {
  if (!ts) return 'Just now';
  let date: Date | null = null;
  if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (typeof ts === 'number') {
    date = new Date(ts);
  }
  if (!date || Number.isNaN(date.getTime())) return 'Just now';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function stripExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
}
