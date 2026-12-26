// Empty in development (Vite proxies /api). In production, the backend's address.
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

async function request(method, path, body, type = 'application/json') {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': type },
    body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* not json */ }
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}

export const api = {
  listRounds: () => request('GET', '/rounds'),
  createRound: (name) => request('POST', '/rounds', { name }),
  getRound: (id) => request('GET', `/rounds/${id}`),
  importCsv: (id, kind, csv) => request('POST', `/rounds/${id}/${kind}`, csv, 'text/csv'),
  demo: (id, students, lecturers) => request('POST', `/rounds/${id}/demo`, { students, lecturers }),
  setWeights: (id, w) => request('PUT', `/rounds/${id}/weights`, w),
  setConstraints: (id, c) => request('PUT', `/rounds/${id}/constraints`, c),
  run: (id) => request('POST', `/rounds/${id}/run`),
  repair: (id) => request('POST', `/rounds/${id}/reallocate`),
  metrics: (id) => request('GET', `/rounds/${id}/metrics`),
  publish: (id) => request('POST', `/rounds/${id}/publish`),
  exportUrl: (id) => `${BASE}/api/rounds/${id}/export.csv`,
};
