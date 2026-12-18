import { DEFAULT_SALARY } from './calculator.mjs';
import { mergeStates } from './merge.mjs';

// 최초 GET으로 서버 상태를 한 번 확인하기 전까지는 어떤 push도 보내지 않는다. 이 플래그 없이는
// 페이지 로드 직후의 기본값 persist()가 느린 네트워크에서 서버의 실제 데이터보다 먼저 도착해
// 지워버리는 경쟁 상태가 생긴다(실제로 발생함, 2026-11-11).
let ready = false;

// 디바운스 없이 매 변경을 즉시 전송한다. 전송은 아래 상태로 직렬화된다:
// - sending: 현재 pushNow() fetch가 진행 중인지
// - dirty: sending 중에 더 최신 상태가 들어와서 다시 보내야 하는지
// - latestState/latestStatusElement: 다음에(혹은 지금) 보낼 가장 최신 상태
// - seq: queueSync가 호출될 때마다 증가하는 단조 토큰. 응답이 도착했을 때 그 사이 더
//   최신 요청이 큐에 들어왔다면(seq가 이미 더 커짐) 그 응답으로 상태 텍스트를 갱신하지
//   않는다 — 느리게 도착한 과거 응답이 화면상 최신 결과를 덮어쓰는 것을 막는다.
let sending = false;
let dirty = false;
let latestState = null;
let latestStatusElement = null;
let seq = 0;

// 서버 revision(낙관적 동시성)과 "마지막으로 서버와 일치한 상태"(base, 3-way 병합용).
let revision = null;
let base = null;
let blocked = false; // 병합 불가 충돌 후에는 새로고침 전까지 어떤 것도 덮어쓰지 않는다.
let mergeHandler = null;
let shrinkConfirmed = false;
const problemListeners = new Set();

export function setMergeHandler(fn) { mergeHandler = fn; }
export function onProblem(fn) { problemListeners.add(fn); return () => problemListeners.delete(fn); }
// 다음 PUT 한 번에만 X-Confirm-Shrink를 붙인다(명시적 전체 삭제/복원 동작 전용; 현재 UI에는 없음).
export function confirmNextShrink() { shrinkConfirmed = true; }
function emit(problem) {
  for (const fn of problemListeners) { try { fn(problem); } catch { /* 리스너 오류가 동기화를 막지 않는다 */ } }
}

const FAIL_PREFIX = '저장 실패 — 새로고침하면 변경이 사라질 수 있습니다';
function failureDetail(result) {
  if (result.status === 401 || result.status === 403) return '로그인이 만료되었거나 권한이 없습니다';
  if (result.status === 413) return '데이터가 너무 커서 서버가 거부했습니다';
  if (result.code === 'shrink_confirmation_required') return '항목이 한꺼번에 크게 줄어드는 저장은 확인 없이 허용되지 않습니다';
  if (result.status === 0) return '네트워크 오류';
  return `서버 응답 ${result.status}`;
}

export function isMeaningfullyEmpty(state) {
  return state.transactions.length === 0
    && state.monthlyExpenses.length === 0
    && state.annualExpenses.length === 0
    && state.salary === DEFAULT_SALARY;
}

async function readJson(response) {
  try { return await response.json(); } catch { return null; }
}

function withoutRevision(state) {
  const { revision: _drop, ...rest } = state ?? {};
  return rest;
}

function adopt(state, rev) {
  if (Number.isSafeInteger(rev)) revision = rev;
  if (state && typeof state === 'object') base = withoutRevision(state);
}

async function fetchServer() {
  try {
    const response = await fetch('/api/state', { credentials: 'include' });
    if (!response.ok) return { ok: false, status: response.status };
    const state = await readJson(response);
    return { ok: true, status: response.status, state, revision: Number.isSafeInteger(state?.revision) ? state.revision : null };
  } catch {
    return { ok: false, status: 0 };
  }
}

async function fetchServerState() {
  const result = await fetchServer();
  if (!result.ok) return { authenticated: false, state: null };
  adopt(result.state, result.revision);
  return { authenticated: true, state: result.state };
}

export async function loadDashboardState() {
  try {
    const response = await fetch('/api/state', { credentials: 'include' });
    if (response.status === 401) return { status: 'unauthenticated', state: null };
    if (response.status === 403) return { status: 'forbidden', state: null };
    if (!response.ok) return { status: 'error', state: null };
    const state = await response.json();
    adopt(state, state?.revision);
    ready = true;
    return { status: 'ok', state };
  } catch {
    return { status: 'error', state: null };
  }
}

// keepalive: true로 보내면 pagehide/탭 종료 직후에도 이미 시작된 요청은 브라우저가 이어서
// 전송한다. 디바운스가 없어진 지금은 모든 PUT이 "즉시 보내는" 요청이므로 항상 켜둔다.
async function pushNow(state, rev = revision) {
  const headers = { 'Content-Type': 'application/json', 'If-Match': `"${rev ?? 0}"` };
  if (shrinkConfirmed) { headers['X-Confirm-Shrink'] = 'yes'; shrinkConfirmed = false; }
  try {
    const response = await fetch('/api/state', { method: 'PUT', credentials: 'include', keepalive: true, headers, body: JSON.stringify(state) });
    const body = await readJson(response);
    if (response.ok) adopt(body, body?.revision);
    return { ok: response.ok, status: response.status, code: body?.code };
  } catch {
    return { ok: false, status: 0 };
  }
}

// 409(revision_conflict): 서버 최신본을 받아 규칙대로 병합해 다시 보낸다. 병합 불가면 덮어쓰지 않고 멈춘다.
// 병합과 UI 반영 사이에는 await가 없다(그 사이 들어온 최신 편집을 잃지 않기 위해).
async function resolveConflict() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const server = await fetchServer();
    if (!server.ok || server.revision === null) return { ok: false, status: server.status || 0 };
    const merged = mergeStates(base, latestState, withoutRevision(server.state));
    if (!merged.ok) {
      blocked = true;
      emit({ kind: 'conflict', message: '다른 기기에서 같은 항목이 먼저 바뀌어 충돌했습니다. 이 변경은 저장되지 않았습니다 — 새로고침해서 최신 데이터를 확인하세요.', retry: null });
      return { ok: false, conflict: true, status: 409 };
    }
    dirty = false;
    latestState = merged.state;
    if (mergeHandler) mergeHandler(merged.state);
    const result = await pushNow(merged.state, server.revision);
    if (result.status !== 409 || result.code !== 'revision_conflict') return result;
  }
  return { ok: false, status: 409 };
}

async function pushWithResolve(state) {
  const result = await pushNow(state);
  return result.status === 409 && result.code === 'revision_conflict' ? resolveConflict() : result;
}

function reportStatus(statusElement, result, mySeq) {
  if (result.ok) emit(null);
  else if (!result.conflict) emit({ kind: 'save-failed', message: `${FAIL_PREFIX} (${failureDetail(result)})`, retry: retrySync });
  // 보낸 뒤 응답이 오기 전에 더 최신 edit이 이미 큐에 들어갔다면(seq 증가) 이 응답은 낡은
  // 것이다 — 뒤이어 최신 상태를 보내는 전송이 자신의 결과로 상태 텍스트를 갱신할 것이므로
  // 여기서는 건드리지 않는다.
  if (!statusElement || mySeq !== seq) return;
  statusElement.textContent = result.ok
    ? '계정과 동기화됩니다.'
    : result.conflict ? '충돌로 저장하지 못했습니다 — 새로고침이 필요합니다.' : '계정 동기화에 실패했습니다 — 저장되지 않았을 수 있습니다.';
}

async function sendLoop() {
  sending = true;
  try {
    while (dirty && !blocked) {
      dirty = false;
      const stateToSend = latestState;
      const statusElement = latestStatusElement;
      const mySeq = seq;
      const result = await pushWithResolve(stateToSend);
      reportStatus(statusElement, result, mySeq);
      if (!result.ok) break; // 실패 시 무한 재시도하지 않는다. 다음 편집이나 '다시 시도'가 재전송한다.
    }
  } finally {
    sending = false;
  }
}

/** 배너의 '다시 시도' 버튼: 마지막 상태를 다시 보낸다(충돌로 멈춘 경우에는 새로고침만 가능). */
export function retrySync() {
  if (!ready || blocked || !latestState) return;
  dirty = true;
  if (!sending) void sendLoop();
}

/**
 * 로그인돼 있으면 서버 데이터를 신뢰해 로컬을 덮어쓴다 — 단, 로컬에 이미 쌓인 기록이 있는데
 * 서버는 비어있는 "첫 로그인" 상황에서는 반대로 로컬을 서버에 올려 보존한다.
 * 로그인 안 돼 있으면(401) 지금처럼 이 기기의 localStorage만 쓴다(statusElement에 안내).
 */
export async function syncOnLoad(localState, statusElement) {
  const localSnapshot = JSON.stringify(localState);
  try {
    const { authenticated, state: serverState } = await fetchServerState();
    if (!authenticated) {
      statusElement.textContent = '로그인하면 어떤 기기에서든 같은 계정으로 동기화됩니다.';
      return null;
    }
    if (serverState && !isMeaningfullyEmpty(serverState)) {
      if (JSON.stringify(localState) !== localSnapshot) {
        latestState = localState;
        reportStatus(null, await pushWithResolve(localState), seq);
        statusElement.textContent = '이 기기의 데이터를 계정에 저장했습니다. 이제 다른 기기에서도 보입니다.';
        return null;
      }
      statusElement.textContent = '계정에 저장된 데이터로 동기화했습니다.';
      return withoutRevision(serverState);
    }
    if (!isMeaningfullyEmpty(localState)) {
      latestState = localState;
      reportStatus(null, await pushWithResolve(localState), seq);
      statusElement.textContent = '이 기기의 데이터를 계정에 저장했습니다. 이제 다른 기기에서도 보입니다.';
      return null;
    }
    statusElement.textContent = '계정과 동기화됩니다.';
    return null;
  } finally {
    ready = true; // 이 시점 이후부터만 queueSync가 실제로 push를 내보낸다.
  }
}

/**
 * 매 변경마다 즉시 PUT을 보낸다. 이미 전송 중이면 새 상태를 "다음에 보낼 최신 상태"로만
 * 기록해두고(dirty), 현재 전송이 끝나는 즉시 그 최신 상태를 바로 이어서 보낸다 — 두 요청이
 * 동시에 날아가는 일은 없으므로 응답이 역전돼 서버에 과거 상태가 덮어써지는 일이 없다.
 */
export function queueSync(state, statusElement) {
  if (!ready || blocked) return;
  seq += 1;
  latestState = state;
  latestStatusElement = statusElement;
  dirty = true;
  if (!sending) void sendLoop();
}

/**
 * pagehide/visibilitychange에서 호출한다. 디바운스가 없어졌으므로 대부분의 경우 이미
 * 요청이 보내졌거나 전송 중(그리고 keepalive라 언로드 후에도 전송이 이어짐)이라 할 일이
 * 없다. 유일하게 남는 틈은 "현재 전송이 끝나길 기다리는 중(dirty=true)"인 아주 최신 edit —
 * 그 edit은 아직 fetch가 시작되지 않았으므로 keepalive도 소용없다. 그 경우에만 지금 바로
 * 별도 keepalive 요청으로 밀어 보내 유실을 막는다.
 */
export async function flushSync() {
  if (!ready || blocked) return false;
  if (!dirty) return sending;
  dirty = false;
  const stateToSend = latestState;
  const statusElement = latestStatusElement;
  const mySeq = seq;
  const result = await pushWithResolve(stateToSend);
  reportStatus(statusElement, result, mySeq);
  return result.ok;
}
