// 3-way 병합: base(마지막으로 서버와 일치한 상태), local(내 최신), server(현재 서버).
// id/key 단위로 "내가 건드린 항목"만 내 것을 적용하고 나머지는 서버 것을 유지한다.
// 같은 항목을 양쪽이 서로 다르게 바꿨으면 병합 불가 -> { ok:false } (호출자는 절대 덮어쓰지 않는다).
const LISTS = { transactions: 'id', monthlyExpenses: 'id', annualExpenses: 'id', savingsPlans: 'id', categories: 'id', merchantRules: 'key' };
const SCALARS = ['salary', 'ledgerMonth', 'dashboardAllocation'];

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'undefined';
}
const same = (a, b) => stable(a) === stable(b);

function mergeScalar(base, local, server) {
  if (same(local, base)) return { ok: true, value: server };
  if (same(server, base) || same(server, local)) return { ok: true, value: local };
  return { ok: false };
}

function mergeList(name, keyName, base = [], local = [], server = []) {
  const index = (rows) => new Map(rows.map((row) => [row[keyName], row]));
  const [b, l, s] = [index(base), index(local), index(server)];
  const ids = [...new Set([...s.keys(), ...l.keys()])];
  const out = [];
  for (const id of ids) {
    let chosen;
    if (same(l.get(id), b.get(id))) chosen = s.get(id);
    else if (same(s.get(id), b.get(id)) || same(s.get(id), l.get(id))) chosen = l.get(id);
    else return { ok: false, conflict: `${name}:${id}` };
    if (chosen !== undefined) out.push(chosen);
  }
  return { ok: true, value: out };
}

export function mergeStates(base, local, server) {
  if (!base || !local || !server) return { ok: false, conflict: 'no-base' };
  const state = { ...server };
  for (const key of SCALARS) {
    const result = mergeScalar(base[key], local[key], server[key]);
    if (!result.ok) return { ok: false, conflict: key };
    if (result.value === undefined) delete state[key]; else state[key] = result.value;
  }
  for (const [name, keyName] of Object.entries(LISTS)) {
    if (base[name] === undefined && local[name] === undefined && server[name] === undefined) continue;
    const result = mergeList(name, keyName, base[name], local[name], server[name]);
    if (!result.ok) return result;
    state[name] = result.value;
  }
  return { ok: true, state };
}
