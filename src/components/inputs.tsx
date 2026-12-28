"use client";
import { useId, useState } from "react";

interface NumberFieldProps {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  prefix?: string;
  suffix?: string;
  max?: number;
  step?: number;
  /** Shown when the field is empty and a sourced default is in use. */
  placeholder?: string;
  hint?: string;
  optional?: boolean;
}

/** Text input that formats thousands, keeps partial typing, and clamps on blur. */
export function NumberField({ label, value, onChange, prefix, suffix, max = 5_000_000, placeholder, hint, optional }: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === undefined ? "" : value.toLocaleString("en-US", { maximumFractionDigits: 2 }));
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <div className="relative">
        {prefix && <span aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-soft">{prefix}</span>}
        <input
          id={id} className="field" inputMode="decimal" autoComplete="off" placeholder={placeholder}
          style={{ paddingLeft: prefix ? "1.4rem" : undefined, paddingRight: suffix ? "3.2rem" : undefined }}
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={shown}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            const clean = text.replace(/[^0-9.]/g, "");
            if (clean === "") onChange(optional ? undefined : 0);
            else if (Number.isFinite(Number(clean))) onChange(Math.min(max, Number(clean)));
          }}
          onBlur={() => setDraft(null)}
        />
        {suffix && <span aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-soft">{suffix}</span>}
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-soft">{hint}</p>}
    </div>
  );
}

interface SelectFieldProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  hint?: string;
}

export function SelectField<T extends string | number>({ label, value, options, onChange, hint }: SelectFieldProps<T>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <select
        id={id} className="field" value={String(value)} aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(options.find(([v]) => String(v) === e.target.value)![0])}
      >
        {options.map(([v, text]) => <option key={v} value={String(v)}>{text}</option>)}
      </select>
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-soft">{hint}</p>}
    </div>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  display: string;
}

export function Slider({ label, value, min, max, step, onChange, display }: SliderProps) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <label htmlFor={id} className="font-medium">{label}</label>
        <output htmlFor={id} className="num whitespace-nowrap">{display}</output>
      </div>
      <input
        id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={display}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function CheckField({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium">
      <input type="checkbox" className="h-5 w-5 shrink-0 accent-ink" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <span className="block text-xs font-normal text-soft">{hint}</span>}</span>
    </label>
  );
}
