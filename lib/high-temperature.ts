export function hasTemperatureAlertField(item: {reading?: boolean; type?: string; label?: string}) {
  if (item.type === 'temperature') return true;
  if (!item.reading || item.type === 'humidity') return false;
  // Some older humidity questions have both reading flags set.
  const label = item.label ?? '';
  return !/\bhum(?:idity)?\b/i.test(label) || /\btemp(?:erature)?\b/i.test(label);
}

export function highTemperatureLevel(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  if (String(value).trim() === '') return '';
  const temperature = Number(value);
  if (!Number.isFinite(temperature) || temperature <= 26) return '';
  return temperature > 27 ? 'Critical' : 'Warning';
}

export function temperatureChecklistStatus(status: string, level?: string | null) {
  if (status === 'FAULTY' || status === 'Not applicable' || status === 'Under Maintenance') return status;
  return level === 'Warning' || level === 'Critical' ? 'High Temperature ' + level : status;
}

export function savedTemperatureIssue(answer: any) {
  const observation = answer?.temperatureIssue;
  if (!observation) return '';
  const status = observation.level ? 'High Temperature ' + observation.level : 'Temperature issue remains open';
  return status + ' · ' + observation.issueNumber + ' · ' + observation.note;
}
