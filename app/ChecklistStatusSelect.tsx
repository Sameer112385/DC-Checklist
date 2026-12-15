'use client';

import {hasTemperatureAlertField, highTemperatureLevel, temperatureChecklistStatus} from '../lib/high-temperature';

export default function ChecklistStatusSelect({
  item, status, temperature, disabled, onChange,
}: {
  item: {label: string; reading?: boolean; type?: string};
  status: string;
  temperature?: string;
  disabled: boolean;
  onChange: (status: string) => void;
}) {
  const eligible = hasTemperatureAlertField(item);
  const selected = temperatureChecklistStatus(status, eligible ? highTemperatureLevel(temperature) : '');
  const tone = selected === 'FAULTY' || selected === 'High Temperature Critical' ? 'danger'
    : selected === 'High Temperature Warning' || selected === 'Under Maintenance' ? 'tag pending'
    : selected === 'Normal' ? 'green' : '';

  return <select aria-label={item.label + ' status'} className={'status-select ' + tone}
    disabled={disabled} value={selected} onChange={event => onChange(event.target.value)}>
    <option value="" disabled={selected.startsWith('High Temperature ')}>Select status</option>
    <option>Normal</option>
    <option value="FAULTY">Faulty</option>
    <option>Under Maintenance</option>
    <option>Not applicable</option>
    {eligible && <>
      <option disabled>High Temperature Warning</option>
      <option disabled>High Temperature Critical</option>
    </>}
  </select>;
}
