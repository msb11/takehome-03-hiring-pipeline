import { useState } from 'react';
import { formatWeekStart, pluralize } from '../lib/format.js';

function computeNiceScale(rawMax) {
  if (!rawMax || rawMax <= 4) {
    return { max: 4, ticks: [0, 1, 2, 3, 4] };
  }
  const rawStep = rawMax / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const residual = rawStep / magnitude;

  let niceStep;
  if (residual <= 1) {
    niceStep = 1 * magnitude;
  } else if (residual <= 2) {
    niceStep = 2 * magnitude;
  } else if (residual <= 5) {
    niceStep = 5 * magnitude;
  } else {
    niceStep = 10 * magnitude;
  }

  const max = niceStep * 4;
  return {
    max,
    ticks: [0, niceStep, niceStep * 2, niceStep * 3, max],
  };
}

export default function WeeklyChart({ weekly = [] }) {
  const [activeIndex, setActiveIndex] = useState(null);

  const items = Array.isArray(weekly) ? weekly : [];
  const counts = items.map((entry) => (typeof entry.count === 'number' ? entry.count : 0));
  const rawMax = counts.length > 0 ? Math.max(...counts) : 0;
  const total = counts.reduce((sum, n) => sum + n, 0);
  const { max: yMax, ticks } = computeNiceScale(rawMax);

  const svgWidth = 680;
  const svgHeight = 230;
  const padLeft = 38;
  const padRight = 14;
  const padTop = 24;
  const padBottom = 34;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;
  const slotWidth = items.length > 0 ? plotWidth / items.length : plotWidth;
  const barWidth = Math.min(30, Math.max(12, slotWidth * 0.56));

  const activeItem = activeIndex !== null && items[activeIndex] ? items[activeIndex] : null;

  return (
    <section
      aria-labelledby="weekly-chart-heading"
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="weekly-chart-heading" className="text-base font-semibold text-slate-900">
            Weekly new applications
          </h2>
          <p className="text-xs text-slate-600">Last 13 weeks (UTC Monday week starts)</p>
        </div>

        <p aria-live="polite" className="text-xs font-medium text-slate-700">
          {activeItem
            ? `Week of ${formatWeekStart(activeItem.weekStart)}: ${pluralize(activeItem.count, 'application')}`
            : 'Hover or focus a bar to inspect a week'}
        </p>
      </div>

      <div className="mt-4">
        <svg
          role="img"
          aria-label={`Weekly new applications over the last ${items.length} weeks. Total ${total} applications.`}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="h-56 w-full overflow-visible"
        >
          {ticks.map((tick) => {
            const y = padTop + plotHeight - (tick / yMax) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  x2={svgWidth - padRight}
                  y1={y}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#475569"
                  fontSize="11"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {items.map((entry, idx) => {
            const count = typeof entry.count === 'number' ? entry.count : 0;
            const barHeight = count > 0 ? Math.max(2, (count / yMax) * plotHeight) : 0;
            const xCenter = padLeft + idx * slotWidth + slotWidth / 2;
            const x = xCenter - barWidth / 2;
            const y = padTop + plotHeight - barHeight;
            const isActive = activeIndex === idx;
            const showTickLabel = idx % 2 === 0;

            return (
              <g
                key={entry.weekStart}
                tabIndex={0}
                role="group"
                aria-label={`Week of ${formatWeekStart(entry.weekStart)}: ${pluralize(count, 'application')}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseLeave={() => setActiveIndex(null)}
                onFocus={() => setActiveIndex(idx)}
                onBlur={() => setActiveIndex(null)}
                className="cursor-pointer outline-none"
              >
                <rect
                  x={padLeft + idx * slotWidth}
                  y={padTop}
                  width={slotWidth}
                  height={plotHeight}
                  fill="transparent"
                />
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx="4"
                  fill={isActive ? '#0F172A' : '#334155'}
                />
                <text
                  x={xCenter}
                  y={y - 6}
                  textAnchor="middle"
                  fill="#334155"
                  fontSize="11"
                  fontWeight={isActive ? '600' : '500'}
                >
                  {count}
                </text>
                {showTickLabel && (
                  <text
                    x={xCenter}
                    y={padTop + plotHeight + 18}
                    textAnchor="middle"
                    fill="#475569"
                    fontSize="11"
                  >
                    {formatWeekStart(entry.weekStart)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <table className="sr-only">
        <caption>Weekly new applications (last 13 weeks)</caption>
        <thead>
          <tr>
            <th scope="col">Week starting (UTC)</th>
            <th scope="col">Applications</th>
          </tr>
        </thead>
        <tbody>
          {items.map((entry) => (
            <tr key={entry.weekStart}>
              <td>{formatWeekStart(entry.weekStart)}</td>
              <td>{entry.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}