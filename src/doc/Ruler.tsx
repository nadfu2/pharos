import { PX_PER_CM } from './pageSetup';

/** Horizontal ruler with draggable left and right margin markers (values in cm). */
export default function Ruler({ width, left, right, zoom, onChange }: { width: number; left: number; right: number; zoom: number; onChange: (l: number, r: number) => void }) {
  const W = width * PX_PER_CM;
  const drag = (side: 'l' | 'r') => (e: React.PointerEvent) => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, l0 = left, r0 = right;
    const move = (ev: PointerEvent) => {
      const d = (ev.clientX - x0) / zoom / PX_PER_CM;
      const snap = (v: number) => Math.round(v * 20) / 20;
      if (side === 'l') onChange(Math.min(Math.max(0, snap(l0 + d)), width - r0 - 3), r0);
      else onChange(l0, Math.min(Math.max(0, snap(r0 - d)), width - l0 - 3));
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const key = (side: 'l' | 'r') => (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 0.1 : e.key === 'ArrowLeft' ? -0.1 : 0; if (!d) return; e.preventDefault();
    if (side === 'l') onChange(Math.min(Math.max(0, Math.round((left + d) * 100) / 100), width - right - 3), right);
    else onChange(left, Math.min(Math.max(0, Math.round((right - d) * 100) / 100), width - left - 3));
  };
  const ticks = Array.from({ length: Math.floor(width) + 1 }, (_, i) => i);
  return (
    <div className="ruler" style={{ width: W }} aria-label="Ruler">
      <div className="ruler-dead" style={{ left: 0, width: left * PX_PER_CM }} />
      <div className="ruler-dead" style={{ right: 0, width: right * PX_PER_CM }} />
      {ticks.map(i => <span key={i} className="tick" style={{ left: i * PX_PER_CM }}>{i > 0 && i < width ? <em>{i}</em> : null}</span>)}
      <div className="rmark" role="slider" tabIndex={0} aria-label="Left margin" aria-valuemin={0} aria-valuemax={width - right - 3} aria-valuenow={left} aria-valuetext={`${left} centimetres`}
        style={{ left: left * PX_PER_CM - 7 }} onPointerDown={drag('l')} onKeyDown={key('l')} title={`Left margin ${left} cm`} />
      <div className="rmark" role="slider" tabIndex={0} aria-label="Right margin" aria-valuemin={0} aria-valuemax={width - left - 3} aria-valuenow={right} aria-valuetext={`${right} centimetres`}
        style={{ left: W - right * PX_PER_CM - 7 }} onPointerDown={drag('r')} onKeyDown={key('r')} title={`Right margin ${right} cm`} />
    </div>
  );
}
