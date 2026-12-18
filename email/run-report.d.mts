export type RunTodo = { key?: string; title: string; detail?: string; href?: string | null; cta?: string; lines?: { label: string; href?: string | null; text: string; note?: string }[] };
export type RunEmailKind = 'failed' | 'unfinished' | 'missing' | 'test';

export const ADMIN_REPORTS: string;
export function reportsTodo(count: number, bills?: string[]): RunTodo | null;
export function hhmm(ms: number): string;
export function duration(seconds: number): string;
export function shortDay(day: string): string;
export function longDay(day: string): string;
export function readFacts(raw: unknown): Record<string, unknown> | null;
export function dayChart(facts: Record<string, unknown>, endMs: number): string;
export function runEmail(p: {
  kind: RunEmailKind;
  day: string;
  facts?: unknown;
  summary?: string | null;
  problems?: string[];
  startedAt?: string | null;
  note?: string;
  now?: Date;
  live?: { reports?: { count: number; bills: string[] } };
}): { subject: string; html: string; text: string };
