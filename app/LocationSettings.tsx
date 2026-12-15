'use client';

import {useRef, useState, type FormEvent} from 'react';
import {apiFetch} from '../lib/supabase-browser';
import {readApiJson} from '../lib/api-json';

type Area = {id: string; site: string; name: string; items: unknown[]};

export default function LocationSettings({templates, reload, onAdded, demo}: {
  templates: Area[]; reload: () => Promise<unknown>; onAdded: (id: string) => void; demo: boolean;
}) {
  const [editing, setEditing] = useState<Area | null>(null);
  const [site, setSite] = useState('');
  const [name, setName] = useState('');
  const [copyFrom, setCopyFrom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const siteInput = useRef<HTMLInputElement>(null);

  function reset() {
    setEditing(null);
    setSite('');
    setName('');
    setCopyFrom('');
    setError('');
  }

  function edit(area: Area) {
    setEditing(area);
    setSite(area.site);
    setName(area.name);
    setCopyFrom('');
    setNotice('');
    setError('');
    siteInput.current?.focus();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const failure = editing ? 'Could not update location / area.' : 'Could not add location / area.';
    try {
      const result = await readApiJson<Area>(await apiFetch('/api/areas', {
        method: editing ? 'PATCH' : 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(editing ? {id: editing.id, site, name} : {site, name, copyFrom}),
      }), failure);
      reset();
      const refreshed = await reload();
      if (refreshed === false) {
        setNotice('Location / area saved. Refresh the app to see the updated list.');
        return;
      }
      if (!editing) onAdded(result.id);
      setNotice(editing ? 'Location / area updated.' : 'Location and area added. ' +
        (result.items.length ? 'Its checklist is ready for inspections.' : 'Add checklist questions below before submitting inspections.'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : failure);
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <h2>Company locations &amp; checklist areas</h2>
    <p className="hint">{editing ? 'Editing ' + editing.site + ' · ' + editing.name :
      'Add a location or area, or select Edit beside an existing row.'}</p>
    <form className="admin-form" onSubmit={save}>
      <label>Location name
        <input ref={siteInput} list="company-location-names" required maxLength={120}
          value={site} disabled={busy} onChange={e => setSite(e.target.value)}/>
        <datalist id="company-location-names">
          {[...new Set(templates.map(area => area.site))].map(value => <option key={value} value={value}/>)}
        </datalist>
      </label>
      <label>Area / floor name
        <input required maxLength={120} value={name} disabled={busy} onChange={e => setName(e.target.value)}/>
      </label>
      {!editing && <label>Starting checklist
        <select value={copyFrom} disabled={busy} onChange={e => setCopyFrom(e.target.value)}>
          <option value="">Start empty — add questions below</option>
          {templates.map(area => <option key={area.id} value={area.id}>Copy {area.site} · {area.name}</option>)}
        </select>
      </label>}
      <div>
        <button className="primary" disabled={busy || demo}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add location / area'}</button>
        {editing && <button type="button" disabled={busy} onClick={reset}>Cancel</button>}
      </div>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="tablewrap">
      <table>
        <thead><tr><th>Location</th><th>Area / floor</th><th>Questions</th><th>Action</th></tr></thead>
        <tbody>{templates.map(area => <tr key={area.id}>
          <td data-label="Location">{area.site}</td>
          <td data-label="Area / floor">{area.name}</td>
          <td data-label="Questions">{area.items.length}</td>
          <td data-label="Action"><button type="button" disabled={busy || demo}
            aria-label={`Edit ${area.site} · ${area.name}`} onClick={() => edit(area)}>Edit</button></td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
