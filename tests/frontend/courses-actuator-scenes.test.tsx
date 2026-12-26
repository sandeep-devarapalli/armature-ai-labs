import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import InteractiveDiagram from '../../course-app/interactive/InteractiveDiagram';
import { BRIDGE_STATES, measurements, scenes, smaState, stepperLag, validInteractive } from '../../course-app/interactive/registry.mjs';
import type { Block } from '../../course-app/types';

const content = (sceneId: string, value: number) => ({ sceneId, parameters: { value }, caption: 'c', svgCode: '<svg></svg>', description: 'd' });
const open = (sceneId: string, value: number) => {
  const view = render(<InteractiveDiagram block={{ id: 'b', type: 'interactive_diagram', content: content(sceneId, value) } as unknown as Block} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open interactive view' }));
  return view;
};

describe('Robot Actuators Module 14 scenes', () => {
  it('bridge: no state closes both switches on one side', () => {
    expect(BRIDGE_STATES.map(s => s.name)).toEqual(['Forward', 'Reverse', 'Brake', 'Coast']);
    BRIDGE_STATES.forEach(s => ['L', 'R'].forEach(side => expect(s.closed.filter(name => name.endsWith(side)).length).toBeLessThan(2)));
  });
  it('stepper: the shaft waits for two microsteps, then trails by 0.117 degrees', () => {
    expect(stepperLag(2).shaft).toBe(0); expect(stepperLag(2).pull).toBeLessThan(.06);
    expect(stepperLag(3).shaft).toBeGreaterThan(0); expect(stepperLag(3).pull).toBeCloseTo(.06, 6);
    expect(stepperLag(32).asked).toBeCloseTo(1.8, 9); expect(stepperLag(32).asked - stepperLag(32).shaft).toBeCloseTo(.1167, 3);
  });
  it('memory wire: one temperature, two lengths', () => {
    const heating = smaState(35), cooling = smaState(105);
    expect([heating.temperature, cooling.temperature]).toEqual([60, 60]);
    expect(heating.shortened).toBeLessThan(.2); expect(cooling.shortened).toBeGreaterThan(7.8);
  });
  it.each([['bridge-states', 0], ['stepper-microstep', 6], ['sma-loop', 0]])('%s opens, follows its slider and describes itself', (id, value) => {
    const { container } = open(id, value);
    const drawing = () => container.querySelector('.interactive-live > svg')!;
    const before = drawing().innerHTML;
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    expect(drawing().innerHTML).not.toBe(before);
    expect(drawing()).toHaveAttribute('aria-label', measurements(id, value + 1));
    expect(screen.getByRole('status')).toHaveTextContent(measurements(id, value + 1));
    fireEvent.change(screen.getByRole('slider'), { target: { value: String(scenes[id].max) } });
    expect(screen.getByRole('button', { name: 'Next step' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'View left' })).toBeNull();
  });
  it('accepts only values on each grid, and the server validator lists the same ranges', () => {
    expect(validInteractive(content('bridge-states', 4))).toBe(false); expect(validInteractive(content('sma-loop', 2.5))).toBe(false); expect(validInteractive(content('stepper-microstep', 32))).toBe(true);
    const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/202612260004_course_actuator_scenes.sql'), 'utf8');
    for (const id of ['bridge-states', 'stepper-microstep', 'sma-loop']) {
      const s = scenes[id], m = sql.match(new RegExp(`when '${id}' then low:=([\\d.]+); high:=([\\d.]+); increment:=([\\d.]+);`));
      expect(m, id).not.toBeNull(); expect([Number(m![1]), Number(m![2]), Number(m![3])]).toEqual([s.min, s.max, s.step]);
    }
  });
});
