import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

const DEFAULT_WEIGHTS = { preference: 10, interest: 5, balance: 2, stability: 8 };
const WEIGHT_INFO = {
  preference: ['Student choices', 'How strongly to honour each student\'s ranked preferences.'],
  interest: ['Topic match', 'How strongly to match a student\'s topic with the lecturer\'s interests.'],
  balance: ['Workload balance', 'How strongly to spread students across lecturers instead of filling popular ones.'],
  stability: ['Keep students in place', 'Used by Repair only: the penalty for moving a student who already has a supervisor.'],
};
const pct = (x) => `${Math.round((x || 0) * 100)}%`;

export default function App() {
  const [id, setId] = useState(() => window.location.hash.slice(1) || null);
  useEffect(() => {
    const onHash = () => setId(window.location.hash.slice(1) || null);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const open = (rid) => { window.location.hash = rid || ''; };

  return (
    <div className="app">
      <header className="top">
        <a className="brand" href="#" onClick={() => open(null)}>Supervisor allocation</a>
        <span className="muted">Coordinator console</span>
      </header>
      <main>{id ? <RoundView key={id} id={id} onBack={() => open(null)} /> : <RoundList onOpen={open} />}</main>
    </div>
  );
}

function RoundList({ onOpen }) {
  const [rounds, setRounds] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { api.listRounds().then(setRounds).catch((e) => setError(e.message)); }, []);

  const create = async (e) => {
    e.preventDefault();
    setError('');
    try { const r = await api.createRound(name); onOpen(r.id); } catch (err) { setError(err.message); }
  };

  return (
    <section>
      <h1>Allocation rounds</h1>
      <p className="muted">One round is one allocation exercise, for example "CS final year 2026/27".</p>
      <form className="row" onSubmit={create}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Round name" aria-label="Round name" />
        <button className="primary" disabled={!name.trim()}>Create round</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {rounds && rounds.length === 0 && <p className="muted">No rounds yet. Create one to start.</p>}
      <ul className="cards">
        {(rounds || []).map((r) => (
          <li key={r.id}>
            <button className="card" onClick={() => onOpen(r.id)}>
              <strong>{r.name}</strong>
              <span className="muted">{r.students} students · {r.lecturers} lecturers</span>
              <span className={`pill ${r.published ? 'ok' : ''}`}>{r.published ? 'Published' : r.allocated ? 'Allocated' : 'Draft'}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RoundView({ id, onBack }) {
  const [round, setRound] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);

  const refresh = useCallback(async () => {
    const r = await api.getRound(id);
    setRound(r);
    setWeights({ ...DEFAULT_WEIGHTS, ...r.weights });
    setMetrics(r.result ? await api.metrics(id) : null);
  }, [id]);

  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);

  const act = async (fn, okMessage) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); if (okMessage) setNotice(okMessage); } catch (e) { setError(e.message); }
    setBusy(false);
  };

  const importFile = (kind) => (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    act(async () => { await api.importCsv(id, kind, await file.text()); await refresh(); setStale(false); },
      `${kind} imported.`);
  };

  const run = (repair) => act(async () => {
    await api.setWeights(id, weights);
    const r = repair ? await api.repair(id) : await api.run(id);
    await refresh();
    setStale(false);
    return r;
  }, repair ? 'Repaired with minimal changes.' : 'Allocation complete.');

  const setConstraints = (locks, blocks) => act(async () => {
    await api.setConstraints(id, { locks, blocks });
    await refresh();
    setStale(true);
  });

  if (!round) return <p className="muted">{error || 'Loading…'}</p>;

  const lecturers = new Map(round.lecturers.map((l) => [l.id, l]));
  const students = new Map(round.students.map((s) => [s.id, s]));
  const hasData = round.students.length > 0 && round.lecturers.length > 0;
  const totalCapacity = round.lecturers.reduce((a, l) => a + l.capacity, 0);

  return (
    <section>
      <button className="link" onClick={onBack}>← All rounds</button>
      <h1>{round.name} {round.published && <span className="pill ok">Published</span>}</h1>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}

      <div className="panel">
        <h2>1. Data</h2>
        <p>
          <strong>{round.students.length}</strong> students · <strong>{round.lecturers.length}</strong> lecturers ·
          capacity <strong>{totalCapacity}</strong>
          {hasData && totalCapacity < round.students.length &&
            <span className="error"> · not enough capacity for every student</span>}
        </p>
        <div className="row wrap">
          <label className="file">Import lecturers (CSV)<input type="file" accept=".csv,text/csv" onChange={importFile('lecturers')} /></label>
          <label className="file">Import students (CSV)<input type="file" accept=".csv,text/csv" onChange={importFile('students')} /></label>
          <DemoLoader onLoad={(s, l) => act(async () => { await api.demo(id, s, l); await refresh(); setStale(false); }, 'Sample data loaded.')} />
        </div>
        <details>
          <summary>CSV format</summary>
          <pre>{`lecturers.csv
id,name,interests,capacity
L1,Dr. Mensah,"machine learning, data mining",5

students.csv
id,name,topic,prefs
S1,Ama Boateng,"machine learning for hospitals",L1;L3;L2`}</pre>
          <p className="muted">Importing replaces earlier data and clears the current allocation and constraints.</p>
        </details>
      </div>

      <div className="panel">
        <h2>2. Priorities</h2>
        <div className="sliders">
          {Object.entries(WEIGHT_INFO).map(([k, [label, help]]) => (
            <label key={k}>
              <span className="sl-head"><span>{label}</span><output>{weights[k]}</output></span>
              <input type="range" min="0" max="20" value={weights[k]}
                onChange={(e) => { setWeights({ ...weights, [k]: Number(e.target.value) }); setStale(!!round.result); }} />
              <span className="muted small">{help}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="panel">
        <h2>3. Allocate</h2>
        <div className="row wrap">
          <button className="primary" disabled={busy || !hasData} onClick={() => run(false)}>
            {round.result ? 'Run again from scratch' : 'Run allocation'}
          </button>
          <button disabled={busy || !round.result} onClick={() => run(true)}
            title="Keep students with their current supervisor unless a move is worth it">
            Repair (move as few as possible)
          </button>
          <ConstraintCount round={round} />
        </div>
        {stale && round.result && <p className="notice">Settings or constraints changed. Run again or repair to apply them.</p>}
        {round.result && round.result.moved !== null && (
          <p className="muted">Last repair moved {round.result.moved} student(s).</p>
        )}
      </div>

      {round.result && (
        <Results
          round={round} metrics={metrics} lecturers={lecturers} students={students}
          busy={busy} onConstraints={setConstraints}
          onPublish={() => {
            if (window.confirm('Publish results? Students will be able to see their own supervisor and explanation.')) {
              act(async () => { await api.publish(id); await refresh(); }, 'Published.');
            }
          }}
        />
      )}
    </section>
  );
}

function ConstraintCount({ round }) {
  const n = round.locks.length + round.blocks.length;
  return <span className="muted">{n ? `${round.locks.length} locked, ${round.blocks.length} blocked` : 'No constraints'}</span>;
}

function DemoLoader({ onLoad }) {
  const [s, setS] = useState(60);
  const [l, setL] = useState(10);
  return (
    <span className="demo">
      <button onClick={() => onLoad(s, l)}>Load sample data</button>
      <input type="number" min="5" max="400" value={s} onChange={(e) => setS(e.target.value)} aria-label="Sample students" />
      <span className="muted small">students</span>
      <input type="number" min="2" max="40" value={l} onChange={(e) => setL(e.target.value)} aria-label="Sample lecturers" />
      <span className="muted small">lecturers</span>
    </span>
  );
}

function Results({ round, metrics, lecturers, students, busy, onConstraints, onPublish }) {
  const { result } = round;
  const [query, setQuery] = useState('');
  const [onlyBelowFirst, setOnlyBelowFirst] = useState(false);
  const [openId, setOpenId] = useState(null);

  const rows = useMemo(() => result.assignments.filter((a) => {
    const s = students.get(a.studentId);
    if (query && !`${s.name} ${s.id}`.toLowerCase().includes(query.toLowerCase())) return false;
    if (onlyBelowFirst && a.rank === 1) return false;
    return true;
  }), [result, students, query, onlyBelowFirst]);

  const lock = (studentId, lecturerId) => {
    const locks = [...round.locks.filter((x) => x.studentId !== studentId), { studentId, lecturerId }];
    onConstraints(locks, round.blocks);
  };
  const unlock = (studentId) => onConstraints(round.locks.filter((x) => x.studentId !== studentId), round.blocks);
  const block = (studentId, lecturerId) => {
    if (round.blocks.some((b) => b.studentId === studentId && b.lecturerId === lecturerId)) return;
    onConstraints(round.locks.filter((x) => !(x.studentId === studentId && x.lecturerId === lecturerId)),
      [...round.blocks, { studentId, lecturerId }]);
  };
  const unblock = (b) => onConstraints(round.locks, round.blocks.filter((x) => x !== b));

  const m = metrics?.optimised;
  const f = metrics?.firstComeFirstServed;

  return (
    <>
      <div className="panel">
        <h2>4. Results</h2>
        {m && (
          <div className="stats">
            <Stat label="Allocated" value={`${m.assigned}/${m.students}`} />
            <Stat label="Got first choice" value={pct(m.top1Rate)} note={`first-come-first-served: ${pct(f.top1Rate)}`} />
            <Stat label="Got a top-3 choice" value={pct(m.top3Rate)} note={`first-come-first-served: ${pct(f.top3Rate)}`} />
            <Stat label="Busiest lecturer" value={`${m.maxLoad} students`} note={`first-come-first-served: ${f.maxLoad}`} />
          </div>
        )}
        {result.unassigned.length > 0 && (
          <p className="error" role="alert">{result.unassigned.length} student(s) have no supervisor. Add capacity or remove a block, then run again.</p>
        )}

        <h3>Workload</h3>
        <div className="loads">
          {result.loads.map((l) => (
            <div key={l.lecturerId} className="load">
              <span className="load-name">{lecturers.get(l.lecturerId).name}</span>
              <span className="bar"><span className={`fill ${l.load >= l.capacity ? 'full' : ''}`} style={{ width: `${l.capacity ? (100 * l.load) / l.capacity : 0}%` }} /></span>
              <span className="load-n">{l.load}/{l.capacity}</span>
            </div>
          ))}
        </div>

        {(round.locks.length > 0 || round.blocks.length > 0) && (
          <>
            <h3>Coordinator constraints</h3>
            <ul className="chips">
              {round.locks.map((x) => (
                <li key={`l${x.studentId}`}>Lock: {students.get(x.studentId).name} → {lecturers.get(x.lecturerId).name}
                  <button className="x" aria-label="Remove lock" disabled={busy} onClick={() => unlock(x.studentId)}>×</button></li>
              ))}
              {round.blocks.map((x) => (
                <li key={`b${x.studentId}${x.lecturerId}`}>Block: {students.get(x.studentId).name} ✕ {lecturers.get(x.lecturerId).name}
                  <button className="x" aria-label="Remove block" disabled={busy} onClick={() => unblock(x)}>×</button></li>
              ))}
            </ul>
          </>
        )}

        <h3>Allocation</h3>
        <div className="row wrap">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search student" aria-label="Search student" />
          <label className="check"><input type="checkbox" checked={onlyBelowFirst} onChange={(e) => setOnlyBelowFirst(e.target.checked)} /> Only below first choice</label>
          <span className="muted small">{rows.length} shown</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Student</th><th>Supervisor</th><th>Choice</th><th>Topic match</th><th /></tr></thead>
            <tbody>
              {rows.map((a) => {
                const s = students.get(a.studentId);
                const l = a.lecturerId ? lecturers.get(a.lecturerId) : null;
                const isOpen = openId === a.studentId;
                return (
                  <React.Fragment key={a.studentId}>
                    <tr className={isOpen ? 'open' : ''}>
                      <td>{s.name}{a.locked && <span className="pill">locked</span>}</td>
                      <td>{l ? l.name : <em className="error">none</em>}</td>
                      <td>{a.rank ? `#${a.rank}` : '—'}</td>
                      <td>{pct(a.similarity)}</td>
                      <td><button className="link" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : a.studentId)}>{isOpen ? 'Hide' : 'Why?'}</button></td>
                    </tr>
                    {isOpen && (
                      <tr className="detail"><td colSpan="5">
                        <p>{a.explanation.summary}</p>
                        {a.explanation.alternatives.length > 0 && (
                          <ul>{a.explanation.alternatives.map((x) => <li key={x.lecturerId}>{x.text}</li>)}</ul>
                        )}
                        <div className="row wrap">
                          <label className="inline">Lock to
                            <select disabled={busy} value="" onChange={(e) => e.target.value && lock(a.studentId, e.target.value)}>
                              <option value="">choose lecturer…</option>
                              {round.lecturers.filter((x) => x.id !== a.lecturerId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                            </select>
                          </label>
                          {a.locked
                            ? <button disabled={busy} onClick={() => unlock(a.studentId)}>Unlock</button>
                            : l && <button disabled={busy} onClick={() => block(a.studentId, a.lecturerId)}>Block {l.name} for this student</button>}
                        </div>
                      </td></tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <h2>5. Publish</h2>
        <div className="row wrap">
          <a className="button" href={api.exportUrl(round.id)}>Download CSV</a>
          <button className="primary" disabled={busy || result.unassigned.length > 0 || round.published} onClick={onPublish}>
            {round.published ? 'Published' : 'Publish to students'}
          </button>
        </div>
        <p className="muted small">Constraints you add above take effect when you run again or repair.</p>
      </div>
    </>
  );
}

function Stat({ label, value, note }) {
  return (
    <div className="stat">
      <span className="muted small">{label}</span>
      <strong>{value}</strong>
      {note && <span className="muted small">{note}</span>}
    </div>
  );
}
