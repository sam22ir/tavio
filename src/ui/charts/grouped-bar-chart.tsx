'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CHART_HEIGHT, ChartFrame, EmptyChart, GRID_STROKE, TICK, makeTooltip } from './chart-parts';

export interface GroupedBarSeries {
  key: string;
  name: string;
  color: string;
}

export interface GroupedBarDatum {
  label: string;
  /** One number per series key. */
  [seriesKey: string]: string | number;
}

/** Bars grouped by category, one bar per series, rounded tops, light horizontal grid. */
export function GroupedBarChart({
  title,
  data,
  series,
  locale,
  rtl,
  emptyLabel,
}: {
  title: string;
  data: GroupedBarDatum[];
  series: GroupedBarSeries[];
  locale: string;
  rtl: boolean;
  emptyLabel: string;
}) {
  const nf = new Intl.NumberFormat(locale);
  const hasData = data.some((d) => series.some((s) => Number(d[s.key]) > 0));
  if (!hasData) return <EmptyChart label={emptyLabel} />;

  return (
    <ChartFrame
      title={title}
      columns={series.map((s) => s.name)}
      rows={data.map((d) => ({ label: d.label, values: series.map((s) => nf.format(Number(d[s.key]))) }))}
    >
      <ResponsiveContainer width="100%" height="100%" className={`${CHART_HEIGHT} min-w-0`}>
        <BarChart data={data} barGap={4} margin={{ top: 8, right: 4, bottom: 0, left: 4 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke={GRID_STROKE} />
          <XAxis dataKey="label" reversed={rtl} tickLine={false} axisLine={false} tick={TICK} tickMargin={8} padding={{ left: 16, right: 16 }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis
            orientation={rtl ? 'right' : 'left'}
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={TICK}
            width={32}
            tickFormatter={(v: number) => nf.format(v)}
          />
          <Tooltip cursor={{ fill: 'var(--default)', opacity: 0.45 }} content={makeTooltip(rtl, (v) => nf.format(v))} />
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[6, 6, 0, 0]} maxBarSize={18} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
