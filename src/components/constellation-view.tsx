import { useEffect, useMemo, useRef, useState } from "react";
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CatalogPayload, Lang } from "@/lib/catalog/types";
import { getDict, groupLabel } from "@/lib/i18n";
import { StatusChip } from "@/components/ukraine-board";
import { formatClimbRate } from "@/lib/orbit/climb-rate";
import { useSelection } from "@/lib/selection";
import { cn } from "@/lib/cn";
import { getObjectsConfig } from "@/lib/catalog/build";
import {
  batchColor,
  chartObjects,
  legendGroups,
  raisedKindBreakdown,
} from "@/lib/catalog/constellation-chart";
import { sortConstellationRows, type ConstellationSort } from "@/lib/catalog/table-sort";
import { SortHeader } from "@/components/sort-header";
import { rowKeyAction } from "@/lib/a11y/row-keys";

export function ConstellationView({ lang, catalog }: { lang: Lang; catalog: CatalogPayload }) {
  const t = getDict(lang);
  const cfg = getObjectsConfig();
  const [showReentered, setShowReentered] = useState(false);
  const [includeExperimental, setIncludeExperimental] = useState(false);
  const [group, setGroup] = useState<string>("all");
  const [sort, setSort] = useState<ConstellationSort | null>(null);
  const select = useSelection((s) => s.select);
  const selected = useSelection((s) => s.norad);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const [roving, setRoving] = useState(0);
  const moveFocus = useRef(false);

  const onOrbit = catalog.objects.filter(
    (o) => o.status !== "decayed" && o.status !== "missing" && o.status !== "reentering",
  );
  const raised = onOrbit.filter((o) => o.status === "raised");
  const climbing = onOrbit.filter((o) => o.status === "climbing");
  const stuck = onOrbit.filter((o) => o.status === "stuck");
  const pending = onOrbit.filter((o) => o.status === "pending");
  const reentering = catalog.objects.filter((o) => o.status === "reentering");
  const decayed = catalog.objects.filter((o) => o.status === "decayed");
  const raisedSplit = raisedKindBreakdown(onOrbit, cfg.groups);
  const batches = legendGroups(cfg.groups);

  const rows = useMemo(() => {
    const filtered = catalog.objects.filter((o) => {
      if (!showReentered && o.status === "decayed") return false;
      if (group !== "all" && o.group !== group) return false;
      return true;
    });
    return sortConstellationRows(filtered, sort, (id) => groupLabel(lang, id, id), lang);
  }, [catalog, showReentered, group, sort, lang]);

  const points = useMemo(() => {
    const now = Date.now();
    return chartObjects(rows, { group, includeExperimental, groups: cfg.groups })
      .filter((o) => o.approxAltitudeKm != null && o.launchDate)
      .map((o) => {
        const days = (now - Date.parse(o.launchDate + "T00:00:00Z")) / 86400000;
        return {
          norad: o.norad,
          name: o.name,
          group: o.group,
          days: Number(days.toFixed(1)),
          alt: Number(o.approxAltitudeKm!.toFixed(1)),
          rate: formatClimbRate(o.climbKmPerDay ?? Number.NaN),
          fill: batchColor(o.group, cfg.groups),
        };
      });
  }, [rows, group, includeExperimental, cfg.groups]);

  const xDomain = useMemo(() => {
    if (points.length === 0) return [0, 30] as [number, number];
    const days = points.map((point) => point.days);
    const min = Math.min(...days);
    const max = Math.max(...days);
    const pad = Math.max(4, (max - min) * 0.06);
    return [Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)] as [number, number];
  }, [points]);

  const rowIndex = Math.min(roving, Math.max(0, rows.length - 1));

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    rowRefs.current[rowIndex]?.focus();
  }, [rowIndex]);

  const onRowKey = (index: number, key: string, norad: number) => {
    const action = rowKeyAction(key, index, rows.length);
    if (action.type === "move") {
      moveFocus.current = true;
      setRoving(action.index);
      return true;
    }
    if (action.type === "select") {
      select(norad);
      return true;
    }
    return false;
  };

  const onChartKey = (key: string) => {
    const current = points.findIndex((p) => p.norad === selected);
    const action = rowKeyAction(key, current < 0 ? 0 : current, points.length);
    if (action.type !== "move" && action.type !== "select") return false;
    const index = action.type === "move" ? action.index : Math.max(0, current);
    const hit = points[index];
    if (hit) select(hit.norad);
    return true;
  };

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-sm font-medium">{t.constellation.title}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label={t.constellation.onOrbit} value={onOrbit.length} />
        <Stat
          label={t.constellation.raised}
          value={raised.length}
          detail={t.constellation.raisedBreakdown
            .replaceAll("{production}", String(raisedSplit.production))
            .replaceAll("{experimental}", String(raisedSplit.experimental))}
        />
        <Stat label={t.constellation.climbing} value={climbing.length} />
        <Stat label={t.constellation.stuck} value={stuck.length} />
        <Stat label={t.constellation.pending} value={pending.length} />
        <Stat label={t.constellation.reentering} value={reentering.length} />
        <Stat label={t.constellation.decayed} value={decayed.length} />
        <Stat
          label={t.constellation.groups}
          value={cfg.groups.filter((g) => g.id !== "unassigned").length}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            name="show-reentered"
            checked={showReentered}
            onChange={(e) => setShowReentered(e.target.checked)}
          />
          {t.constellation.showReentered}
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            name="include-experimental"
            checked={includeExperimental}
            onChange={(e) => setIncludeExperimental(e.target.checked)}
          />
          {t.constellation.includeExperimental}
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          {t.constellation.filterGroup}
          <select
            className="control-select w-auto min-w-48"
            name="launch-group"
            autoComplete="off"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            <option value="all">{t.constellation.allGroups}</option>
            {cfg.groups
              .filter((g) => g.id !== "unassigned")
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label[lang]}
                </option>
              ))}
          </select>
        </label>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-3">
        <ul className="mb-3 flex flex-wrap gap-x-3 gap-y-2" aria-label={t.constellation.legend}>
          {batches.map((batch) => (
            <li key={batch.id} className="flex items-center gap-1.5 text-xs text-muted">
              <span
                aria-hidden="true"
                className="inline-block size-2.5 shrink-0 rounded-full"
                style={{ background: batchColor(batch.id, cfg.groups) }}
              />
              {batch.label[lang]}
            </li>
          ))}
        </ul>
        <div
          className="h-[280px] w-full sm:h-[320px]"
          tabIndex={0}
          role="group"
          aria-label={t.constellation.chart}
          onKeyDown={(e) => {
            if (onChartKey(e.key)) e.preventDefault();
          }}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 12, right: 12, bottom: 28, left: 8 }}>
              <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" />
              <XAxis
                type="number"
                dataKey="days"
                name="days"
                domain={xDomain}
                stroke="var(--color-muted)"
                tick={{ fill: "var(--color-muted)", fontSize: 11 }}
                label={{
                  value: t.constellation.xAxis,
                  position: "insideBottom",
                  offset: -16,
                  fill: "var(--color-muted)",
                  fontSize: 11,
                }}
              />
              <YAxis
                type="number"
                dataKey="alt"
                name="alt"
                stroke="var(--color-muted)"
                tick={{ fill: "var(--color-muted)", fontSize: 11 }}
                domain={[180, 880]}
                label={{
                  value: t.constellation.yAxis,
                  angle: -90,
                  position: "insideLeft",
                  fill: "var(--color-muted)",
                  fontSize: 11,
                }}
              />
              <Tooltip
                cursor={{ stroke: "var(--color-border-strong)" }}
                content={({ payload }) => {
                  const p = payload?.[0]?.payload as
                    | {
                        name: string;
                        norad: number;
                        days: number;
                        alt: number;
                        rate: string | null;
                      }
                    | undefined;
                  if (!p) return null;
                  return (
                    <div className="rounded-[var(--radius-sm)] border border-border bg-elevated px-2 py-1.5 text-xs">
                      {p.name} · {p.norad}
                      <br />
                      {p.days.toFixed(0)} d · {p.alt.toFixed(0)} km
                      {p.rate ? ` · ${p.rate} ${t.units.kmPerDay}` : ""}
                    </div>
                  );
                }}
              />
              {cfg.groups.map((g) => {
                const data = points.filter((p) => p.group === g.id);
                if (data.length === 0) return null;
                return (
                  <Scatter
                    key={g.id}
                    name={g.label[lang]}
                    data={data}
                    fill={batchColor(g.id, cfg.groups)}
                    onClick={(d: { norad?: number }) => {
                      if (d?.norad) select(d.norad);
                    }}
                  />
                );
              })}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 max-w-[75ch] text-xs text-muted">{t.constellation.caption}</p>
      </div>

      <div className="overflow-x-auto rounded-[var(--radius-md)] border border-border">
        <table className="w-full min-w-[1080px] border-collapse text-left text-sm">
          <thead className="bg-elevated text-[11px] uppercase tracking-[0.12em] text-muted">
            <tr>
              <SortHeader
                label={t.constellation.table.name}
                column="name"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={t.constellation.table.norad}
                column="norad"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={t.constellation.table.group}
                column="group"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={t.constellation.table.status}
                column="status"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={t.constellation.table.alt}
                column="alt"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={t.constellation.table.rate}
                column="rate"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={t.constellation.table.inc}
                column="inc"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={t.constellation.table.period}
                column="period"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={t.constellation.table.perigee}
                column="perigee"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={t.constellation.table.apogee}
                column="apogee"
                sort={sort}
                onSort={setSort}
              />
              <SortHeader
                label={t.constellation.table.epoch}
                column="epoch"
                sort={sort}
                onSort={setSort}
              />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={row.norad}
                ref={(node) => {
                  rowRefs.current[index] = node;
                }}
                tabIndex={index === rowIndex ? 0 : -1}
                aria-selected={selected === row.norad}
                onClick={() => {
                  moveFocus.current = true;
                  setRoving(index);
                  select(row.norad);
                }}
                onKeyDown={(e) => {
                  if (onRowKey(index, e.key, row.norad)) e.preventDefault();
                }}
                className={cn(
                  "cursor-pointer border-t border-border hover:bg-elevated",
                  selected === row.norad && "bg-elevated",
                )}
              >
                <td className="px-3 py-2">
                  {row.name}
                  {row.stale ? (
                    <span className="ml-2 text-[10px] uppercase text-status-stale">
                      {t.status.stale}
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2 font-mono text-xs">{row.norad}</td>
                <td className="px-3 py-2 text-xs">{groupLabel(lang, row.group, row.group)}</td>
                <td className="px-3 py-2">
                  <StatusChip
                    lang={lang}
                    status={row.status}
                    detail={
                      row.status === "decayed"
                        ? row.decayDate
                        : row.status === "reentering" && row.epoch
                          ? row.epoch.slice(0, 10)
                          : null
                    }
                  />
                </td>
                <td className="px-3 py-2 font-mono text-xs tabular">
                  {row.approxAltitudeKm != null ? row.approxAltitudeKm.toFixed(0) : "—"}
                </td>
                <td className="px-3 py-2 font-mono text-xs tabular text-muted">
                  {formatClimbRate(row.climbKmPerDay ?? Number.NaN)
                    ? `${formatClimbRate(row.climbKmPerDay ?? Number.NaN)} ${t.units.kmPerDay}`
                    : "—"}
                </td>
                <td className="px-3 py-2 font-mono text-xs tabular">
                  {row.inclinationDeg != null ? row.inclinationDeg.toFixed(2) : "—"}
                </td>
                <td className="px-3 py-2 font-mono text-xs tabular">
                  {row.periodMin != null ? row.periodMin.toFixed(2) : "—"}
                </td>
                <td className="px-3 py-2 font-mono text-xs tabular">
                  {row.perigeeKm != null ? row.perigeeKm.toFixed(0) : "—"}
                </td>
                <td className="px-3 py-2 font-mono text-xs tabular">
                  {row.apogeeKm != null ? row.apogeeKm.toFixed(0) : "—"}
                </td>
                <td className="px-3 py-2 font-mono text-xs tabular">
                  {row.epoch ? row.epoch.replace("T", " ").slice(0, 16) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, detail }: { label: string; value: number; detail?: string }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-border bg-surface p-3">
      <p className="text-[11px] uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="mt-1 font-mono text-2xl tabular">{value}</p>
      {detail ? <p className="mt-1 text-[11px] leading-snug text-muted">{detail}</p> : null}
    </div>
  );
}
