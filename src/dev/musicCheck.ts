// Dev-only (?musiccheck): render 20 s of the soundtrack offline and log its levels (catches clipping
// or a mix that's far too quiet without having to listen).
import { Music } from '../audio/Music';

export async function musicCheck() {
  const sr = 44100, secs = 20;
  const ctx = new OfflineAudioContext(2, sr * secs, sr);
  const m = new Music(ctx, ctx.destination);
  m.prerender(secs - 0.5);
  const buf = await ctx.startRendering();
  let peak = 0, sum = 0, nan = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) { const v = d[i]; if (!Number.isFinite(v)) nan++; else { peak = Math.max(peak, Math.abs(v)); sum += v * v; } }
  }
  const rms = Math.sqrt(sum / (buf.length * buf.numberOfChannels));
  const db = (x: number) => (20 * Math.log10(Math.max(x, 1e-9))).toFixed(1);
  console.log(`MUSICCHECK peak ${peak.toFixed(3)} (${db(peak)} dBFS) rms ${rms.toFixed(4)} (${db(rms)} dBFS) nan ${nan}`);
}
