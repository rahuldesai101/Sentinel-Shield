import { VIZ_POINTS } from "@/lib/audio-analysis";

/**
 * Dual-axis audio visualiser: the loudness envelope grows upward from the
 * centre axis, the spectral-anomaly track grows downward, and frames above the
 * anomaly threshold are marked on the axis itself.
 */
export function WaveformVisualizer({
  peaks,
  anomaly,
  duration,
  threshold = 0.5,
}: {
  peaks: number[];
  anomaly: number[];
  duration: number;
  threshold?: number;
}) {
  const W = 1000;
  const H = 260;
  const AXIS = H / 2;
  const n = Math.max(peaks.length, anomaly.length, 1);
  const step = W / n;
  const barW = Math.max(1, step * 0.7);

  const markers: number[] = [];
  let inRun = false;
  anomaly.forEach((a, i) => {
    if (a >= threshold && !inRun) { markers.push(i); inRun = true; }
    else if (a < threshold) inRun = false;
  });

  const ticks = 6;

  return (
    <div className="panel min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h4 className="panel-label text-muted-foreground">Spectrographic timeline</h4>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-muted-foreground">
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[var(--neon)]" /> Amplitude</span>
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[var(--violet)]" /> Spectral anomaly</span>
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[var(--destructive)]" /> Artefact marker</span>
        </div>
      </div>

      <div className="w-full overflow-hidden p-3 sm:p-4">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-48 w-full sm:h-60" role="img" aria-label="Audio waveform with spectral anomaly track">
          <line x1="0" y1={AXIS} x2={W} y2={AXIS} stroke="color-mix(in oklab, white 22%, transparent)" strokeWidth="1" />
          {Array.from({ length: ticks + 1 }, (_, i) => (
            <line key={i} x1={(i * W) / ticks} y1="0" x2={(i * W) / ticks} y2={H} stroke="color-mix(in oklab, white 6%, transparent)" strokeWidth="1" />
          ))}

          {peaks.map((p, i) => {
            const h = Math.max(1, p * (AXIS - 8));
            return <rect key={`p${i}`} x={i * step} y={AXIS - h} width={barW} height={h} fill="var(--neon)" opacity={0.55 + p * 0.45} />;
          })}

          {anomaly.map((a, i) => {
            const h = Math.max(0.5, a * (AXIS - 8));
            const hot = a >= threshold;
            return (
              <rect
                key={`a${i}`}
                x={i * step}
                y={AXIS}
                width={barW}
                height={h}
                fill={hot ? "var(--destructive)" : "var(--violet)"}
                opacity={hot ? 0.9 : 0.35 + a * 0.4}
              />
            );
          })}

          {markers.map((i) => (
            <g key={`m${i}`}>
              <line x1={i * step} y1="0" x2={i * step} y2={H} stroke="var(--destructive)" strokeWidth="1" strokeDasharray="4 4" opacity="0.55" />
              <circle cx={i * step} cy={AXIS} r="3.5" fill="var(--destructive)" />
            </g>
          ))}
        </svg>

        <div className="mt-2 flex justify-between font-mono text-[0.6rem] text-muted-foreground">
          {Array.from({ length: ticks + 1 }, (_, i) => (
            <span key={i}>{((duration * i) / ticks).toFixed(1)}s</span>
          ))}
        </div>
        <p className="meta mt-2 text-muted-foreground">
          {markers.length} spectral artefact {markers.length === 1 ? "region" : "regions"} across {VIZ_POINTS} analysis frames.
        </p>
      </div>
    </div>
  );
}
