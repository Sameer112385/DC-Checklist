'use client';

import {defaultChoices, type ChecklistChoice} from '../lib/checklist-choices';

export default function ChecklistChoiceSettings({choices, onChange, disabled}: {
  choices: ChecklistChoice[];
  onChange: (choices: ChecklistChoice[]) => void;
  disabled: boolean;
}) {
  function edit(index: number, fields: Partial<ChecklistChoice>) {
    onChange(choices.map((choice, position) => position === index ? {...choice, ...fields} : choice));
  }

  return <details>
    <summary>Checklist dropdown choices</summary>
    <p className="hint">Edit the labels inspectors see. For extra choices, choose the status that controls the issue workflow.</p>
    {choices.map((choice, index) => <div className="formrow" key={index}>
      <label>{defaultChoices[index]?.label ?? 'Extra choice ' + (index - 3)}
        <input value={choice.label} maxLength={60} disabled={disabled}
          onChange={event => edit(index, {label: event.target.value})}/>
      </label>
      {index >= defaultChoices.length && <>
        <label>Record as
          <select value={choice.status} disabled={disabled} onChange={event => edit(index, {status: event.target.value})}>
            {defaultChoices.map(option => <option key={option.status} value={option.status}>{option.label}</option>)}
          </select>
        </label>
        <button type="button" disabled={disabled}
          onClick={() => onChange(choices.filter((_, position) => position !== index))}>Remove choice</button>
      </>}
    </div>)}
    <button type="button" disabled={disabled || choices.length >= 16}
      onClick={() => onChange([...choices, {label: '', status: 'Normal'}])}>Add choice</button>
  </details>;
}
