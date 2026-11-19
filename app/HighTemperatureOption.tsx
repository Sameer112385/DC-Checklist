'use client';

import {highTemperatureLevel} from '../lib/high-temperature';

export default function HighTemperatureOption({
  label, temperature, note, onNoteChange
}: {
  label: string;
  temperature?: string;
  note: string;
  onNoteChange: (note: string) => void;
}) {
  const level = highTemperatureLevel(temperature);
  return <div className="high-temperature-option">
    <label>
      Temperature alert (automatic)
      <select aria-label={label + ' automatic temperature alert'} value={level} disabled>
        <option value="">No high temperature alert</option>
        <option value="Warning">High Temperature Warning</option>
        <option value="Critical">High Temperature Critical</option>
      </select>
    </label>
    {level && <>
      <span role="status" className={'tag ' + (level === 'Critical' ? 'danger' : 'pending')}>
        High Temperature {level} · Issue recorded on submission
      </span>
      <label>
        Temperature remarks (optional)
        <input value={note} onChange={event => onNoteChange(event.target.value)} maxLength={2000}
          aria-label={label + ' temperature remarks'}/>
      </label>
    </>}
  </div>;
}
