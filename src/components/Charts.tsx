import React, { useState } from 'react';

export interface BarDatum {
  label: string;
  value: number;
  secondaryValue?: number;
}

export const BarChartCard: React.FC<{
  title: string;
  subtitle?: string;
  data: BarDatum[];
  color?: string;
  valueLabel?: string;
  emptyText?: string;
}> = ({
  title,
  subtitle,
  data,
  color = '#176B45',
  valueLabel = 'Events',
  emptyText = 'No chart records in this range.',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-[#26332C] dark:text-[#EDF2EE]">{title}</h3>
          {subtitle && (
            <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">{subtitle}</p>
          )}
        </div>
        {hoveredIdx !== null && data[hoveredIdx] && (
          <div className="text-right text-xs font-mono-num text-[#176B45] dark:text-[#6EE7B7]">
            {data[hoveredIdx].label}: {data[hoveredIdx].value} {valueLabel}
          </div>
        )}
      </div>

      {data.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs text-[#758279] dark:text-[#9AA89F]">
          {emptyText}
        </div>
      ) : (
        <div className="h-44 flex items-end gap-2 pt-4">
          {data.map((item, idx) => {
            const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
            const isHovered = hoveredIdx === idx;
            return (
              <div
                key={`${item.label}-${idx}`}
                className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end min-w-0"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <span className="text-[11px] font-mono-num text-[#758279] dark:text-[#9AA89F]">
                  {item.value}
                </span>
                <div className="w-full max-w-[34px] flex-1 flex items-end">
                  <div
                    className="w-full rounded-t-md transition-all duration-200"
                    style={{
                      height: `${pct}%`,
                      backgroundColor: color,
                      opacity: hoveredIdx === null || isHovered ? 1 : 0.55,
                    }}
                    title={`${item.label}: ${item.value} ${valueLabel}`}
                  />
                </div>
                <span className="text-[11px] text-[#758279] dark:text-[#9AA89F] truncate max-w-full">
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const LineChartCard: React.FC<{
  title: string;
  subtitle?: string;
  points: { label: string; value: number }[];
  unit: string;
  strokeColor?: string;
  maxY?: number;
}> = ({ title, subtitle, points, unit, strokeColor = '#2E8B57', maxY }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 460;
  const height = 160;
  const padX = 28;
  const padY = 18;
  const effectiveMax = maxY ?? Math.max(10, ...points.map((p) => p.value));

  const coords = points.map((pt, i) => {
    const x =
      points.length <= 1
        ? width / 2
        : padX + (i / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - (Math.min(effectiveMax, Math.max(0, pt.value)) / effectiveMax) * (height - padY * 2);
    return { x, y, ...pt };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `M ${coords[0].x},${height - padY} L ${coords.map((c) => `${c.x},${c.y}`).join(' L ')} L ${coords[coords.length - 1].x},${height - padY} Z`
      : '';

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-[#26332C] dark:text-[#EDF2EE]">{title}</h3>
          {subtitle && (
            <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">{subtitle}</p>
          )}
        </div>
        {hoverIdx !== null && coords[hoverIdx] && (
          <span className="text-xs font-mono-num text-[#176B45] dark:text-[#6EE7B7]">
            {coords[hoverIdx].label} · {coords[hoverIdx].value}
            {unit}
          </span>
        )}
      </div>

      {points.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs text-[#758279] dark:text-[#9AA89F]">
          No telemetry points recorded yet.
        </div>
      ) : (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44 overflow-visible">
          {[0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = height - padY - ratio * (height - padY * 2);
            return (
              <line
                key={ratio}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="currentColor"
                className="text-neutral-200 dark:text-neutral-800"
                strokeDasharray="3 3"
              />
            );
          })}
          {areaPath && <path d={areaPath} fill={strokeColor} fillOpacity={0.12} />}
          {coords.length > 1 && (
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polyline}
            />
          )}
          {coords.map((c, idx) => (
            <g
              key={`${c.label}-${idx}`}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <circle
                cx={c.x}
                cy={c.y}
                r={hoverIdx === idx ? 5.5 : 3.5}
                fill={strokeColor}
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
              {(() => {
                const step = Math.max(1, Math.floor(coords.length / 5));
                const showTick =
                  idx === 0 ||
                  idx === coords.length - 1 ||
                  (idx % step === 0 && coords.length - 1 - idx >= Math.max(2, Math.ceil(step / 2)));
                if (!showTick) return null;
                return (
                  <text
                    x={c.x}
                    y={height - 2}
                    textAnchor={idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle'}
                    className="fill-[#758279] dark:fill-[#9AA89F] text-[10px]"
                  >
                    {c.label}
                  </text>
                );
              })()}
            </g>
          ))}
        </svg>
      )}
    </div>
  );
};

export const DonutChartCard: React.FC<{
  title: string;
  subtitle?: string;
  segments: { label: string; value: number; color: string }[];
}> = ({ title, subtitle, segments }) => {
  const total = segments.reduce((acc, s) => acc + s.value, 0);
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5">
      <h3 className="text-sm font-semibold text-[#26332C] dark:text-[#EDF2EE]">{title}</h3>
      {subtitle && (
        <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5 mb-4">{subtitle}</p>
      )}

      {total === 0 ? (
        <div className="h-40 flex items-center justify-center text-xs text-[#758279] dark:text-[#9AA89F]">
          No alerts recorded in this period.
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-6 mt-2">
          <div className="relative w-32 h-32 shrink-0">
            <svg viewBox="0 0 130 130" className="w-full h-full -rotate-90">
              <circle
                cx="65"
                cy="65"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="16"
                className="text-neutral-100 dark:text-neutral-800"
              />
              {segments.map((seg) => {
                const segLength = (seg.value / total) * circumference;
                const offset = -cumulative;
                cumulative += segLength;
                return (
                  <circle
                    key={seg.label}
                    cx="65"
                    cy="65"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="16"
                    strokeDasharray={`${segLength} ${circumference}`}
                    strokeDashoffset={offset}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold font-mono-num text-[#26332C] dark:text-white">
                {total}
              </span>
              <span className="text-[11px] text-[#758279] dark:text-[#9AA89F]">Total</span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {segments.map((seg) => (
              <div key={seg.label} className="flex items-center justify-between text-xs gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="text-[#26332C] dark:text-[#EDF2EE] truncate">{seg.label}</span>
                </div>
                <span className="font-mono-num text-[#758279] dark:text-[#9AA89F] shrink-0">
                  {seg.value} ({Math.round((seg.value / total) * 100)}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const RadialGauge: React.FC<{
  percentage: number;
  label: string;
  sublabel?: string;
  size?: number;
}> = ({ percentage, label, sublabel, size = 112 }) => {
  const clamped = Math.max(0, Math.min(100, percentage));
  const r = 42;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;
  const color = clamped <= 20 ? '#DC2626' : clamped <= 45 ? '#D97706' : '#176B45';

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="9"
            className="text-neutral-200 dark:text-neutral-800"
          />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${c}`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-bold font-mono-num text-[#26332C] dark:text-white">
            {clamped}%
          </span>
        </div>
      </div>
      <span className="mt-2 text-xs font-semibold text-[#26332C] dark:text-[#EDF2EE]">{label}</span>
      {sublabel && (
        <span className="text-[11px] text-[#758279] dark:text-[#9AA89F] font-mono-num">
          {sublabel}
        </span>
      )}
    </div>
  );
};
