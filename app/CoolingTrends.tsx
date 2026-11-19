'use client';

import {useEffect, useMemo, useState} from 'react';
import {
  averageTrendValue, collectTrendObservations, dailyObservationBuckets,
  makeTrendSeries, selectDefaultTrendSeries, trendCalendar, trendGroups, trendMetrics,
  type TrendGroup, type TrendObservation, type TrendReading, type TrendSeries, type TrendTemplate,
} from '../lib/cooling-trends-data';
import type {ReadingMetric} from '../lib/reading-time';
import CoolingTrendChart, {type ChartSeries} from './CoolingTrendChart';
import FilterDropdown from './FilterDropdown';
import ReadingDetails from './ReadingDetails';
import baseTemplates from './templates.json';

const colors = ['#18a69a','#8170d8','#c78322','#cf6295','#77993c','#397dc6','#cf6254','#748d9c'];
const metrics = {temp: {label: 'Temperature', unit: '°C'}, humidity: {label: 'Humidity', unit: '% RH'}};
const today = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Riyadh'}).format(new Date());
const since = (days: number) => new Date(Date.parse(today() + 'T12:00:00Z') - (days - 1) * 86400000).toISOString().slice(0, 10);
type MetricView = ReadingMetric | 'both';
type Mode = 'Compare' | 'Average';
type Detail = {date: string; label: string; values: TrendObservation[]};

export default function CoolingTrends({
  rows, definitions = baseTemplates, companyName = 'DC Daily Checklist', onViewInspection,
}: {
  rows: TrendReading[]; definitions?: TrendTemplate[]; companyName?: string;
  onViewInspection?: (id: string) => void;
}) {
  const [locations, setLocations] = useState<string[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [rooms, setRooms] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState(() => since(30));
  const [to, setTo] = useState(today);
  const [shift, setShift] = useState('');
  const [range, setRange] = useState('30');
  const [view, setView] = useState<MetricView | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [modes, setModes] = useState<Record<TrendGroup, Mode>>({room: 'Compare', unit: 'Compare'});
  const [detail, setDetail] = useState<Detail | null>(null);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 640px)');
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const currentView = view ?? (narrow ? 'temp' : 'both');
  const visibleMetrics = currentView === 'both' ? trendMetrics : [currentView];
  const options = useMemo(() => makeTrendSeries(definitions), [definitions]);
  const areaOptions = definitions.filter(group => !locations.length || locations.includes(group.site));
  const areaSeries = options.filter(item => (!locations.length || locations.includes(item.site)) &&
    (!areas.length || areas.includes(item.group)));
  const eligible = useMemo(() => options.filter(item => (!locations.length || locations.includes(item.site)) &&
    (!areas.length || areas.includes(item.group)) && (!rooms.length || rooms.includes(item.room))), [options, locations, areas, rooms]);
  const candidates = useMemo(() => collectTrendObservations(eligible,
    rows.filter(row => row.date >= from && row.date <= to && (!shift || String(row.shift) === shift))
  ), [eligible, rows, from, to, shift]);
  const chosen = useMemo(() => selected ?? selectDefaultTrendSeries(eligible, candidates), [selected, eligible, candidates]);
  const series = useMemo(() => eligible.filter(item => chosen.includes(item.id)), [eligible, chosen]);
  const observations = useMemo(() => {
    const ids = new Set(series.map(item => item.id));
    return candidates.filter(value => ids.has(value.series.id));
  }, [series, candidates]);
  const calendar = useMemo(() => trendCalendar(observations), [observations]);
  const buckets = useMemo(() => dailyObservationBuckets(observations, value => value.series.id + '|' + value.metric), [observations]);
  const matches = eligible.filter(item => (item.full + ' ' + item.search).toLowerCase().includes(search.trim().toLowerCase()));
  const open = (values: TrendObservation[], date: string, label: string) => setDetail({date, label, values});

  function changeRange(value: string) {
    setRange(value);
    if (value === 'custom') return;
    const firstReading = rows.reduce((first, row) => row.date < first ? row.date : first, today());
    setFrom(value === 'all' ? (rows.length ? firstReading : since(30)) : since(Number(value)));
    setTo(today());
  }

  function reset() {
    setLocations([]);
    setAreas([]);
    setRooms([]);
    setSelected(null);
    setSearch('');
    setShift('');
    changeRange('30');
  }

  function seriesColor(item: TrendSeries) {
    return colors[options.indexOf(item) % colors.length];
  }

  return <section className="cooling-comparisons">
    <div className="sectiontitle"><h2>Cooling history &amp; comparisons</h2><span className="tag">{series.length} selected</span></div>
    <div className="trend-filters">
      <Multi label="DC locations" options={[...new Set(definitions.map(group => group.site))].map(site => ({id: site, label: site}))}
        selected={locations} onChange={value => {setLocations(value);setAreas([]);setRooms([]);setSelected(null)}}/>
      <Multi label="Areas / floors" options={areaOptions.map(group => ({id: group.id, label: group.site + ' · ' + group.name}))}
        selected={areas} onChange={value => {setAreas(value);setRooms([]);setSelected(null)}}/>
      <Multi label="Rooms / sections" options={[...new Map(areaSeries.map(item =>
        [item.room, {id: item.room, label: item.area + ' · ' + item.section}])
      ).values()]} selected={rooms} onChange={value => {setRooms(value);setSelected(null)}}/>
      <label>Shift<select value={shift} onChange={event => setShift(event.target.value)}>
        <option value="">All shifts</option>{['1','2','3'].map(value => <option key={value} value={value}>Shift {value}</option>)}
      </select></label>
      <label>From date<input type="date" value={from} max={to} onChange={event => {setFrom(event.target.value);setRange('custom')}}/></label>
      <label>To date<input type="date" value={to} min={from} max={today()} onChange={event => {setTo(event.target.value);setRange('custom')}}/></label>
      <label>Quick range<select value={range} onChange={event => changeRange(event.target.value)}>
        <option value="custom">Custom dates</option><option value="7">Last 7 days</option>
        <option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All recorded dates</option>
      </select></label>
      <button type="button" onClick={reset}>Reset filters</button>
    </div>
    <FilterDropdown className="equipment-picker">
      <summary>Select rooms and cooling units · {series.length} selected</summary>
      <div className="picker-tools">
        <input type="search" aria-label="Find room or unit" placeholder="Find room or unit…" value={search} onChange={event => setSearch(event.target.value)}/>
        <button type="button" disabled={!matches.length}
          onClick={() => setSelected([...new Set([...chosen, ...matches.map(item => item.id)])])}>Select matching</button>
        <button type="button" onClick={() => setSelected([])}>Clear selection</button>
      </div>
      <div className="picker-options cooling-picker-options">
        {!matches.length && <p className="hint">No matching rooms or cooling units.</p>}
        {trendGroups.map(group => {
          const entries = matches.filter(item => item.kind === group.id);
          if (!entries.length) return null;
          return <fieldset key={group.id}><legend>{group.id === 'room' ? 'Rooms' : 'Cooling units'}</legend>
            {entries.map(item => <label key={item.id}>
              <input type="checkbox" checked={chosen.includes(item.id)} onChange={() => setSelected(chosen.includes(item.id)
                ? chosen.filter(id => id !== item.id) : [...chosen, item.id])}/>
              <span>{item.full}</span>
            </label>)}
          </fieldset>;
        })}
      </div>
    </FilterDropdown>
    <div className="cooling-view-toolbar">
      <div className="cooling-segmented" role="group" aria-label="Measurement to plot">
        {(['temp','humidity','both'] as const).map(option => <button type="button" key={option}
          aria-pressed={currentView === option} onClick={() => setView(option)}>{option === 'both' ? 'Both' : metrics[option].label}</button>)}
      </div>
      <p className="hint">Daily averages for the selected shifts. Select a point to see its readings and original checklists. Missing readings stay blank.</p>
    </div>
    {trendGroups.map(group => {
      const groupSeries = series.filter(item => item.kind === group.id);
      const groupObservations = observations.filter(value => value.series.kind === group.id);
      const chartSeries: ChartSeries[] = groupSeries.map(item =>
        ({...item, color: seriesColor(item), dashed: options.indexOf(item) >= colors.length}));
      const averaged = modes[group.id] === 'Average';
      const title = group.id === 'room' ? 'Room' : 'Cooling unit';
      return <article className="cooling-trend-card" key={group.id}>
        <div className="cooling-trend-card-header">
          <div><h3>{group.title}</h3><small>{groupSeries.length} {group.selection} selected</small></div>
          <div className="cooling-segmented" role="group" aria-label={group.title + ' display'}>
            {(['Compare','Average'] as const).map(mode => <button type="button" key={mode}
              aria-pressed={modes[group.id] === mode} disabled={!groupSeries.length}
              onClick={() => setModes(current => ({...current, [group.id]: mode}))}>{mode}</button>)}
          </div>
        </div>
        {!groupSeries.length ? <p className="hint cooling-trend-no-selection">Select {group.selection} with recorded readings to see their trends.</p> :
          <div className={'cooling-chart-grid ' + (visibleMetrics.length === 2 ? 'cooling-trend-both' : '')}>
            {visibleMetrics.map(metric => <CoolingTrendChart key={metric}
              title={title + ' ' + metrics[metric].label.toLowerCase() + ' trend'} unit={metrics[metric].unit}
              company={companyName} subtitle={from + ' to ' + to + ' · ' + (shift ? 'Shift ' + shift : 'All shifts') +
                (averaged ? ' · Average of selected readings' : ' · Daily averages by item')}
              calendar={calendar} series={chartSeries} observations={groupObservations.filter(value => value.metric === metric)}
              averaged={averaged} onOpen={open}/>)}
          </div>}
      </article>;
    })}
    <details className="trend-values">
      <summary>View exact daily averages</summary>
      <div className="tablewrap supervisor-table">
        <table>
          <thead><tr><th>Date</th><th>Location / room / equipment</th><th>Temperature (°C)</th><th>Humidity (% RH)</th></tr></thead>
          <tbody>{[...calendar].reverse().flatMap(date => series.map(item => {
            const values = trendMetrics.map(metric => buckets.get(item.id + '|' + metric + '|' + date) ?? []);
            if (!values.some(entries => entries.length)) return null;
            return <tr key={date + item.id}><td data-label="Date">{date}</td><td data-label="Location / room / equipment">{item.full}</td>
              {trendMetrics.map((metric, index) => <td key={metric} data-label={metrics[metric].label}>
                {values[index].length ? <button type="button" onClick={() => open(values[index], date, item.full)}>
                  {averageTrendValue(values[index])?.toFixed(1)}
                </button> : '—'}
              </td>)}
            </tr>;
          }))}</tbody>
        </table>
      </div>
    </details>
    {detail && <ReadingDetails
      selection={{id: detail.values[0].row.id, date: detail.date, metric: detail.values[0].metric, label: detail.label}}
      rows={detail.values.map(value => ({...value.row, sourceLabel: value.series.label}))}
      combined={new Set(detail.values.map(value => value.series.id)).size > 1}
      onClose={() => setDetail(null)} onViewInspection={onViewInspection ? id => {setDetail(null);onViewInspection(id)} : undefined}/>}
  </section>;
}

function Multi({label, options, selected, onChange}: {
  label: string; options: {id: string; label: string}[]; selected: string[]; onChange: (value: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const matches = options.filter(option => option.label.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="multi-field"><span>{label}</span>
    <FilterDropdown><summary>{selected.length ? selected.length + ' selected' : 'All'}</summary>
      <div className="multi-options">
        <input type="search" aria-label={'Search ' + label} placeholder={'Search ' + label.toLowerCase() + '…'} value={query}
          onChange={event => setQuery(event.target.value)}/>
        <button type="button" onClick={() => onChange([])}>All</button>
        {!matches.length && <p className="hint">No matches found.</p>}
        {matches.map(option => <label key={option.id}>
          <input type="checkbox" checked={selected.includes(option.id)} onChange={() => onChange(selected.includes(option.id)
            ? selected.filter(id => id !== option.id) : [...selected, option.id])}/>
          <span>{option.label}</span>
        </label>)}
      </div>
    </FilterDropdown>
  </div>;
}
