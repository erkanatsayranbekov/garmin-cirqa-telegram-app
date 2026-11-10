"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import "./charts.css";

export type TrendPoint = { day: string; value: number | null };
export type TimedPoint = { time: number; value: number | null };
export type RangePoint = {
  day: string;
  min: number | null;
  max: number | null;
};
export type SleepStage = "deep" | "light" | "rem" | "awake";
export type StageInterval = { start: number; end: number; stage: SleepStage };
export type Coordinate = { lat: number; lon: number };

const valueFormat = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 2,
});
const compactFormat = new Intl.NumberFormat("ru-RU", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const shortDate = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});
const weekday = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "UTC",
  weekday: "short",
});
const defaultZone = "Asia/Almaty";
const timeFormatters = new Map<string, Intl.DateTimeFormat>();
const measured = (value: number | null): value is number =>
  value !== null && Number.isFinite(value);
const pretty = (value: number, unit: string) =>
  [valueFormat.format(value), unit].filter(Boolean).join(" ");
const dateValue = (day: string) => new Date(day + "T12:00:00Z");

function timeLabel(ms: number, timeZone: string) {
  if (!timeFormatters.has(timeZone)) {
    timeFormatters.set(
      timeZone,
      new Intl.DateTimeFormat("ru-RU", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
    );
  }
  return timeFormatters.get(timeZone)!.format(ms);
}

function limits(values: Iterable<number>): [number, number] {
  let min = Infinity,
    max = -Infinity;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return [min, max];
}

function normalized(value: number, [min, max]: [number, number]) {
  return max === min ? 0.5 : (value - min) / (max - min);
}

function EmptyChart() {
  return <p className="cirqa-chart-empty">Нет измерений за этот период</p>;
}

function ChartTable({
  headings,
  rowCount,
  rowAt,
}: {
  headings: string[];
  rowCount: number;
  rowAt: (index: number) => string[];
}) {
  // Render long measurement lists only on demand.
  const [opened, setOpened] = useState(false);
  const [count, setCount] = useState(40);
  return (
    <details
      className="cirqa-chart-data"
      onToggle={(e) => setOpened(e.currentTarget.open)}
    >
      <summary>Данные графика</summary>
      {opened && (
        <>
          <table>
            <thead>
              <tr>
                {headings.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.min(count, rowCount) }, (_, i) => (
                <tr key={i}>
                  {rowAt(i).map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {count < rowCount && (
            <button type="button" onClick={() => setCount(count + 40)}>
              Ещё измерения
            </button>
          )}
        </>
      )}
    </details>
  );
}

type ChartLabel = { label: string; unit?: string; color?: string };

export function TrendBars({
  points,
  selectedDay,
  onSelect,
  label,
  unit = "",
  color,
}: ChartLabel & {
  points: readonly TrendPoint[];
  selectedDay?: string;
  onSelect: (day: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const activeIndex = Math.max(
    0,
    selectedDay
      ? points.findIndex((p) => p.day === selectedDay)
      : points.length - 1,
  );
  useEffect(() => {
    const container = scroller.current;
    const button = container?.querySelectorAll("button")[activeIndex];
    if (container && button && container.scrollWidth > container.clientWidth) {
      container.scrollLeft =
        button.offsetLeft - container.clientWidth / 2 + button.offsetWidth / 2;
    }
  }, [activeIndex, points.length]);
  if (!points.length) return <EmptyChart />;
  const values = points.map((p) => p.value).filter(measured);
  const [bottom, top] = limits([0, ...values]);
  const domain: [number, number] = [bottom, top === bottom ? bottom + 1 : top];
  const baseline = normalized(0, domain) * 100;

  function navigate(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next =
      e.key === "ArrowRight"
        ? index + 1
        : e.key === "ArrowLeft"
          ? index - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? points.length - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    scroller.current
      ?.querySelectorAll("button")
      [Math.max(0, Math.min(points.length - 1, next))]?.focus();
  }

  return (
    <div
      className="cirqa-trend"
      style={{ "--chart-color": color } as CSSProperties}
      role="group"
      aria-label={label}
    >
      <div className="cirqa-axis" aria-hidden="true">
        <span>{compactFormat.format(domain[1])}</span>
        <span>{compactFormat.format((domain[0] + domain[1]) / 2)}</span>
        <span>{compactFormat.format(domain[0])}</span>
      </div>
      <div ref={scroller} className="cirqa-trend-scroll">
        <div
          className="cirqa-trend-grid"
          style={{ minWidth: points.length * 30 }}
        >
          {points.map(({ day, value }, i) => {
            const position = measured(value)
              ? normalized(value, domain) * 100
              : baseline;
            const date = dateValue(day),
              full = shortDate.format(date);
            const desc =
              full +
              ", " +
              (measured(value) ? pretty(value, unit) : "нет измерения");
            return (
              <button
                type="button"
                className="cirqa-trend-day"
                key={day}
                aria-label={desc}
                title={desc}
                aria-current={day === selectedDay ? "date" : undefined}
                onClick={() => onSelect(day)}
                onKeyDown={(e) => navigate(e, i)}
              >
                <span className="cirqa-trend-column" aria-hidden="true">
                  <span
                    className={
                      measured(value)
                        ? "cirqa-bar"
                        : "cirqa-bar cirqa-bar-missing"
                    }
                    style={{
                      bottom: Math.min(position, baseline) + "%",
                      height: Math.abs(position - baseline) + "%",
                    }}
                  />
                </span>
                <span className="cirqa-day-caption">
                  {points.length <= 7
                    ? weekday.format(date)
                    : date.getUTCDate()}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {values.length < points.length && (
        <small className="cirqa-chart-note">
          Измерения в {values.length} из {points.length} дней. Штрих — пропуск.
        </small>
      )}
    </div>
  );
}

type PlotPoint = [number, number];
const pixel = (n: number) => Number(n.toFixed(2));

function pathFor(points: PlotPoint[]) {
  return points
    .map(([x, y], i) => (i === 0 ? "M" : "L") + pixel(x) + "," + pixel(y))
    .join(" ");
}

function Trace({
  segments,
  color = "var(--chart-color, #b6a4ed)",
}: {
  segments: PlotPoint[][];
  color?: string;
}) {
  const path = segments
    .filter((s) => s.length > 1)
    .map(pathFor)
    .join(" ");
  const dots = segments
    .filter((s) => s.length === 1)
    .map(([[x, y]]) => "M" + pixel(x) + "," + pixel(y) + "h0.01")
    .join(" ");
  return (
    <g stroke={color} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <path d={dots} strokeWidth="3" vectorEffect="non-scaling-stroke" />
    </g>
  );
}

/** Missing observations always terminate a segment. Timestamps and the gap limit use milliseconds. */
export function splitTimedSeries(
  points: readonly TimedPoint[],
  maxGapMs?: number,
) {
  const segments: { time: number; value: number }[][] = [];
  let segment: { time: number; value: number }[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.time) || !measured(point.value)) {
      segment = [];
      continue;
    }
    const prev = segment[segment.length - 1];
    // Unknown sampling cadence means isolated observations.
    if (
      !prev ||
      !maxGapMs ||
      point.time <= prev.time ||
      point.time - prev.time > maxGapMs
    ) {
      segment = [];
      segments.push(segment);
    }
    segment.push({ time: point.time, value: point.value });
  }
  return segments;
}

export function Sparkline({
  values,
  label,
  color,
}: {
  values: readonly (number | null)[];
  label: string;
  color?: string;
}) {
  const observed = values.filter(measured);
  if (!observed.length)
    return (
      <span
        className="cirqa-spark-empty"
        aria-label={label + ": нет измерений"}
      >
        —
      </span>
    );
  const bounds = limits(observed);
  const chunks = splitTimedSeries(
    values.map((value, time) => ({ time, value })),
    1,
  );
  const segments = chunks.map((chunk) =>
    chunk.map(
      ({ time, value }): PlotPoint => [
        2 + 76 * normalized(time, [0, values.length - 1]),
        25 - 22 * normalized(value, bounds),
      ],
    ),
  );
  const alt =
    label +
    ". " +
    values
      .map((v) => (measured(v) ? valueFormat.format(v) : "пропуск"))
      .join(", ");
  return (
    <svg
      className="cirqa-spark"
      viewBox="0 0 80 28"
      preserveAspectRatio="none"
      role="img"
      aria-label={alt}
    >
      <Trace segments={segments} color={color} />
    </svg>
  );
}

function Guides() {
  return (
    <g stroke="currentColor" opacity=".15" strokeDasharray="3 4">
      {[9, 55, 101].map((y) => (
        <line key={y} x1="0" y1={y} x2="320" y2={y} />
      ))}
    </g>
  );
}

export function DaySeries({
  points,
  label,
  unit = "",
  timeZone = defaultZone,
  maxGapMs,
  color,
}: ChartLabel & {
  points: readonly TimedPoint[];
  timeZone?: string;
  maxGapMs?: number;
}) {
  const samples = points
    .filter((p) => Number.isFinite(p.time))
    .slice()
    .sort((a, b) => a.time - b.time);
  const measuredValues = samples.map((p) => p.value).filter(measured);
  if (!measuredValues.length) return <EmptyChart />;
  const times: [number, number] = [
    samples[0].time,
    samples[samples.length - 1].time,
  ];
  const bounds = limits(measuredValues);
  const segments = splitTimedSeries(samples, maxGapMs).map((segment) =>
    segment.map(
      ({ time, value }): PlotPoint => [
        3 + 314 * normalized(time, times),
        101 - 92 * normalized(value, bounds),
      ],
    ),
  );
  return (
    <div className="cirqa-chart">
      <div className="cirqa-plot-wrap">
        <div className="cirqa-tick-stack" aria-hidden="true">
          <span>{compactFormat.format(bounds[1])}</span>
          <span>{compactFormat.format(bounds[0])}</span>
        </div>
        <svg
          className="cirqa-day-series"
          role="img"
          aria-label={
            label +
            ", диапазон " +
            pretty(bounds[0], unit) +
            " — " +
            pretty(bounds[1], unit)
          }
          viewBox="0 0 320 110"
          preserveAspectRatio="none"
        >
          <Guides />
          <Trace segments={segments} color={color} />
        </svg>
      </div>
      <div className="cirqa-axis-labels" aria-hidden="true">
        <span>{timeLabel(times[0], timeZone)}</span>
        <span>{timeLabel(times[1], timeZone)}</span>
      </div>
      <ChartTable
        headings={["Время", label]}
        rowCount={samples.length}
        rowAt={(i) => {
          const p = samples[i];
          return [
            timeLabel(p.time, timeZone),
            measured(p.value) ? pretty(p.value, unit) : "Нет измерения",
          ];
        }}
      />
    </div>
  );
}

const stages: Record<SleepStage, { label: string; color: string }> = {
  awake: { label: "Бодрствование", color: "#e9b388" },
  rem: { label: "REM", color: "#bdabef" },
  light: { label: "Лёгкий", color: "#869adf" },
  deep: { label: "Глубокий", color: "#5964ad" },
};
const order: SleepStage[] = ["awake", "rem", "light", "deep"];

export function Hypnogram({
  intervals,
  timeZone = defaultZone,
}: {
  intervals: readonly StageInterval[];
  timeZone?: string;
}) {
  const ordered = intervals
    .filter(
      (i) =>
        i.stage in stages &&
        Number.isFinite(i.start) &&
        Number.isFinite(i.end) &&
        i.end > i.start,
    )
    .slice()
    .sort((a, b) => a.start - b.start);
  if (!ordered.length) return <EmptyChart />;
  const times: [number, number] = [
    ordered[0].start,
    limits(ordered.map((i) => i.end))[1],
  ];
  const pos = (ms: number) => normalized(ms, times) * 320;
  return (
    <div className="cirqa-chart">
      <div className="cirqa-hypnogram-wrap">
        <div className="cirqa-sleep-axis">
          {order.map((id) => (
            <span key={id}>{stages[id].label}</span>
          ))}
        </div>
        <svg
          className="cirqa-hypnogram"
          viewBox="0 0 320 96"
          preserveAspectRatio="none"
          role="img"
          aria-label={
            "Фазы сна. Число интервалов: " +
            ordered.length +
            ". С " +
            timeLabel(times[0], timeZone) +
            " до " +
            timeLabel(times[1], timeZone)
          }
        >
          {order.map((id, index) => (
            <rect
              key={id}
              x="0"
              y={index * 24 + 4}
              width="320"
              height="16"
              fill={stages[id].color}
              opacity=".1"
            />
          ))}
          {ordered.map((i, index) => (
            <rect
              key={index}
              x={pos(i.start)}
              y={order.indexOf(i.stage) * 24 + 4}
              width={pos(i.end) - pos(i.start)}
              height="16"
              rx="1.5"
              fill={stages[i.stage].color}
            />
          ))}
        </svg>
      </div>
      <div className="cirqa-axis-labels" aria-hidden="true">
        <span>{timeLabel(times[0], timeZone)}</span>
        <span>{timeLabel(times[1], timeZone)}</span>
      </div>
      <ChartTable
        headings={["Начало", "Окончание", "Фаза"]}
        rowCount={ordered.length}
        rowAt={(index) => {
          const i = ordered[index];
          return [
            timeLabel(i.start, timeZone),
            timeLabel(i.end, timeZone),
            stages[i.stage].label,
          ];
        }}
      />
    </div>
  );
}

export function RangeChart({
  points,
  label,
  unit = "",
  color,
}: ChartLabel & { points: readonly RangePoint[] }) {
  const complete = points.filter(
    (p) => measured(p.min) && measured(p.max) && p.min <= p.max,
  );
  if (!complete.length) return <EmptyChart />;
  const bounds = limits(complete.flatMap((p) => [p.min!, p.max!]));
  const y = (value: number) => 101 - normalized(value, bounds) * 92;
  return (
    <div className="cirqa-chart">
      <div className="cirqa-plot-wrap">
        <div className="cirqa-tick-stack" aria-hidden="true">
          <span>{compactFormat.format(bounds[1])}</span>
          <span>{compactFormat.format(bounds[0])}</span>
        </div>
        <svg
          role="img"
          aria-label={
            label +
            ", дневные минимумы и максимумы. Дней с диапазоном: " +
            complete.length
          }
          className="cirqa-day-series"
          viewBox="0 0 320 110"
          preserveAspectRatio="none"
        >
          <Guides />
          {points.map((p, i) => {
            if (!measured(p.min) || !measured(p.max) || p.min > p.max)
              return null;
            const x = ((i + 0.5) / points.length) * 320;
            return (
              <line
                key={p.day}
                x1={x}
                x2={x}
                y1={y(p.min)}
                y2={y(p.max) + (p.min === p.max ? 0.05 : 0)}
                stroke={color ?? "var(--chart-color, #b6a4ed)"}
                strokeLinecap="round"
                strokeWidth={Math.min(6, 180 / points.length)}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>
      </div>
      <div className="cirqa-axis-labels" aria-hidden="true">
        <span>{shortDate.format(dateValue(points[0].day))}</span>
        <span>
          {shortDate.format(dateValue(points[points.length - 1].day))}
        </span>
      </div>
      <ChartTable
        headings={["День", "Минимум", "Максимум"]}
        rowCount={points.length}
        rowAt={(index) => {
          const p = points[index];
          return [
            shortDate.format(dateValue(p.day)),
            measured(p.min) ? pretty(p.min, unit) : "—",
            measured(p.max) ? pretty(p.max, unit) : "—",
          ];
        }}
      />
    </div>
  );
}

/** Local equirectangular projection for a workout, without sending GPS to an external map. */
export function RouteMap({
  points,
}: {
  points: readonly (Coordinate | null)[];
}) {
  const segments: PlotPoint[][] = [];
  let segment: PlotPoint[] = [];
  let longitude: number | undefined;
  for (const point of points) {
    if (
      !point ||
      !Number.isFinite(point.lat) ||
      !Number.isFinite(point.lon) ||
      Math.abs(point.lat) > 90 ||
      Math.abs(point.lon) > 180
    ) {
      segment = [];
      continue;
    }
    if (!segment.length) segments.push(segment);
    const delta: number =
      longitude === undefined
        ? 0
        : ((((point.lon - longitude + 540) % 360) + 360) % 360) - 180;
    longitude = longitude === undefined ? point.lon : longitude + delta;
    segment.push([longitude, point.lat]);
  }
  if (!segments.length) return null;
  const all = segments.flat();
  const [west, east] = limits(all.map(([lon]) => lon));
  const [south, north] = limits(all.map(([, lat]) => lat));
  const calibration = Math.max(
    0.00001,
    Math.cos((((north + south) / 2) * Math.PI) / 180),
  );
  const width = (east - west) * calibration,
    height = north - south;
  const scale = Math.min(
    width > 0 ? 284 / width : Infinity,
    height > 0 ? 132 / height : Infinity,
  );
  const zoom = Number.isFinite(scale) ? scale : 1;
  const project = ([lon, lat]: PlotPoint): PlotPoint => [
    160 + (lon - (west + east) / 2) * calibration * zoom,
    84 - (lat - (north + south) / 2) * zoom,
  ];
  const projected = segments.map((s) => s.map(project));
  const start = projected[0][0],
    last = projected[projected.length - 1],
    end = last[last.length - 1];
  return (
    <figure className="cirqa-route">
      <svg
        viewBox="0 0 320 168"
        role="img"
        aria-label={
          "Схема маршрута. Точек GPS: " + all.length + ". Север сверху"
        }
      >
        <Trace segments={projected} color="#c2e890" />
        <circle
          cx={start[0]}
          cy={start[1]}
          r="5"
          fill="#c2e890"
          stroke="#222237"
          strokeWidth="2"
        />
        <rect
          x={end[0] - 4}
          y={end[1] - 4}
          width="8"
          height="8"
          fill="#b6a4ed"
          stroke="#222237"
          strokeWidth="2"
        />
      </svg>
      <figcaption>
        <span>
          <i />
          Старт
        </span>
        <span>
          <i />
          Финиш
        </span>
        <span>Север ↑</span>
      </figcaption>
    </figure>
  );
}
