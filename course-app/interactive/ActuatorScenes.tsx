// Flat drawings for Robot Actuators Module 14 (bridge states, microsteps, shape-memory wire). White ground in every theme, like the
// lesson figures, so the colours always read.
import type { ReactNode } from 'react';
import { BRIDGE_STATES, measurements, scenes, smaShare, smaState, STEPPER, stepperLag } from './registry.mjs';

const INK = '#334155', OFF = '#94A3B8', RED = '#DC2626', BLUE = '#1E40AF', DARK_RED = '#991B1B';
const bold = { fontWeight: 700 } as const;

function Bridge({ value }: { value: number }) {
  const state = BRIDGE_STATES[value], left = 170, right = 310, top = 52, low = 228, mid = 140;
  const line = state.flow ? RED : OFF, width = state.flow ? 4 : 2;
  const side = (name: string, x: number, y0: number, y1: number) => {
    const on = state.closed.includes(name), colour = on ? RED : OFF, q = (y0 + y1) / 2, w = on ? 4 : 2;
    return <g key={name} stroke={colour} strokeWidth={w} data-switch={name} data-closed={on}>
      <line x1={x} y1={y0} x2={x} y2={q - 16} /><line x1={x} y1={q + 16} x2={x} y2={y1} />
      {on ? <line x1={x} y1={q - 16} x2={x} y2={q + 16} strokeWidth="5" /> : <line x1={x} y1={q + 16} x2={x + (x === left ? -20 : 20)} y2={q - 12} strokeWidth="3" />}
      <circle cx={x} cy={q - 16} r="3.5" fill={colour} stroke="none" /><circle cx={x} cy={q + 16} r="3.5" fill={colour} stroke="none" />
    </g>;
  };
  return <g fontSize="13">
    <text x="240" y="30" textAnchor="middle" fontSize="16" style={bold}>{state.name}</text>
    <g stroke={INK} strokeWidth="2.4"><line x1="130" y1={top} x2="350" y2={top} /><line x1="130" y1={low} x2="350" y2={low} /></g>
    <text x="120" y={top + 5} textAnchor="end">+12 V</text><text x="120" y={low + 5} textAnchor="end">0 V</text>
    {side('TL', left, top, mid)}{side('TR', right, top, mid)}{side('BL', left, mid, low)}{side('BR', right, mid, low)}
    <line x1={left} y1={mid} x2={right} y2={mid} stroke={line} strokeWidth={width} />
    <circle cx="240" cy={mid} r="26" fill="#FEF3C7" stroke="#D97706" strokeWidth="2.4" /><text x="240" y={mid + 6} textAnchor="middle" fontSize="17" style={bold}>M</text>
    {state.flow === 'right' ? <path d="M214,140l-13,-7v14z" fill={RED} /> : state.flow === 'left' ? <path d="M266,140l13,-7v14z" fill={RED} /> : null}
    <text x="240" y="264" textAnchor="middle">{['battery current', 'battery current', 'the motor is its own load', 'nothing is connected'][value]}</text>
  </g>;
}

function Microstep({ value }: { value: number }) {
  const { asked, shaft, pull } = stepperLag(value), cx = 150, cy = 196, unit = STEPPER.step / STEPPER.micro;
  const at = (degrees: number, r: number) => { const a = (90 - degrees * 32) * Math.PI / 180; return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
  const [ax, ay] = at(asked, 128), [sx, sy] = at(shaft, 112);
  return <g fontSize="12">
    {Array.from({ length: 9 }, (_, i) => i * 4).map(i => { const a = at(i * unit, 136), b = at(i * unit, i % 16 ? 142 : 148), c = at(i * unit, 160);
      return <g key={i}><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={INK} strokeWidth="1.6" />{i % 8 ? null : <text x={c[0]} y={c[1] + 4} textAnchor="middle">{i}</text>}</g>; })}
    <circle cx={cx} cy={cy} r="24" fill="#E2E8F0" stroke={INK} strokeWidth="2" />
    <line x1={cx} y1={cy} x2={ax} y2={ay} stroke="#2563EB" strokeWidth="2.6" strokeDasharray="6 4" /><line x1={cx} y1={cy} x2={sx} y2={sy} stroke={RED} strokeWidth="5" strokeLinecap="round" />
    <circle cx={cx} cy={cy} r="5" fill={INK} /><text x={cx} y="248" textAnchor="middle">angle drawn 32 times too large</text>
    <text x="326" y="72" fill={BLUE} style={bold}>asked for</text><text x="326" y="91" fontSize="15">{asked.toFixed(3)}°</text>
    <text x="326" y="120" fill={DARK_RED} style={bold}>shaft</text><text x="326" y="139" fontSize="15">{shaft.toFixed(3)}°</text>
    <text x="326" y="172" style={bold}>pull on the shaft</text>
    <rect x="326" y="180" width="120" height="14" rx="3" fill="#F1F5F9" stroke="#64748B" /><rect x="326" y="180" width={pull / STEPPER.friction * 120} height="14" rx="3" fill={shaft > 0 ? '#059669' : '#D97706'} />
    <text x="326" y="212">{pull.toFixed(3)} of 0.060 N·m</text>
  </g>;
}

const px = (t: number) => 150 + (t - 25) / 70 * 290, py = (share: number) => 216 - share * 145;
const loop = (heating: boolean) => Array.from({ length: 101 }, (_, i) => 25 + i * .7).map((t, i) => `${i ? 'L' : 'M'}${px(t).toFixed(1)},${py(smaShare(t, heating)).toFixed(1)}`).join('');
function MemoryWire({ value }: { value: number }) {
  const w = smaState(value), length = 100 - 46 * w.share, end = 46 + length, hot = (w.temperature - 25) / 70;
  const wire = `rgb(${Math.round(71 + hot * 158)},${Math.round(85 - hot * 51)},${Math.round(105 - hot * 76)})`;
  return <g fontSize="12">
    <g stroke={INK} strokeWidth="3"><line x1="36" y1="46" x2="96" y2="46" /><line x1="36" y1="216" x2="96" y2="216" /></g>
    <line x1="66" y1="46" x2="66" y2={end} stroke={wire} strokeWidth="3" />
    <path d={`M66,${end}${Array.from({ length: 9 }, (_, i) => `L${66 + (i % 2 ? 7 : -7)},${(end + (i + 1) * (216 - end) / 10).toFixed(1)}`).join('')}L66,216`} fill="none" stroke="#64748B" strokeWidth="1.6" /><circle cx="66" cy={end} r="4" fill={INK} />
    <text x="66" y="36" textAnchor="middle" style={bold}>wire</text><text x="66" y="235" textAnchor="middle">return spring</text>
    <path d="M150,216H448M150,216V52" stroke={INK} strokeWidth="1.4" fill="none" />
    {[30, 45, 60, 75, 90].map(t => <text key={t} x={px(t)} y="233" textAnchor="middle">{t}</text>)}{[0, 4, 8].map(mm => <text key={mm} x="142" y={py(mm / 8) + 4} textAnchor="end">{mm}</text>)}
    <text x="448" y="254" textAnchor="end">wire temperature (°C)</text><text x="126" y="40">shortened by (mm)</text>
    <path d={loop(true)} fill="none" stroke="#FCA5A5" strokeWidth="2.6" /><path d={loop(false)} fill="none" stroke="#93C5FD" strokeWidth="2.6" />
    <text x={px(78)} y="150" fill={DARK_RED} style={bold}>heating</text><text x={px(43)} y="140" textAnchor="end" fill={BLUE} style={bold}>cooling</text>
    <circle cx={px(w.temperature)} cy={py(w.share)} r="6.5" fill={w.heating ? DARK_RED : BLUE} />
  </g>;
}

const drawings: Record<string, (props: { value: number }) => ReactNode> = { 'bridge-states': Bridge, 'stepper-microstep': Microstep, 'sma-loop': MemoryWire };
export function ActuatorScene({ id, value }: { id: string; value: number }) {
  const Drawing = drawings[id];
  return <svg viewBox="0 0 480 280" role="img" aria-label={measurements(id, value)}><title>{scenes[id].title}</title><rect width="480" height="280" rx="6" fill="#FFFFFF" /><g fill={INK}><Drawing value={value} /></g></svg>;
}
