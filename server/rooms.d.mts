// Types for rooms.mjs (used by the unit tests).
export const MAX_PLAYERS: number;
export const MAX_MSG_BYTES: number;
export type Avatar = { outfit: string; colors: Record<string, string> };
export type PlayerState = { p: [number, number, number]; yaw: number; spd: number; v?: { kind: 'car' | 'boat' | 'air'; tier: number; q: [number, number, number, number] } };
export type Island = { purchased: string[]; rebirths: number };
export type Out = { to: string[]; msg: Record<string, any> };
export function cleanName(v: unknown): string;
export function cleanChat(v: unknown): string;
export function cleanAvatar(a: unknown): Avatar;
export function cleanState(s: unknown): PlayerState;
export function cleanIsland(i: unknown): Island;
export function makeCode(rand?: () => number): string;
export class Rooms {
  constructor(rand?: () => number);
  rooms: Map<string, { host: string; island: Island; players: Map<string, { name: string; avatar: Avatar }> }>;
  handle(id: string, msg: unknown): Out[];
  leave(id: string): Out[];
}
