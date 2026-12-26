export interface SceneSpec { title: string; label: string; min: number; max: number; step: number; initial: number; unit: string; kind: string; description: string }
export const scenes: Record<string, SceneSpec>;
export function validInteractive(content: unknown): boolean;
export function measurements(id: string, value: number): string;
export function srmFiring(deg: number): { phase: number; gap: number };
export function bldcSixStep(deg: number): { sector: number; code: string; plus: string; minus: string; field: number; north: number; lead: number };
export declare const WORM_LEAD_DEG: number;
export declare function wormLock(mu: number): { lead: number; friction: number; forward: number; backward: number; locked: boolean };
export declare function diffTurn(radius: number, track?: number, wheel?: number, speed?: number): { inner: number; outer: number; carrier: number; spider: number };
export declare const RV: { z1: number; z2: number; pins: number; ratio: number };
export declare function rvAngles(input: number): { output: number; crank: number; eccentric: number };
export declare const BRIDGE_STATES: { name: string; closed: string[]; flow: string; text: string }[];
export declare const STEPPER: { holding: number; friction: number; step: number; micro: number; teeth: number };
export declare function stepperLag(sent: number): { asked: number; shaft: number; pull: number; most: number };
export declare function smaShare(temperature: number, heating: boolean): number;
export declare function smaState(value: number): { heating: boolean; temperature: number; share: number; shortened: number };
