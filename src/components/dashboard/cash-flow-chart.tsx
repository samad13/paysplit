"use client";

import { useState } from "react";
import { formatMoney, formatMoneyCompact } from "@/lib/money";

export type ChartMonth = { label: string; longLabel: string; walletsMinor: number; beneficiariesMinor: number };

const PLOT_HEIGHT = 298;
const ZERO_Y = 148; // the zero line sits in the middle of the plot
const BAR_MAX = 128; // pixels from the zero line to the top tick

/** Top of the axis: three equal steps of 1, 2, 2.5 or 5 × 10ⁿ naira, so every tick label is round. */
function axisMax(minor: number) {
  if (minor <= 0) return 3 * 1_000_00;
  const naira = minor / 3 / 100;
  const power = 10 ** Math.floor(Math.log10(naira));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= naira)! * power;
  return 3 * step * 100;
}

function change(current: number, previous: number) {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function Change({ value }: { value: number | null }) {
  if (value === null) return null;
  return (
    <span className={`text-[10px] font-medium ${value >= 0 ? "text-positive" : "text-negative"}`}>
      {value >= 0 ? "↑" : "↓"} {Math.abs(value)}%
    </span>
  );
}

/**
 * Monthly bars: money split into wallets above the zero line, money sent to
 * beneficiaries below it. Each month is a button; the selected one is solid
 * and shows its figures. Every value is also in the button's accessible name.
 */
export function CashFlowChart({ months }: { months: ChartMonth[] }) {
  const lastActive = months.findLastIndex((m) => m.walletsMinor > 0 || m.beneficiariesMinor > 0);
  const [selected, setSelected] = useState(lastActive === -1 ? months.length - 1 : lastActive);
  const max = axisMax(Math.max(...months.flatMap((m) => [m.walletsMinor, m.beneficiariesMinor])));
  const px = (minor: number) => Math.round((minor / max) * BAR_MAX);
  const ticks = [3, 2, 1, 0, -1, -2, -3].map((step) => (max * step) / 3);
  const empty = lastActive === -1;
  const current = months[selected];
  const previous = months[selected - 1];
  const tooltipLeft = selected < months.length - 2;

  return (
    <div className="flex gap-4">
      <div aria-hidden className="relative h-[298px] w-11 shrink-0 text-right text-[11px] text-muted">
        {ticks.map((tick) => (
          <span key={tick} className="absolute inset-x-0 whitespace-nowrap" style={{ top: ZERO_Y - (tick / max) * BAR_MAX - 7 }}>
            {formatMoneyCompact(tick)}
          </span>
        ))}
      </div>

      <div className="min-w-0 flex-1">
        <div className="relative h-[298px] border-b border-l border-line" style={{ height: PLOT_HEIGHT }}>
          {ticks.map((tick) => (
            <div
              key={tick}
              aria-hidden
              className={`absolute inset-x-0 border-t border-dashed ${tick === 0 ? "border-muted" : "border-line"}`}
              style={{ top: ZERO_Y - (tick / max) * BAR_MAX }}
            />
          ))}

          <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
            {months.map((month, index) => {
              const active = index === selected;
              const up = px(month.walletsMinor);
              const down = px(month.beneficiariesMinor);
              return (
                <button
                  key={month.label}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${month.longLabel}: ${formatMoney(month.walletsMinor)} to wallets, ${formatMoney(month.beneficiariesMinor)} to beneficiaries`}
                  onMouseEnter={() => setSelected(index)}
                  onFocus={() => setSelected(index)}
                  onClick={() => setSelected(index)}
                  className="relative h-full cursor-pointer border-r border-dashed border-line last:border-r-0 focus-visible:outline-offset-[-2px]"
                >
                  {up > 0 && (
                    <>
                      <span
                        className={`absolute inset-x-[10%] rounded-t-[20px] ${active ? "bg-brand-500" : "bg-linear-to-b from-brand-tint to-transparent"}`}
                        style={{ top: ZERO_Y - up, height: up }}
                      />
                      {!active && <span className="absolute inset-x-[10%] h-0.5 bg-brand-500" style={{ top: ZERO_Y - up }} />}
                    </>
                  )}
                  {down > 0 && (
                    <>
                      <span
                        className={`absolute inset-x-[10%] rounded-b-[18px] ${active ? "bg-[#191a19]" : "bg-linear-to-b from-transparent to-[#f4f4f3]"}`}
                        style={{ top: ZERO_Y, height: down }}
                      />
                      {!active && <span className="absolute inset-x-[10%] h-0.5 bg-ink" style={{ top: ZERO_Y + down - 2 }} />}
                    </>
                  )}
                  {active && <span aria-hidden className="absolute top-0 right-0 h-full border-r border-dashed border-ink" />}
                  {active && <span aria-hidden className="absolute -right-1.5 size-3 rounded-full border-2 border-brand-500 bg-surface" style={{ top: ZERO_Y - 6 }} />}
                </button>
              );
            })}
          </div>

          {!empty && (
            <div
              aria-hidden
              className="pointer-events-none absolute top-10 w-[166px] space-y-3 rounded-sm border border-line bg-surface p-3 text-left"
              style={
                tooltipLeft
                  ? { left: `calc(${((selected + 1) / months.length) * 100}% + 12px)` }
                  : { right: `calc(${((months.length - selected) / months.length) * 100}% + 12px)` }
              }
            >
              <p className="text-xs text-muted">{current.longLabel}</p>
              <p className="flex items-center gap-2 text-sm font-medium text-black">
                <span className="size-[7px] rounded-full bg-brand-500" />+{formatMoney(current.walletsMinor, { trim: true })}
                <Change value={previous ? change(current.walletsMinor, previous.walletsMinor) : null} />
              </p>
              <p className="flex items-center gap-2 text-sm font-medium text-black">
                <span className="size-[7px] rounded-full bg-ink" />-{formatMoney(current.beneficiariesMinor, { trim: true })}
                <Change value={previous ? change(current.beneficiariesMinor, previous.beneficiariesMinor) : null} />
              </p>
            </div>
          )}

          {empty && (
            <p className="absolute inset-x-0 top-1/2 mx-auto w-fit -translate-y-1/2 rounded-sm border border-line bg-surface px-4 py-2 text-sm text-muted">
              Your monthly splits will show here once salary arrives.
            </p>
          )}
        </div>

        <div aria-hidden className="mt-4 grid text-center text-sm text-muted" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
          {months.map((month) => (
            <span key={month.label}>{month.label}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
