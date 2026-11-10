"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  Search,
  Activity as Pulse,
} from "lucide-react";
import type {
  Dashboard,
  Day,
  Detail,
  Metric,
  Activity,
  Reading,
} from "../core/model";
import {
  aggregate,
  clock,
  dateLabel,
  number as num,
  range,
  reasons,
  rhrDelta,
  shift,
} from "../core/model";
import { formatted } from "../core/labels";
import {
  DaySeries,
  Hypnogram,
  RangeChart,
  RouteMap,
  TrendBars,
} from "./Charts";
import { ActivityRow } from "./Overview";
import type { FitActivity } from "../garmin/fit";
export function Trends({
  data,
  day,
  list,
  initial,
  choose,
}: {
  data: Dashboard;
  day: string;
  list: Metric[];
  initial: string;
  choose: (day: string, id: string) => void;
}) {
  const [id, setId] = useState(initial),
    [period, setPeriod] = useState(7),
    [compare, setCompare] = useState(true);
  const available = list.filter((m) => m.aggregation !== "none" && !m.reason);
  const metric = available.find((m) => m.id === id) ?? available[0];
  if (!metric) return <p>Нет доступных показателей.</p>;
  const points = (end: string) =>
    range(end, period).map((date) => ({
      day: date,
      value: num(
        data.days.find((d) => d.date === date),
        metric.id,
      ),
    }));
  const curr = points(day),
    prev = points(shift(day, -period)),
    sum = (p: typeof curr) =>
      aggregate(
        p.map((x) => x.value),
        metric.aggregation,
      );
  return (
    <div className="stack">
      <div className="card panel">
        <div className="controls">
          <label>
            Показатель
            <select value={metric.id} onChange={(e) => setId(e.target.value)}>
              {available.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <div className="seg">
            {[7, 30, 90].map((n) => (
              <button
                className={n === period ? "on" : ""}
                key={n}
                onClick={() => setPeriod(n)}
              >
                {n} дней
              </button>
            ))}
          </div>
        </div>
        <div className="section-cap">
          <div>
            <small>
              {metric.aggregation === "sum" ? "Сумма" : "Среднее"} за период
            </small>
            <h2 className="stat-large">
              {formatted(metric.id, sum(curr), metric.unit)}
            </h2>
          </div>
          <span className="muted">
            {curr.filter((p) => p.value !== null).length} из {period} дней
          </span>
        </div>
        <TrendBars
          points={curr}
          label={metric.label}
          unit={metric.unit}
          onSelect={(d) => choose(d, metric.id)}
        />
        <p className="note">
          {dateLabel(curr[0].day)} – {dateLabel(day)}
          {day === data.today ? " · Текущий день ещё не завершён." : ""}
        </p>
        <label className="check">
          <input
            type="checkbox"
            checked={compare}
            onChange={(e) => setCompare(e.target.checked)}
          />{" "}
          Сравнить с предыдущим периодом
        </label>
        {compare && (
          <p>
            Предыдущие {period} дней ·{" "}
            {formatted(metric.id, sum(prev), metric.unit)}{" "}
            <small>
              ({prev.filter((p) => p.value !== null).length} измеренных дней)
            </small>
          </p>
        )}
      </div>
      {metric.id === "rhr" && <RhrInfo days={data.days} end={day} />}
    </div>
  );
}
function RhrInfo({ days, end }: { days: Day[]; end: string }) {
  const r = rhrDelta(days, end);
  return (
    <div className="card panel">
      <h2>Изменение пульса в покое</h2>
      <p>{formatted("rhr", r.delta)}</p>
      <small>
        Аналитика приложения. Медиана последних 7 завершённых дней минус медиана
        предыдущих 7. Наблюдений {r.current}/7 и {r.previous}/7. Для каждого
        окна нужно минимум 5 значений.
      </small>
    </div>
  );
}
export function Catalog({
  list,
  data,
  open,
}: {
  list: Metric[];
  data: Dashboard;
  open: (id: string) => void;
}) {
  const [q, setQ] = useState(""),
    [group, sg] = useState(""),
    [origin, so] = useState(""),
    [state, ss] = useState(""),
    [limit, sl] = useState(35);
  const observed = new Set(data.days.flatMap((d) => Object.keys(d.values)));
  const filter = (m: Metric) =>
    [m.label, m.english, m.group, m.path]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase()) &&
    (!group || m.group === group) &&
    (!origin || m.origin === origin);
  const found = list.filter(
      (m) =>
        !m.reason &&
        filter(m) &&
        (!state || (state === "seen") === observed.has(m.id)),
    ),
    excluded = list.filter((m) => m.reason && filter(m));
  useEffect(() => sl(35), [q, group, origin, state]);
  return (
    <div className="stack">
      <div className="card panel">
        <label className="search">
          <Search size={18} />
          <input
            aria-label="Найти показатель"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Название или поле Garmin"
          />
        </label>
        <div className="filters">
          {[
            [
              group,
              sg,
              "Все группы",
              Array.from(new Set(list.map((m) => m.group))),
            ],
            [
              origin,
              so,
              "Все источники",
              Array.from(new Set(list.map((m) => m.origin))),
            ],
          ].map((entry, i) => {
            const [value, set, all, items] = entry as [
              string,
              (v: string) => void,
              string,
              string[],
            ];
            return (
              <select
                aria-label={all}
                key={i}
                value={value}
                onChange={(e) => set(e.target.value)}
              >
                <option value="">{all}</option>
                {items.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            );
          })}
          <select
            aria-label="Наличие в сводках"
            value={state}
            onChange={(e) => ss(e.target.value)}
          >
            <option value="">Любая доступность</option>
            <option value="seen">Есть в сводках</option>
            <option value="unseen">Нет в сводках</option>
          </select>
        </div>
      </div>
      <div className="card panel">
        <h2>{found.length} показателей</h2>
        {found.slice(0, limit).map((m) => (
          <button className="data-row" key={m.id} onClick={() => open(m.id)}>
            <span>
              <strong>{m.label}</strong>
              <small>
                {m.group} · {m.origin}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
        {found.length > limit && (
          <button className="outline" onClick={() => sl((v) => v + 50)}>
            Ещё показатели
          </button>
        )}
      </div>
      <details className="card panel">
        <summary>Функции с ограничениями · {excluded.length}</summary>
        {excluded.map((m) => (
          <p key={m.id}>
            <strong>{m.label}</strong>
            <small>{m.reason}</small>
          </p>
        ))}
      </details>
    </div>
  );
}
export function MetricPage({
  m,
  day,
  data,
  detail,
  detailError,
  toDay,
  trend,
}: {
  m: Metric;
  day: Day;
  data: Dashboard;
  detail: Detail | null;
  detailError: string;
  toDay: (d: string) => void;
  trend: () => void;
}) {
  const row = detail?.readings[m.id],
    first = day.values[m.id] ?? row?.values[0],
    chart = detail?.series[m.id],
    issue =
      detail?.issue ??
      day.issues[m.family] ??
      data.statuses[m.family] ??
      "missing";
  return (
    <div className="stack">
      <div className="card panel">
        <small>
          {m.group} · {m.origin}
        </small>
        <h2 className="stat-large">{formatted(m.id, first, m.unit)}</h2>
        <p>
          {dateLabel(day.date)}
          {day.measured[m.id] ? " · " + clock(day.measured[m.id]) : ""}
        </p>
        {first == null && (
          <p className="note">
            {detailError ||
              m.reason ||
              reasons[issue === "ok" ? "missing" : issue]}
          </p>
        )}
        {issue !== "ok" && issue !== "missing" && first != null && (
          <p className="note">Сохранённое значение. {reasons[issue]}</p>
        )}
        {m.id === "sleep" && detail?.phases.length ? (
          <Hypnogram intervals={detail.phases} />
        ) : null}
        {chart?.length ? (
          <DaySeries
            points={chart}
            unit={m.unit}
            label={m.id === "rhr" ? "Суточный пульс" : m.label}
          />
        ) : null}
        {m.id === "battery" && !chart?.length && (
          <RangeChart
            label="Диапазон Body Battery"
            points={range(day.date, 7).map((d) => {
              const p = data.days.find((x) => x.date === d);
              return {
                day: d,
                min: num(p, "batteryMin"),
                max: num(p, "batteryMax"),
              };
            })}
          />
        )}
        {row && (row.values.length > 1 || row.times?.some(Boolean)) && (
          <ValueList row={row} metric={m} />
        )}
        <details>
          <summary>Источник измерения</summary>
          <p>
            {m.origin} · {m.device}
          </p>
          <code>
            {m.endpoint}
            <br />
            {m.path}
          </code>
          <p>{m.evidence}</p>
        </details>
      </div>
      <div className="card panel">
        <div className="section-cap first">
          <h2>История за неделю</h2>
          {m.aggregation !== "none" && (
            <button className="text-button" onClick={trend}>
              Тренды <ArrowRight size={15} />
            </button>
          )}
        </div>
        <TrendBars
          label={m.label}
          unit={m.unit}
          selectedDay={day.date}
          points={range(day.date, 7).map((d) => ({
            day: d,
            value: num(
              data.days.find((x) => x.date === d),
              m.id,
            ),
          }))}
          onSelect={toDay}
        />
      </div>
      {m.id === "sleep" && (
        <div className="card panel">
          <h2>Состав ночи</h2>
          {["sleepStart", "sleepEnd", "deep", "light", "rem", "awake"].map(
            (k) => (
              <div className="data-row" key={k}>
                {
                  {
                    sleepStart: "Начало",
                    sleepEnd: "Пробуждение",
                    deep: "Глубокий",
                    light: "Лёгкий",
                    rem: "REM",
                    awake: "Бодрствование",
                  }[k]
                }
                <b>
                  {formatted(
                    k,
                    day.values[k] ?? detail?.readings[k]?.values[0],
                  )}
                </b>
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
function ValueList({ row, metric }: { row: Reading; metric: Metric }) {
  const [limit, set] = useState(30);
  return (
    <details>
      <summary>Все записи · {row.values.length}</summary>
      {row.values.slice(0, limit).map((v, i) => (
        <div key={i} className="data-row">
          <small>{row.times?.[i] ?? i + 1}</small>
          {formatted(metric.id, v, metric.unit)}
        </div>
      ))}
      {limit < row.values.length && (
        <button className="outline" onClick={() => set(limit + 100)}>
          Показать ещё
        </button>
      )}
    </details>
  );
}
const sportName: Record<string, string> = {
  strength_training: "Силовые",
  walking: "Ходьба",
  running: "Бег",
  cycling: "Велосипед",
  swimming: "Плавание",
};
export function Activities({
  all,
  open,
}: {
  all: Activity[];
  open: (id: string) => void;
}) {
  const [sport, ss] = useState(""),
    [page, sp] = useState(1),
    items = all.filter((a) => !sport || a.sport === sport);
  return (
    <div className="card panel">
      <div className="controls">
        <h2>Лента тренировок</h2>
        <select
          aria-label="Вид спорта"
          value={sport}
          onChange={(e) => {
            ss(e.target.value);
            sp(1);
          }}
        >
          <option value="">Все виды спорта</option>
          {Array.from(new Set(all.map((a) => a.sport))).map((s) => (
            <option key={s} value={s}>
              {sportName[s] ?? s}
            </option>
          ))}
        </select>
      </div>
      {items.slice(0, page * 10).map((a) => (
        <ActivityRow key={a.id} activity={a} onClick={() => open(a.id)} />
      ))}
      {items.length === 0 && <p>Тренировок нет.</p>}
      {page * 10 < items.length && (
        <button className="outline" onClick={() => sp(page + 1)}>
          Следующая страница
        </button>
      )}
    </div>
  );
}
export function FitView({ fit }: { fit: FitActivity }) {
  const coordinates = fit.records.map((r) =>
    typeof r.position_lat === "number" && typeof r.position_long === "number"
      ? { lat: r.position_lat, lon: r.position_long }
      : null,
  );
  return (
    <>
      {coordinates.some(Boolean) && <RouteMap points={coordinates} />}
      <DaySeries
        label="Пульс на тренировке"
        unit="уд/мин"
        points={fit.records
          .filter((r) => typeof r.timestamp === "string")
          .map((r) => ({
            time: Date.parse(r.timestamp as string),
            value: typeof r.heart_rate === "number" ? r.heart_rate : null,
          }))}
      />
      {Object.entries(fit).map(([k, rows]) =>
        rows.length > 0 ? (
          <RawData
            key={k}
            title={
              (
                {
                  records: "Отсчёты",
                  sessions: "Сессии",
                  laps: "Круги",
                  sets: "Подходы",
                  lengths: "Отрезки",
                  zones: "Время в зонах",
                  workoutSteps: "Шаги тренировки",
                } as Record<string, string>
              )[k] ?? k
            }
            value={rows}
          />
        ) : null,
      )}
    </>
  );
}
export function RawData({ title, value }: { title: string; value: unknown }) {
  const [open, set] = useState(false),
    [limit, sl] = useState(15);
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>
        {title}
        {Array.isArray(value) ? " · " + value.length : ""}
      </summary>
      {open && (
        <>
          <pre>
            {JSON.stringify(
              Array.isArray(value) ? value.slice(0, limit) : value,
              null,
              2,
            )}
          </pre>
          {Array.isArray(value) && value.length > limit && (
            <button className="outline" onClick={() => sl(limit + 100)}>
              Показать ещё
            </button>
          )}
        </>
      )}
    </details>
  );
}
