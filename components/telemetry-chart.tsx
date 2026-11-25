'use client';

import { useState } from 'react';
import type { InventoryTrendRow } from '@/lib/api-types';
import { formatCurrencyExact, formatNumber } from '@/lib/formatters';
import { cn } from '@/lib/utils';

interface TelemetryChartProps {
  series: InventoryTrendRow[];
}

export function TelemetryChart({ series }: TelemetryChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const visibleSeries = series.length > 0 ? series : [];
  const width = 760;
  const height = 220;
  const padLeft = 48;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 34;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxUnits = Math.max(
    50,
    ...visibleSeries.flatMap((p) => [p.inbound_units, p.outbound_units])
  );
  const yCeiling = Math.ceil(maxUnits / 25) * 25;

  const getX = (idx: number) =>
    visibleSeries.length <= 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (visibleSeries.length - 1)) * plotW;

  const getY = (val: number) =>
    padTop + ((yCeiling - val) / Math.max(1, yCeiling)) * plotH;

  const inboundPath = visibleSeries
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(p.inbound_units).toFixed(1)}`)
    .join(' ');

  const outboundPath = visibleSeries
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(p.outbound_units).toFixed(1)}`)
    .join(' ');

  const activePoint =
    hoveredIdx !== null && visibleSeries[hoveredIdx]
      ? visibleSeries[hoveredIdx]
      : visibleSeries[visibleSeries.length - 1];

  const yTicks = [0, Math.round(yCeiling * 0.33), Math.round(yCeiling * 0.66), yCeiling];

  return (
    <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold leading-6 text-[#0B1C30]">
            7-Day Stock Movement &amp; Anomaly Telemetry
          </h2>
          <p className="mt-0.5 text-[12px] text-[#64748B]">
            SQL-aggregated inbound receipts, outbound deductions, and high-risk mutations
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-medium text-[#434655] whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-xs bg-[#2563EB]" />
            Inbound Units
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-xs bg-[#64748B]" />
            Outbound / Deductions
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
            Flagged Risk
          </span>
        </div>
      </div>

      {activePoint && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-[12px]">
          <div className="flex items-center gap-2 font-medium text-[#0B1C30]">
            <span className="text-[#64748B]">Day Snapshot:</span>
            <span className="font-mono tabular-nums">{activePoint.date}</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 tabular-nums">
            <span>
              <span className="text-[#64748B]">Inbound: </span>
              <strong className="font-semibold text-[#2563EB]">
                +{formatNumber(activePoint.inbound_units)} units
              </strong>
            </span>
            <span>
              <span className="text-[#64748B]">Outbound: </span>
              <strong className="font-semibold text-[#0B1C30]">
                -{formatNumber(activePoint.outbound_units)} units
              </strong>
            </span>
            <span>
              <span className="text-[#64748B]">Outflow / Risk Value: </span>
              <strong className="font-semibold text-[#DC2626]">
                {formatCurrencyExact(activePoint.at_risk_value)}
              </strong>
            </span>
            <span>
              <span className="text-[#64748B]">Flagged Events: </span>
              <strong className="font-semibold text-[#0B1C30]">
                {activePoint.flagged_events}
              </strong>
            </span>
          </div>
        </div>
      )}

      <div className="mt-3 w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[210px] w-full select-none"
          role="img"
          aria-label="7-day inbound and outbound stock telemetry chart"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#64748B] font-mono text-[10px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {outboundPath && (
            <path
              d={outboundPath}
              fill="none"
              stroke="#64748B"
              strokeWidth="2"
              strokeDasharray="4 4"
            />
          )}

          {inboundPath && (
            <path
              d={inboundPath}
              fill="none"
              stroke="#2563EB"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {visibleSeries.map((point, idx) => {
            const x = getX(idx);
            const yIn = getY(point.inbound_units);
            const yOut = getY(point.outbound_units);
            const isActive = hoveredIdx === idx;
            return (
              <g
                key={point.date}
                onMouseEnter={() => setHoveredIdx(idx)}
                className="cursor-crosshair"
              >
                <rect
                  x={x - plotW / Math.max(1, visibleSeries.length) / 2}
                  y={padTop}
                  width={plotW / Math.max(1, visibleSeries.length)}
                  height={plotH}
                  fill="transparent"
                />
                {isActive && (
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={padTop + plotH}
                    stroke="#CBD5E1"
                    strokeWidth="1"
                  />
                )}
                <circle
                  cx={x}
                  cy={yOut}
                  r={isActive ? 4.5 : 3}
                  fill={point.flagged_events > 0 ? '#DC2626' : '#64748B'}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <circle
                  cx={x}
                  cy={yIn}
                  r={isActive ? 5 : 3.5}
                  fill="#2563EB"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  className={cn(
                    'font-mono text-[10px]',
                    isActive ? 'fill-[#0B1C30] font-semibold' : 'fill-[#64748B]'
                  )}
                >
                  {point.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
