'use client';

import {useId, useMemo, useRef, useState} from 'react';
import {CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis} from 'recharts';
import {formatTrendNumber, averageTrendValue, dailyObservationBuckets, type TrendObservation} from '../lib/cooling-trends-data';
import {chartPng, saveChartPng} from '../lib/chart-image';
import TrendDot from './TrendDot';

export type ChartSeries = {id: string; label: string; full: string; color: string; dashed?: boolean};

export default function CoolingTrendChart({
  title, unit, company, subtitle, calendar, series, observations, averaged, onOpen,
}: {
  title: string; unit: string; company: string; subtitle: string; calendar: string[];
  series: ChartSeries[]; observations: TrendObservation[]; averaged: boolean;
  onOpen: (values: TrendObservation[], date: string, label: string) => void;
}) {
  const chart = useRef<HTMLDivElement>(null);
  const chartId = useId();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const {buckets, plotted, points} = useMemo(() => {
    const buckets = dailyObservationBuckets(observations, o => averaged ? 'average' : o.series.id);
    const ids = new Set(observations.map(o => o.series.id));
    const plotted = averaged
      ? observations.length ? [{id: 'average', label: 'Selected average', full: 'Selected average', color: '#28a89c', dashed: false}] : []
      : series.filter(item => ids.has(item.id));
    const points = calendar.map(date => ({
      date,
      ...Object.fromEntries(plotted.map(item => [item.id, averageTrendValue(buckets.get(item.id + '|' + date) ?? [])])),
    }));
    return {buckets, plotted, points};
  }, [averaged, calendar, observations, series]);

  function open(id: string, date: string) {
    const values = buckets.get(id + '|' + date);
    const label = plotted.find(item => item.id === id)?.full;
    if (values?.length && label) onOpen(values, date, label);
  }

  async function exportImage(copy: boolean) {
    setBusy(true);
    setMessage('');
    try {
      const svg = chart.current?.querySelector<SVGSVGElement>('svg.recharts-surface');
      if (!svg) throw new Error('No chart readings to export.');
      if (copy && (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined')) {
        throw new Error('Copy image is unavailable here. Use Download PNG instead.');
      }
      const png = chartPng(svg, {title, subtitle, company, legend: plotted.map(item => ({label: item.full, color: item.color}))});
      if (copy) {
        await navigator.clipboard.write([new ClipboardItem({'image/png': png})]);
        setMessage('Chart copied. You can paste it into a message or document.');
      } else {
        saveChartPng(await png, title.toLowerCase().replace(/[^a-z]+/g, '-') + '.png');
        setMessage('Chart downloaded.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not export the chart.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="trend-panel cooling-trend-chart">
    <div className="trend-chart-heading">
      <h4>{unit === '°C' ? 'Temperature (°C)' : unit === '% RH' ? 'Humidity (% RH)' : unit === 'kW' ? 'Power (kW)' : 'Energy (' + unit + ')'}</h4>
      <div className="cooling-chart-actions">
        <button type="button" aria-label={'Copy image: ' + title} disabled={!plotted.length || busy} onClick={() => void exportImage(true)}>Copy image</button>
        <button type="button" aria-label={'Download PNG: ' + title} disabled={!plotted.length || busy} onClick={() => void exportImage(false)}>Download PNG</button>
      </div>
    </div>
    {message && <p className="hint" role="status">{message}</p>}
    {plotted.length === 0 ? <div className="trend-empty">No readings for this selection.</div> : <>
      <div ref={chart} className="trend-chart" role="group" aria-label={title + ' chart'}>
        <ResponsiveContainer width="100%" height={230} minWidth={0}>
          <LineChart data={points} margin={{top: 12, right: 19, bottom: 8, left: 0}} accessibilityLayer>
            <CartesianGrid className="cooling-trend-gridlines" stroke="var(--border)" strokeDasharray="3 3"/>
            <XAxis dataKey="date" tickFormatter={date => date.slice(5)} interval="preserveStartEnd" minTickGap={22} tick={{fontSize: 11}}/>
            <YAxis domain={['auto','auto']} tickCount={5} tick={{fontSize: 11}} width={unit === '°C' || unit === '% RH' ? 43 : 79}
              tickFormatter={value => unit === '°C' || unit === '% RH' ? (Math.round(value * 100) / 100) + (unit === '°C' ? '°' : '%') : formatTrendNumber(value, unit)}/>
            {plotted.map(item => <Line key={item.id} id={chartId + '-' + item.id} dataKey={item.id} name={item.full}
              stroke={item.color} strokeWidth={2} strokeDasharray={item.dashed ? '5 3' : undefined} type="linear"
              dot={(props: any) => props.value == null ? <g/> : <TrendDot cx={props.cx} cy={props.cy}
                stroke={item.color} value={Number(props.value)} item={item} date={props.payload.date} unit={unit}
                count={buckets.get(item.id + '|' + props.payload.date)?.length ?? 0} onOpen={open}/>}
              activeDot={false} connectNulls={false} isAnimationActive={false}/>)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="trend-legend cooling-trend-legend">
        {plotted.map(item => <span key={item.id} title={item.full}><i style={{background: item.color}}/>{item.label}</span>)}
      </div>
    </>}
  </div>;
}
