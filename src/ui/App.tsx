"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity as Pulse,
  ArrowLeft,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  ChevronRight,
  Compass,
  Dumbbell,
  FlaskConical,
  Grid2X2,
  Layers3,
  LayoutDashboard,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Watch,
} from "lucide-react";
import {
  blank,
  civil,
  clock,
  dateLabel,
  reasons,
  shift,
  type ActivityDetail,
  type Dashboard,
  type Detail,
  type Metric,
} from "../core/model";
import {readSnapshot,readSnapshotDetails} from "../core/snapshot";
import { demoDate, demoDetail, demoOverview } from "../core/demo";
import { formatted, labels } from "../core/labels";
import type { FitActivity } from "../garmin/fit";
import { ActivityRow, cards, cardNames, Overview } from "./Overview";
import {
  Activities,
  Catalog,
  FitView,
  MetricPage,
  RawData,
  Trends,
} from "./Views";
type View =
  | "today"
  | "trends"
  | "activities"
  | "catalog"
  | "metric"
  | "activity"
  | "settings"
  | "day";
type Page = { view: View; day: string; id: string };
type Mode = "snapshot" | "preview" | "demo" | "auth" | "live" | "denied";
type Tg = {
  initData: string;
  colorScheme: string;
  viewportStableHeight: number;
  safeAreaInset?: { top: number; bottom: number };
  contentSafeAreaInset?: { top: number; bottom: number };
  ready: () => void;
  expand: () => void;
  onEvent: (s: string, f: () => void) => void;
  offEvent: (s: string, f: () => void) => void;
  BackButton: {
    show: () => void;
    hide: () => void;
    onClick: (f: () => void) => void;
    offClick: (f: () => void) => void;
  };
};
declare global {
  interface Window {
    Telegram?: { WebApp: Tg };
  }
}
const initial: Page = { view: "today", day: demoDate, id: "sleep" };
const navItems = [
  ["today", "Сегодня", LayoutDashboard],
  ["trends", "Тренды", ChartNoAxesColumnIncreasing],
  ["activities", "Активности", Dumbbell],
  ["catalog", "Все показатели", Grid2X2],
] as const;
const seed: Metric[] = Object.entries(labels).map(
  ([id, [label, english, group, unit, aggregation]]) => ({
    id,
    label,
    english,
    group,
    unit,
    aggregation,
    family: id,
    path: "—",
    type: "number",
    endpoint: "—",
    origin: "Garmin Connect",
    device: "Демонстрационный пример",
    evidence: "Синтетические данные",
    grain: "день",
  }),
);
const snapshotKey="cirqa:local-file:v1";
const themeKey = "cirqa:theme";
const emptyDashboard = (today: string): Dashboard => ({
  today,
  days: [],
  activities: [],
  retrieved: null,
  statuses: {},
});
async function api<T>(path: string, post?: unknown): Promise<T> {
  const r = await fetch("/api/" + path, {
    cache: "no-store",
    credentials: "same-origin",
    ...(post !== undefined
      ? {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Cirqa-Request": "1",
          },
          body: JSON.stringify(post),
        }
      : {}),
  });
  if (!r.ok) {
    const obj = await r.json().catch(() => ({}));
    throw new Error(obj.error ?? (r.status === 409 ? "busy" : "temporary"));
  }
  return r.json();
}
const fail = (err: unknown) =>
  err instanceof Error
    ? (reasons[err.message as keyof typeof reasons] ??
      (err.message === "busy"
        ? "Синхронизация уже выполняется"
        : "Не удалось получить данные"))
    : "Ошибка загрузки";
function Logo() {
  return (
    <div className="brand">
      <span className="brand-symbol">
        <i />
        <i />
        <i />
      </span>
      <b>CIRQA</b>
    </div>
  );
}
export default function App() {
  const sample = useMemo(demoOverview, []),
    [data, setData] = useState(sample),
    [mode, sm] = useState<Mode>("preview"),
    [page, sp] = useState(initial),
    [list, sl] = useState(seed),
    [detail, sd] = useState<Detail | null>(null),
    [err, se] = useState(""),
    [notice, sn] = useState(""),
    [busy, sb] = useState(false),
    [shown, sc] = useState(cards),
    [theme, st] = useState("auto"),
    [work, sw] = useState<ActivityDetail | null>(null),
    [fit, sf] = useState<FitActivity | null>(null),
    [tg, stg] = useState<Tg | null>(null),
    [fitBusy, sfb] = useState(false),
    [catalogError, setCatalogError] = useState(false);
  const demo = mode === "demo" || mode === "preview";
  const [localBrowser,setLocalBrowser]=useState(false);
  const [snapshotDetails,setSnapshotDetails]=useState<Record<string,Detail>>({});
  function useSnapshot(text:string){
    const data=readSnapshot(text);setSnapshotDetails(readSnapshotDetails(text));setData(data);sm("snapshot");
    sp({...initial,day:data.days[data.days.length-1].date});se("");sn("");
  }
  async function openFile(file?:File){
    if(!file)return;
    try{if(file.size>2_000_000)throw Error("size");const text=await file.text();useSnapshot(text);try{sessionStorage.setItem(snapshotKey,text)}catch{}}
    catch {sn("Не удалось прочитать файл сводки Garmin.")}
  }
  useEffect(() => {
    let gone = false;
    let cleanup = () => {};
    const loadCatalog = () =>
      api<Metric[]>("catalog")
        .then((m) => {
          if (!gone) {
            sl(m);
            setCatalogError(false);
          }
        })
        .catch(() => {
          if (!gone) setCatalogError(true);
        });
    void loadCatalog();
    async function setup() {
      const inTelegram =
        /tgWebAppData=/.test(location.hash) ||
        Boolean(window.Telegram?.WebApp?.initData) ||
        sessionStorage.getItem("cirqa:telegram") === "1";
      if (!inTelegram) {
        const local=["localhost","127.0.0.1"].includes(location.hostname);
        setLocalBrowser(local);
        const file=local?sessionStorage.getItem(snapshotKey):null;
        if(file){try{useSnapshot(file);return}catch{sessionStorage.removeItem(snapshotKey)}}
        if (sessionStorage.getItem("cirqa:demo") === "1") sm("demo");
        return;
      }
      sm("auth");
      sessionStorage.setItem("cirqa:telegram", "1");
      setData(emptyDashboard(civil()));
      try {
        if (!window.Telegram?.WebApp) {
          await new Promise<void>((ok, no) => {
            const el = document.createElement("script");
            el.src = "https://telegram.org/js/telegram-web-app.js";
            el.onload = () => ok();
            el.onerror = no;
            document.head.appendChild(el);
          });
        }
        const app = window.Telegram!.WebApp;
        if (!app) throw Error("access");
        if (gone) return;
        app.ready();
        app.expand();
        stg(app);
        const viewport = () => {
          const root = document.documentElement;
          root.style.setProperty(
            "--tg-height",
            app.viewportStableHeight + "px",
          );
          root.style.setProperty(
            "--tg-bottom",
            Math.max(
              app.safeAreaInset?.bottom ?? 0,
              app.contentSafeAreaInset?.bottom ?? 0,
            ) + "px",
          );
          root.style.setProperty(
            "--tg-top",
            Math.max(
              app.safeAreaInset?.top ?? 0,
              app.contentSafeAreaInset?.top ?? 0,
            ) + "px",
          );
          root.dataset.tgTheme = app.colorScheme;
        };
        viewport();
        for (const name of [
          "viewportChanged",
          "themeChanged",
          "safeAreaChanged",
          "contentSafeAreaChanged",
        ])
          app.onEvent(name, viewport);
        cleanup = () => {
          for (const name of [
            "viewportChanged",
            "themeChanged",
            "safeAreaChanged",
            "contentSafeAreaChanged",
          ])
            app.offEvent(name, viewport);
        };
        let result: Dashboard;
        try {
          result = await api<Dashboard>("overview");
        } catch {
          await api("auth", { initData: app.initData });
          result = await api<Dashboard>("overview");
        }
        if (!gone) {
          setData(result);
          sp({ ...initial, day: result.today });
          sm("live");
        }
      } catch (e) {
        if (!gone) {
          sm("denied");
          se(fail(e));
        }
      }
    }
    void setup();
    st(localStorage.getItem(themeKey) || "auto");
    return () => {
      gone = true;
      cleanup();
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(themeKey, theme);
  }, [theme]);
  useEffect(() => {
    try {
      const stored = JSON.parse(
        localStorage.getItem("cirqa:cards:" + (demo ? "demo" : "owner")) ??
          "null",
      );
      sc(
        Array.isArray(stored) ? stored.filter((s) => cards.includes(s)) : cards,
      );
    } catch {
      sc(cards);
    }
  }, [demo]);
  const go = useCallback(
    (view: View, id = page.id, day = page.day) => {
      const next = { view, id, day };
      history.pushState(
        { cirqa: next },
        "",
        "#" + new URLSearchParams({ view, id, day }),
      );
      sp(next);
      se("");
      sn("");
      window.scrollTo(0, 0);
    },
    [page],
  );
  useEffect(() => {
    const pop = (e: PopStateEvent) => {
      sp(e.state?.cirqa ?? { ...initial, day: data.today });
      se("");
      sn("");
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [data.today]);
  useEffect(() => {
    if (!tg) return;
    const back = () => history.back();
    if (page.view === "today") tg.BackButton.hide();
    else tg.BackButton.show();
    tg.BackButton.onClick(back);
    return () => tg.BackButton.offClick(back);
  }, [tg, page.view]);
  const day = data.days.find((d) => d.date === page.day) ?? blank(page.day);
  const selected =
    list.find((m) => m.id === page.id) ?? seed.find((m) => m.id === page.id);
  const record = data.activities.find((a) => a.id === page.id);
  useEffect(() => {
    let alive = true;
    sd(null);
    se("");
    sw(null);
    sf(null);
    sfb(false);
    if (demo) {
      if (["metric", "today", "day"].includes(page.view))
        sd(demoDetail(page.day));
      return;
    }
    if(mode==="snapshot"){sd(snapshotDetails[page.day]??null);return}
    if (mode !== "live") return;
    if (page.view === "metric")
      api<Detail>(
        "metric?" + new URLSearchParams({ id: page.id, day: page.day }),
      )
        .then((r) => {
          if (alive) sd(r);
        })
        .catch((e) => {
          if (alive) se(fail(e));
        });
    if (page.view === "activity")
      api<ActivityDetail>("activities/" + page.id)
        .then((r) => {
          if (alive) sw(r);
        })
        .catch((e) => {
          if (alive) se(fail(e));
        });
    return () => {
      alive = false;
    };
  }, [page, demo, mode,snapshotDetails]);
  function enterDemo() {
    sessionStorage.removeItem(snapshotKey);sm("demo");
    setData(sample);
    sp(initial);
    sessionStorage.setItem("cirqa:demo", "1");
    sn("");
    se("");
  }
  async function sync() {
    if(mode==="snapshot"){document.getElementById("snapshot-file")?.click();return}
    if (busy) return;
    sb(true);
    sn("");
    try {
      if (demo) {
        sn("Демоданные зафиксированы на 10 ноября.");
        return;
      }
      const r = await api<{ statuses: Dashboard["statuses"] }>("sync", {});
      const updated = await api<Dashboard>("overview");
      setData(updated);
      sn(
        Object.values(r.statuses).some((v) => v !== "ok")
          ? "Обновлено частично. Статус источников доступен в настройках."
          : "Обновление завершено.",
      );
    } catch (e) {
      sn(fail(e));
    } finally {
      sb(false);
    }
  }
  const nav = (s: string) => go(s as View),
    open = (id: string) => go("metric", id),
    openWorkout = (id: string) => go("activity", id),
    toDay = (day: string, id = page.id) => go("day", id, day);
  const names: Record<View, string> = {
    today: page.day === data.today ? "Сегодня" : "Обзор дня",
    trends: "Тренды",
    activities: "Активности",
    catalog: "Все показатели",
    metric: selected?.label ?? "Показатель",
    activity: record?.name ?? "Тренировка",
    settings: "Настройки",
    day: "Обзор дня",
  };
  const currentNav =
    page.view === "day"
      ? "today"
      : page.view === "metric"
        ? "catalog"
        : page.view === "activity"
          ? "activities"
          : page.view;
  async function loadFit() {
    if (!record) return;
    sfb(true);
    se("");
    try {
      if (demo) {
        const ts = Date.parse(record.start!);
        sf({
          records: [0, 1, 2, 3, 4, 5].map((i) => ({
            timestamp: new Date(ts + i * 120000).toISOString(),
            heart_rate: 95 + (i % 4) * 8,
          })),
          sessions: [],
          laps: [],
          lengths: [],
          sets: [],
          zones: [],
          workoutSteps: [],
        });
      } else sf(await api<FitActivity>("fit/" + record.id));
    } catch (e) {
      se(fail(e));
    } finally {
      sfb(false);
    }
  }
  return (
    <div className="shell">
      <aside className="sidebar">
        <Logo />
        <nav aria-label="Разделы">
          {navItems.map(([key, label, Icon]) => (
            <button
              className={currentNav === key ? "nav-item active" : "nav-item"}
              key={key}
              onClick={() =>
                go(
                  key,
                  key === "trends" ? "sleep" : page.id,
                  key === "today" ? data.today : page.day,
                )
              }
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
        </nav>
        <div className="side-bottom">
          <button className="nav-item" onClick={() => nav("settings")}>
            <Settings2 size={18} />
            Настройки
          </button>
          <div className="device">
            <Watch size={21} />
            <span>
              <strong>Garmin CIRQA</strong>
              <small>{demo ? "Демоустройство" : "Garmin Connect"}</small>
            </span>
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <span className="crumb">
            <Layers3 size={16} /> Личный кабинет <ChevronRight size={13} />{" "}
            <b>
              {navItems.find((x) => x[0] === currentNav)?.[1] ?? "Настройки"}
            </b>
          </span>
          <span className="mobile-logo">
            <Logo />
          </span>
          <div className="top-actions">
            {localBrowser&&<label className="demo-chip" style={{cursor:"pointer"}}>Открыть сводку<input id="snapshot-file" type="file" accept=".json,application/json" hidden onChange={e=>{void openFile(e.target.files?.[0]);e.target.value=""}}/></label>}
            {demo ? (
              <button
                className="demo-chip"
                onClick={mode === "preview" ? enterDemo : () => nav("settings")}
              >
                <FlaskConical size={14} />
                {mode === "preview" ? "Открыть демо" : "Деморежим"}
              </button>
            ) : (
              <span className="demo-chip">
                <ShieldCheck size={14} />
                {mode === "snapshot" ? "Мои данные" : mode === "live" ? "Личный доступ" : "Telegram"}
              </span>
            )}
            <button
              className="top-icon"
              aria-label="Настройки"
              onClick={() => nav("settings")}
            >
              <Settings2 size={18} />
            </button>
          </div>
        </header>
        <div className="content">
          {mode === "auth" || mode === "denied" ? (
            <div className="card panel">
              <h1>
                {mode === "auth"
                  ? "Проверка доступа"
                  : "Личный кабинет недоступен"}
              </h1>
              <p>{mode === "auth" ? "Проверяется запуск Telegram." : err}</p>
              {mode === "denied" && (
                <button className="primary" onClick={enterDemo}>
                  Открыть демо
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="title-row">
                <div>
                  {["metric", "activity", "day", "settings"].includes(
                    page.view,
                  ) && (
                    <button
                      className="back"
                      onClick={() =>
                        history.state?.cirqa ? history.back() : go("today")
                      }
                    >
                      <ArrowLeft size={15} /> Назад
                    </button>
                  )}
                  <h1>{names[page.view]}</h1>
                  <p className="date-line">
                    {dateLabel(page.day, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    }).replace(" г.", "")}
                  </p>
                </div>
                <div className="date-control">
                  <CalendarDays size={16} />
                  <span>Выбрать день</span>
                  <ChevronDown size={13} />
                  <input
                    aria-label="Выбрать день"
                    type="date"
                    min={shift(data.today, -179)}
                    max={data.today}
                    value={page.day}
                    onChange={(e) => {
                      if (e.target.value) toDay(e.target.value);
                    }}
                  />
                </div>
              </div>
              {demo && (
                <div className="status-line">
                  <span className="status-dot" />
                  Синтетические данные<span className="divider-dot">·</span>
                  Получены {data.retrieved ? clock(data.retrieved) : "—"}
                </div>
              )}
              {!demo && (
                <div className="status-line">
                  {data.sync ? data.sync+" · " : ""}Получены{" "}
                  {data.retrieved
                    ? new Date(data.retrieved).toLocaleString("ru-RU", {
                        timeZone: "Asia/Almaty",
                      })
                    : "—"}
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={sync}
                  >
                    <RefreshCw size={13} />
                    {mode==="snapshot"?"Заменить файл":busy ? "Обновление…" : "Обновить"}
                  </button>
                </div>
              )}
              {notice && (
                <p className="notice" role="status">
                  {notice}
                </p>
              )}
              {page.view === "today" && (
                <Overview
                  data={data}
                  day={day}
                  detail={detail}
                  visible={shown}
                  open={open}
                  activity={openWorkout}
                  nav={nav}
                  settings={() => nav("settings")}
                  demo={demo}
                />
              )}
              {page.view === "day" && (
                <div className="stack">
                  <div className="card panel">
                    <h2>Измерения за день</h2>
                    {seed
                      .filter((m) => m.id in day.values)
                      .map((m) => (
                        <button
                          className="data-row"
                          key={m.id}
                          onClick={() => open(m.id)}
                        >
                          <strong>{m.label}</strong>
                          <span>
                            {formatted(m.id, day.values[m.id])}{" "}
                            <ChevronRight size={14} />
                          </span>
                        </button>
                      ))}
                    {Object.keys(day.values).length === 0 && (
                      <p>Нет измерений за день.</p>
                    )}
                  </div>
                  <div className="card panel">
                    <h2>Тренировки</h2>
                    {data.activities
                      .filter((a) => a.day === page.day)
                      .map((a) => (
                        <ActivityRow
                          key={a.id}
                          activity={a}
                          onClick={() => openWorkout(a.id)}
                        />
                      ))}
                    {!data.activities.some((a) => a.day === page.day) && (
                      <p>Тренировок нет.</p>
                    )}
                  </div>
                </div>
              )}
              {page.view === "trends" && (
                <Trends
                  data={data}
                  day={page.day}
                  initial={page.id}
                  list={list}
                  choose={toDay}
                />
              )}
              {page.view === "catalog" && (
                <>
                  {catalogError && (
                    <p className="notice">
                      Полный каталог недоступен.{" "}
                      <button
                        onClick={() =>
                          api<Metric[]>("catalog")
                            .then((m) => {
                              sl(m);
                              setCatalogError(false);
                            })
                            .catch(() => setCatalogError(true))
                        }
                      >
                        Повторить
                      </button>
                    </p>
                  )}
                  <Catalog list={list} data={data} open={open} />
                </>
              )}
              {page.view === "metric" && selected && (
                <MetricPage
                  m={selected}
                  day={day}
                  data={data}
                  detail={detail}
                  detailError={err}
                  toDay={(d) => go("metric", page.id, d)}
                  trend={() => go("trends", page.id)}
                />
              )}
              {page.view === "activities" && (
                <Activities all={data.activities} open={openWorkout} />
              )}
              {page.view === "activity" && record && (
                <div className="stack">
                  <div className="card panel">
                    <h2>Сводка тренировки</h2>
                    {[
                      ["Длительность", formatted("sleep", record.duration)],
                      ["Калории", formatted("activeCalories", record.calories)],
                      ["Средний пульс", formatted("rhr", record.heartRate)],
                      ["Дистанция", formatted("distance", record.distance)],
                    ].map(([k, v]) => (
                      <div className="data-row" key={k}>
                        <span>{k}</span>
                        <b>{v}</b>
                      </div>
                    ))}
                    {work && (
                      <>
                        <RawData
                          title="Поля тренировки Garmin"
                          value={work.fields}
                        />
                        {work.workouts != null && (
                          <RawData
                            title="План и упражнения"
                            value={work.workouts}
                          />
                        )}{" "}
                        {work.issues?.map((i, k) => (
                          <p key={k}>{reasons[i as keyof typeof reasons]}</p>
                        ))}
                      </>
                    )}
                  </div>
                  <div className="card panel">
                    <h2>Запись FIT</h2>
                    {fit ? (
                      <FitView fit={fit} />
                    ) : (
                      <button
                        className="outline"
                        onClick={loadFit}
                        disabled={fitBusy}
                      >
                        {fitBusy ? "Загрузка…" : "Открыть отсчёты и круги"}
                      </button>
                    )}
                    {err && <p>{err}</p>}
                  </div>
                </div>
              )}
              {page.view === "settings" && (
                <div className="stack">
                  <div className="card panel">
                    <h2>Карточки на главной</h2>
                    {cards.map((id) => (
                      <label className="check" key={id}>
                        <input
                          type="checkbox"
                          checked={shown.includes(id)}
                          onChange={(e) => {
                            const items = e.target.checked
                              ? [...shown, id]
                              : shown.filter((v) => v !== id);
                            sc(items);
                            localStorage.setItem(
                              "cirqa:cards:" + (demo ? "demo" : "owner"),
                              JSON.stringify(items),
                            );
                          }}
                        />
                        {cardNames[id]}
                      </label>
                    ))}
                  </div>
                  <div className="card panel">
                    <h2>Оформление</h2>
                    <select
                      aria-label="Тема"
                      value={theme}
                      onChange={(e) => st(e.target.value)}
                    >
                      <option value="auto">По теме Telegram</option>
                      <option value="dark">Тёмная</option>
                      <option value="light">Светлая</option>
                    </select>
                  </div>
                  <div className="card panel">
                    <h2>Источник</h2>
                    <p>
                      {demo
                        ? "Деморежим. Все измерения синтетические."
                        : (data.sync??"Garmin Connect Personal API")+" · Asia/Almaty"}
                    </p>
                    {mode==="snapshot"&&<button className="outline" onClick={enterDemo}>Закрыть личную сводку</button>}
                    {Object.entries(data.statuses).map(([f, s]) => (
                      <p key={f}>
                        {f} · {reasons[s]}
                      </p>
                    ))}
                    <button className="outline" disabled={busy} onClick={sync}>
                      <RefreshCw size={15} /> {mode==="snapshot"?"Заменить файл":"Обновить данные"}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      <nav className="bottom-nav" aria-label="Мобильная навигация">
        {navItems.map(([key, label, Icon]) => (
          <button
            key={key}
            className={currentNav === key ? "active" : ""}
            onClick={() =>
              go(
                key,
                key === "trends" ? "sleep" : page.id,
                key === "today" ? data.today : page.day,
              )
            }
          >
            <Icon size={20} />
            <span>{key === "catalog" ? "Показатели" : label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
