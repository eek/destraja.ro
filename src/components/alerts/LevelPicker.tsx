'use client';

import { useId } from 'react';
import { ALERT_LEVELS, type AlertLevel } from '@/lib/alerts';
import { RiskDot } from '@/components/ui';

/** Cele trei niveluri ca butoane radio mari, cu punctele de risc pe care le include fiecare. */
export default function LevelPicker({ value, onChange, legend }: { value: AlertLevel; onChange: (level: AlertLevel) => void; legend: string }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-ink">{legend}</legend>
      <div className="mt-2 grid gap-2">
        {ALERT_LEVELS.map((l) => (
          <label
            key={l.value}
            className="flex cursor-pointer items-start gap-3 rounded-xl border border-line-strong bg-surface p-4 transition-colors hover:bg-sunken/60 has-[:checked]:border-brand has-[:checked]:bg-brand-soft/50 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
          >
            <input
              type="radio"
              name={name}
              value={l.value}
              checked={value === l.value}
              onChange={() => onChange(l.value)}
              className="mt-1 h-4 w-4 shrink-0 focus:outline-none"
            />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
                {l.label}
                <span className="inline-flex items-center gap-1" aria-hidden>
                  {l.risks.map((r) => (
                    <RiskDot key={r} level={r} />
                  ))}
                </span>
              </span>
              <span className="mt-0.5 block text-sm leading-6 text-body">{l.text}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Aceleași trei niveluri, compact: un control segmentat (butoane radio), cu descrierea nivelului ales dedesubt. Punctele de
 * risc apar de la 400px; sub atât, etichetele singure încap pe un rând.
 */
export function LevelSegments({ value, onChange }: { value: AlertLevel; onChange: (level: AlertLevel) => void }) {
  const name = useId();
  const chosen = ALERT_LEVELS.find((l) => l.value === value)!;
  return (
    <fieldset>
      <legend className="sr-only">Ce proiecte vrei să primești?</legend>
      <div className="flex rounded-lg bg-sunken p-1">
        {ALERT_LEVELS.map((l) => (
          <label
            key={l.value}
            className="flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-1.5 text-[12.5px] font-semibold text-muted transition-colors hover:text-ink has-[:checked]:bg-surface has-[:checked]:text-ink has-[:checked]:shadow-[0_1px_2px_rgb(0_0_0/0.08)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus"
          >
            <input type="radio" name={name} value={l.value} checked={value === l.value} onChange={() => onChange(l.value)} className="sr-only" />
            <span className="hidden items-center gap-0.5 min-[400px]:inline-flex" aria-hidden>
              {l.risks.map((r) => (
                <RiskDot key={r} level={r} className="h-1.5 w-1.5" />
              ))}
            </span>
            {l.short}
          </label>
        ))}
      </div>
      <p className="mt-1.5 hidden text-[13px] leading-5 text-muted sm:block">{chosen.text}</p>
    </fieldset>
  );
}
