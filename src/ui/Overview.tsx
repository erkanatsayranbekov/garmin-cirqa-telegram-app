"use client";
import {
  Activity as Pulse,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BatteryCharging,
  BedDouble,
  ChevronRight,
  Dumbbell,
  Footprints,
  Heart,
  Moon,
  Plus,
  SlidersHorizontal,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { Activity, Dashboard, Day, Detail, Point } from "../core/model";
import {
  clock,
  dateLabel,
  duration,
  fmt,
  number as val,
  range,
} from "../core/model";
import { formatted } from "../core/labels";
import { Sparkline } from "./Charts";
export const cards = ["battery", "sleep", "rhr", "steps", "hrv", "activity"];
export const cardNames: Record<string, string> = {
  battery: "Body Battery",
  sleep: "Сон",
  rhr: "Пульс в покое",
  steps: "Шаги",
  hrv: "Вариабельность пульса",
  activity: "Последняя тренировка",
};
export function TitleIcon({
  icon: Icon,
  color,
}: {
  icon: LucideIcon;
  color: string;
}) {
  return (
    <span className={"tileicon " + color}>
      <Icon size={19} strokeWidth={1.7} />
    </span>
  );
}
export function SportIcon({ sport }: { sport: string }) {
  return (
    <TitleIcon
      icon={
        sport === "strength_training"
          ? Dumbbell
          : sport === "walking"
            ? Footprints
            : Pulse
      }
      color="orange"
    />
  );
}
export function ActivityRow({
  activity: a,
  onClick,
}: {
  activity: Activity;
  onClick: () => void;
}) {
  return (
    <button className="activity-row" onClick={onClick}>
      <SportIcon sport={a.sport} />
      <span className="row-title">
        <strong>{a.name}</strong>
        <small>
          {dateLabel(a.day)}
          {a.start ? " · " + a.start.slice(11, 16) : ""}
        </small>
      </span>
      <span className="act-stat">
        {a.duration == null ? "—" : duration(a.duration)}
      </span>
      <span className="act-stat secondary">
        {formatted("activeCalories", a.calories)}
      </span>
      <ChevronRight size={17} />
    </button>
  );
}
function EnergyChart({ points }: { points: Point[] }) {
  const valid = points.filter((p) => p.value !== null);
  if (!valid.length)
    return <div className="no-chart">Нет отсчётов за этот день</div>;
  const first = points[0].time,
    last = points[points.length - 1].time;
  const x = (t: number) => 12 + (524 * (t - first)) / (last - first || 1),
    y = (v: number) => 115 - v * 1.01;
  // A preview curve is only used for explicit synthetic samples. Real min/max stay separate.
  const lines: string[][] = [];
  let line: string[] = [];
  points.forEach((p) => {
    if (p.value === null) {
      if (line.length) lines.push(line);
      line = [];
    } else line.push(x(p.time).toFixed(1) + "," + y(p.value).toFixed(1));
  });
  if (line.length) lines.push(line);
  const end = valid[valid.length - 1];
  return (
    <div className="energy-chart">
      <svg
        viewBox="0 0 550 124"
        preserveAspectRatio="none"
        role="img"
        aria-label={
          "Body Battery: " +
          valid.length +
          " измерений, последнее " +
          end.value +
          " в " +
          clock(end.time)
        }
      >
        <defs>
          <linearGradient id="energy-fill" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#c9b1ff" stopOpacity=".35" />
            <stop offset="1" stopColor="#b4a0ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[15, 65, 115].map((h) => (
          <line
            key={h}
            x1="0"
            x2="550"
            y1={h}
            y2={h}
            stroke="#d0c4fb"
            strokeOpacity=".18"
            strokeDasharray="3 5"
          />
        ))}
        {lines.map((coords, i) => (
          <g key={i}>
            <polygon
              fill="url(#energy-fill)"
              points={
                coords.join(" ") +
                " " +
                coords.at(-1)!.split(",")[0] +
                ",124 " +
                coords[0].split(",")[0] +
                ",124"
              }
            />
            <polyline
              vectorEffect="non-scaling-stroke"
              points={coords.join(" ")}
              stroke="#d5bfff"
              strokeWidth="3"
              strokeLinejoin="round"
              fill="none"
            />
          </g>
        ))}
        <circle
          cx={x(end.time)}
          cy={y(end.value!)}
          r="5"
          fill="#e9dbff"
          stroke="#745aad"
          strokeWidth="2"
        />
      </svg>
      <div className="energy-axis">
        {[0, 1, 2, 3].map((i) => (
          <span key={i}>{clock(first + ((last - first) * i) / 3)}</span>
        ))}
      </div>
    </div>
  );
}
function CardHeader({
  icon,
  color,
  title,
}: {
  icon: LucideIcon;
  color: string;
  title: string;
}) {
  return (
    <div className="card-head">
      <TitleIcon icon={icon} color={color} />
      <strong>{title}</strong>
      <ArrowUpRight size={16} className="open-icon" />
    </div>
  );
}
export function Overview({
  data,
  day,
  detail,
  visible,
  open,
  activity,
  nav,
  settings,
  demo,
}: {
  data: Dashboard;
  day: Day;
  detail: Detail | null;
  visible: string[];
  open: (id: string) => void;
  activity: (id: string) => void;
  nav: (s: string) => void;
  settings: () => void;
  demo: boolean;
}) {
  const has = (id: string) => visible.includes(id),
    n = (id: string) => val(day, id),
    battery = day.measured.battery ? n("battery") : null,
    top = battery ?? n("batteryMax");
  const snooze = n("sleep"),
    phases = [
      ["deep", "Глубокий", "#a694ff"],
      ["light", "Лёгкий", "#7966c8"],
      ["rem", "REM", "#d5beff"],
    ] as const;
  const phaseSum = phases.reduce((a, [id]) => a + (n(id) ?? 0), 0);
  const recent = data.activities.find((a) => a.day <= day.date);
  return (
    <>
      <div className="section-cap first">
        <h2>Восстановление</h2>
        <button className="text-button" onClick={settings}>
          <SlidersHorizontal size={15} /> Настроить
        </button>
      </div>
      <div className="hero-grid">
        {has("battery") && (
          <button className="card energy" onClick={() => open("battery")}>
            <div className="card-head">
              <span className="energy-symbol">
                <BatteryCharging size={22} />
              </span>
              <strong>Body Battery</strong>
              <ArrowUpRight size={17} className="open-icon" />
            </div>
            <div className="battery-value">
              <b>{top ?? "—"}</b>
              <span>/ 100</span>
            </div>
            <div className="hero-sub">
              {battery !== null
                ? day.measured.battery
                  ? "Уровень энергии в " + clock(day.measured.battery)
                  : "Последнее значение · время неизвестно"
                : n("batteryMax") !== null
                  ? "Максимум за день"
                  : "Уровень энергии"}
            </div>
            {demo || detail?.series.battery?.length ? (
              <EnergyChart points={detail?.series.battery ?? []} />
            ) : (
              <div className="energy-range">
                Диапазон за день{" "}
                <strong>
                  {n("batteryMin") ?? "—"} — {n("batteryMax") ?? "—"}
                </strong>
              </div>
            )}
            <div className="energy-footer">
              <span>
                <ArrowUpRight size={15} />
                <b>{n("charge") == null ? "—" : "+" + n("charge")}</b> Заряд
              </span>
              <i />
              <span>
                <ArrowDownRight size={15} />
                <b>
                  {n("drain") == null ? "—" : "−" + Math.abs(n("drain")!)}
                </b>{" "}
                Расход
              </span>
            </div>
          </button>
        )}
        {has("sleep") && (
          <button className="card sleep-card" onClick={() => open("sleep")}>
            <CardHeader icon={Moon} color="violet" title="Сон" />
            <div className="sleep-graphic">
              <svg viewBox="0 0 130 130" aria-hidden="true">
                <circle
                  cx="65"
                  cy="65"
                  r="53"
                  fill="none"
                  stroke="var(--track)"
                  strokeWidth="9"
                />
                {phases.map(([id, , c], i) => {
                  const prev = phases
                      .slice(0, i)
                      .reduce((a, [k]) => a + (n(k) ?? 0), 0),
                    p = phaseSum ? (n(id) ?? 0) / phaseSum : 0;
                  return p > 0 ? (
                    <circle
                      key={id}
                      cx="65"
                      cy="65"
                      r="53"
                      fill="none"
                      stroke={c}
                      strokeWidth="9"
                      pathLength="100"
                      strokeDasharray={Math.max(0, p * 100 - 1.8) + " 100"}
                      strokeDashoffset={(-prev / phaseSum) * 100}
                      transform="rotate(-90 65 65)"
                    />
                  ) : null;
                })}
              </svg>
              <div>
                <BedDouble size={18} />
                <strong>
                  {snooze == null
                    ? "—"
                    : Math.floor(snooze / 3600) +
                      "ч " +
                      Math.round((snooze % 3600) / 60) +
                      "м"}
                </strong>
                <small>всего сна</small>
              </div>
            </div>
            <div className="sleep-legend">
              {phases.map(([id, label, c]) => (
                <span key={id}>
                  <i style={{ background: c }} />
                  {label}
                  <b>
                    {n(id) == null ? "—" : Math.round(n(id)! / 60) + " мин"}
                  </b>
                </span>
              ))}
            </div>
          </button>
        )}
      </div>
      <div className="section-cap">
        <h2>Показатели дня</h2>
        <button className="text-button" onClick={() => nav("catalog")}>
          Все показатели <ArrowRight size={15} />
        </button>
      </div>
      <div className="metric-grid">
        {(
          [
            ["rhr", "Пульс в покое", "уд/мин", Heart, "rose", "#f18c9e"],
            ["steps", "Шаги", "шагов", Footprints, "green", "#b5dc86"],
            ["hrv", "Вариабельность пульса", "мс", Pulse, "blue", "#83c7ea"],
          ] as const
        )
          .filter(([id]) => has(id))
          .map(([id, label, unit, icon, color, line]) => (
            <button key={id} className="card compact" onClick={() => open(id)}>
              <CardHeader icon={icon} color={color} title={label} />
              <div className="mini-value">
                <b>{n(id) == null ? "—" : fmt.format(n(id)!)}</b>
                <span>{unit}</span>
              </div>
              <div className="mini-bottom">
                {id === "steps" ? (
                  <>
                    <div className="steps-track">
                      <div
                        style={{
                          width:
                            Math.min(
                              100,
                              ((n("steps") ?? 0) /
                                (n("stepGoal") || Infinity)) *
                                100,
                            ) + "%",
                        }}
                      />
                    </div>
                    <small>
                      Цель{" "}
                      {n("stepGoal") !== null
                        ? fmt.format(n("stepGoal")!)
                        : "—"}
                    </small>
                  </>
                ) : (
                  <>
                    <Sparkline
                      values={range(day.date, 7).map((d) =>
                        val(
                          data.days.find((v) => v.date === d),
                          id,
                        ),
                      )}
                      color={line}
                      label={label}
                    />
                    <small>7 дней</small>
                  </>
                )}
              </div>
            </button>
          ))}
      </div>
      {has("activity") && (
        <>
          <div className="section-cap">
            <h2>Последняя тренировка</h2>
            <button className="text-button" onClick={() => nav("activities")}>
              Все активности <ArrowRight size={15} />
            </button>
          </div>
          <div className="card list-card">
            {recent ? (
              <ActivityRow
                activity={recent}
                onClick={() => activity(recent.id)}
              />
            ) : (
              <div className="empty">Тренировок за этот период нет.</div>
            )}
          </div>
        </>
      )}
      {visible.length === 0 && (
        <button className="primary" onClick={settings}>
          <Plus size={15} /> Добавить карточки
        </button>
      )}
    </>
  );
}
