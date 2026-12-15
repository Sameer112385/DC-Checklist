'use client';

import {hasTemperatureAlertField, highTemperatureLevel, temperatureChecklistStatus} from '../lib/high-temperature';
import {checklistChoices, type ChecklistChoice} from '../lib/checklist-choices';

export default function ChecklistStatusSelect({
  item, status, choice, temperature, disabled, onChange,
}: {
  item: {label: string; reading?: boolean; type?: string; choices?: ChecklistChoice[]};
  status: string;
  choice?: string;
  temperature?: string;
  disabled: boolean;
  onChange: (status: string, choice?: string) => void;
}) {
  const eligible = hasTemperatureAlertField(item);
  const selected = temperatureChecklistStatus(status, eligible ? highTemperatureLevel(temperature) : '');
  const tone = selected === 'FAULTY' || selected === 'High Temperature Critical' ? 'danger'
    : selected === 'High Temperature Warning' || selected === 'Under Maintenance' ? 'tag pending'
    : selected === 'Normal' ? 'green' : '';

  const choices = checklistChoices(item);
  const explicit = choices.findIndex(option => option.status === selected && option.label === choice);
  const index = explicit < 0 ? choices.findIndex(option => option.status === selected) : explicit;

  return <select aria-label={item.label + ' status'} className={'status-select ' + tone}
    disabled={disabled} value={index < 0 ? selected : String(index)} onChange={event => {
      const option = event.target.value === '' ? undefined : choices[Number(event.target.value)];
      onChange(option?.status ?? '', option?.label);
    }}>
    <option value="" disabled={selected.startsWith('High Temperature ')}>Select status</option>
    {choices.map((option, index) => <option key={option.label} value={String(index)}>{option.label}</option>)}
    {eligible && <>
      <option disabled>High Temperature Warning</option>
      <option disabled>High Temperature Critical</option>
    </>}
  </select>;
}
