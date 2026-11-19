'use client';

type RoundArea = {id: string; name: string; site: string; items: unknown[]};
type SubmittedRound = {group: string; date: string; shiftDate?: string; shift: string | number};

export default function TodaysRounds({areas, inspections, date, expectedShifts, openableShifts, onOpenArea}: {
  areas: RoundArea[];
  inspections: SubmittedRound[];
  date: string;
  expectedShifts: string[];
  openableShifts: string[];
  onOpenArea?: (id: string, pending: string[]) => void;
}) {
  const submitted = new Set(inspections
    .filter(record => (record.shiftDate || record.date) === date)
    .map(record => record.group + '|' + record.shift));

  return <section>
    <div className="sectiontitle"><h2>Today’s rounds</h2><span className="tag">{date}</span></div>
    <p className="hint">{expectedShifts.length} expected shifts per area · Re-inspections count once per shift</p>
    <div className="dashboard-scroll" role="region" tabIndex={0} aria-label="Today’s rounds list">
      {areas.map(area => {
        const pending = area.items.length ? expectedShifts.filter(shift => !submitted.has(area.id + '|' + shift)) : [];
        const openable = pending.filter(shift => openableShifts.includes(shift));
        const done = expectedShifts.filter(shift => submitted.has(area.id + '|' + shift));
        const pendingNames = pending.map(shift => 'Shift ' + shift).join(', ');
        return <div className="area" key={area.id}>
          <div><b>{area.name}</b><small>{area.site} · {area.items.length} checks</small></div>
          <div className="round-coverage">
            {area.items.length ? <>
              <span className={'tag' + (done.length ? ' green' : '')}
                title={done.map(shift => 'Shift ' + shift).join(', ')}>{done.length} submitted</span>
              {openable.length > 0 && onOpenArea
                ? <button type="button" className="tag pending-action" title={pendingNames}
                  aria-label={pending.length + ' pending for ' + area.name + ' (' + pendingNames + '). Open checklist.'}
                  onClick={() => onOpenArea(area.id, openable)}>{pending.length} pending</button>
                : <span className={'tag' + (pending.length ? ' pending' : '')} title={pendingNames}>{pending.length} pending</span>}
            </> : <span className="tag">No checks</span>}
          </div>
        </div>;
      })}
    </div>
  </section>;
}
