import {hasTemperatureAlertField} from './high-temperature';
import type {ReadingMetric} from './reading-time';
import {validReading} from './trend-selection';

export const trendMetrics = ['temp', 'humidity'] as const;
export const trendGroups = [
  {id: 'room', title: 'Room trends', selection: 'rooms'},
  {id: 'unit', title: 'Cooling unit trends', selection: 'cooling units'},
] as const;
export type TrendGroup = typeof trendGroups[number]['id'];

type TemplateItem = {id: string; label: string; section: string; type?: string; reading?: boolean; humidity?: boolean};
export type TrendTemplate = {id: string; site: string; name: string; items: TemplateItem[]};
export type TrendReading = {
  id: string; date: string; shift: string; inspectionId?: string; inspector?: string; at?: number;
  temp?: string | number | null; humidity?: string | number | null;
  tempRecordedAt?: string; humidityRecordedAt?: string;
};
export type TrendSeries = {
  id: string; kind: TrendGroup; label: string; full: string; search: string;
  site: string; area: string; group: string; room: string; section: string;
  sources: Partial<Record<ReadingMetric, string>>;
};
export type TrendObservation = {row: TrendReading; series: TrendSeries; metric: ReadingMetric; value: number};

// These existing questions record different metrics for the same physical room.
const roomPairs = [
  ['g0i16', 'g0i19', 'Main Datacentre Zone 1'],
  ['g0i17', 'g0i20', 'Main Datacentre Zone 2'],
  ['g0i18', 'g0i21', 'Small Datacentre Zone 3'],
  ['g2i16', 'g2i21', 'DCGF Zone 1'],
  ['g2i17', 'g2i22', 'DCGF Zone 2'],
  ['g2i18', 'g2i23', 'NLG Zone 1'],
  ['g4i4', 'g4i5', 'Cloud DC'],
  ['g5i15', 'g5i16', 'Datacenter'],
] as const;

export function makeTrendSeries(templates: TrendTemplate[]): TrendSeries[] {
  return templates.flatMap(group => {
    const result = new Map<string, TrendSeries>();
    for (const item of group.items) {
      const temp = hasTemperatureAlertField(item);
      const humidity = item.humidity || item.type === 'humidity';
      if (!temp && !humidity) continue;
      const pair = roomPairs.find(([a, b]) => (item.id === a && temp && !humidity) ||
        (item.id === b && humidity && !temp));
      const id = pair?.[0] ?? item.id;
      const unit = /\b(?:crac|crah|irc|ahu|fcu)(?=\b|\d)/i.test(item.label) ||
        /^(?:cooling|chiller|heat pump)(?:\s|$)/i.test(item.label);
      const label = pair?.[2] ?? (item.label.toLowerCase() === 'cooling' && item.section !== 'General'
        ? item.label + ' · ' + item.section : item.label);
      const entry = result.get(id) ?? {
        id, kind: unit ? 'unit' as const : 'room' as const, label,
        site: group.site, area: group.name, group: group.id,
        section: item.section, room: group.id + '|' + item.section,
        full: [group.site, group.name, item.section === 'General' || label.includes(item.section) ? '' : item.section, label].filter(Boolean).join(' · '),
        search: '', sources: {},
      };
      if (temp) entry.sources.temp = item.id;
      if (humidity) entry.sources.humidity = item.id;
      entry.search += ' ' + item.label;
      result.set(id, entry);
    }
    return [...result.values()];
  });
}

export function collectTrendObservations(series: TrendSeries[], rows: TrendReading[]): TrendObservation[] {
  const owners = {temp: new Map<string, TrendSeries>(), humidity: new Map<string, TrendSeries>()};
  for (const item of series) {
    for (const metric of trendMetrics) {
      const source = item.sources[metric];
      if (source) owners[metric].set(source, item);
    }
  }
  return rows.flatMap(row => trendMetrics.flatMap(metric => {
    const item = owners[metric].get(row.id);
    const value = row[metric];
    if (!item || !validReading(value) || String(value).trim() === '') return [];
    if (metric === 'humidity' && (Number(value) < 0 || Number(value) > 100)) return [];
    return [{row, series: item, metric, value: Number(value)}];
  }));
}

export function selectDefaultTrendSeries(series: TrendSeries[], observations: TrendObservation[]) {
  const found = new Set(observations.map(o => o.series.id + '|' + o.metric));
  return [...new Set(trendGroups.flatMap(group => trendMetrics.flatMap(metric =>
    series.filter(item => item.kind === group.id && found.has(item.id + '|' + metric)).slice(0, 3).map(item => item.id)
  )))];
}

export function trendCalendar(observations: TrendObservation[]) {
  const dates = [...new Set(observations.map(o => o.row.date))].sort();
  if (!dates.length) return [];
  const start = Date.parse(dates[0] + 'T12:00:00Z');
  const end = Date.parse(dates[dates.length - 1] + 'T12:00:00Z');
  const calendar = [];
  for (let time = start; time <= end; time += 86400000) calendar.push(new Date(time).toISOString().slice(0, 10));
  return calendar;
}

export function dailyObservationBuckets(observations: TrendObservation[], key: (o: TrendObservation) => string) {
  const buckets = new Map<string, TrendObservation[]>();
  for (const observation of observations) {
    const bucket = key(observation) + '|' + observation.row.date;
    const entries = buckets.get(bucket);
    if (entries) entries.push(observation);
    else buckets.set(bucket, [observation]);
  }
  return buckets;
}

export function averageTrendValue(values: TrendObservation[]) {
  return values.length ? values.reduce((sum, value) => sum + value.value, 0) / values.length : null;
}
