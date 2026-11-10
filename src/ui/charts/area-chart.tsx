'use client';

import { Area, AreaChart as RechartsAreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDzd } from '@/core/money';
import { CHART_HEIGHT, ChartFrame, EmptyChart, GRID_STROKE, SERIES_COLOR, TICK, makeTooltip } from './chart-parts';

export interface AreaDatum {
  label: string;
  /** Amount in dinars. */
  value: number;
}

/** One series as an accent line over a soft fill. Values are dinars; the tooltip shows them through formatDzd. */
export function AreaChart({
  title,
  seriesName,
  data,
  locale,
  rtl,
  emptyLabel,
}: {
  title: string;
  seriesName: string;
  data: AreaDatum[];
  locale: 'fr' | 'ar' | 'en';
  rtl: boolean;
  emptyLabel: string;
}) {
  const money = (dinars: number) => formatDzd(BigInt(Math.round(dinars * 100)), locale);
  const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
  if (!data.some((d) => d.value > 0)) return <EmptyChart label={emptyLabel} />;

  const gradientId = 'collected-fill';
  return (
    <ChartFrame title={title} columns={[seriesName]} rows={data.map((d) => ({ label: d.label, values: [money(d.value)] }))}>
      <ResponsiveContainer width="100%" height="100%" className={`${CHART_HEIGHT} min-w-0`}>
        <RechartsAreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} accessibilityLayer={false}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={SERIES_COLOR.accent} stopOpacity={0.22} />
              <stop offset="100%" stopColor={SERIES_COLOR.accent} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={GRID_STROKE} />
          <XAxis dataKey="label" reversed={rtl} tickLine={false} axisLine={false} tick={TICK} tickMargin={8} padding={{ left: 12, right: 12 }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis
            orientation={rtl ? 'right' : 'left'}
            tickLine={false}
            axisLine={false}
            tick={TICK}
            width={56}
            tickFormatter={(v: number) => compact.format(v)}
          />
          <Tooltip cursor={{ stroke: GRID_STROKE }} content={makeTooltip(rtl, money)} />
          <Area
            type="monotone"
            dataKey="value"
            name={seriesName}
            stroke={SERIES_COLOR.accent}
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            dot={{ r: 3, fill: SERIES_COLOR.accent, strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        </RechartsAreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
