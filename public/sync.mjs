import { DEFAULT_SALARY } from './calculator.mjs';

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

export function isMeaningfullyEmpty(state) {
  return state.transactions.length === 0
    && state.monthlyExpenses.length === 0
    && state.annualExpenses.length === 0
    && state.salary === DEFAULT_SALARY;
}

async function fetchServerState() {
  try {
    const response = await fetch('/api/state', { credentials: 'include' });
    if (response.status === 401) return { authenticated: false, state: null };
    if (!response.ok) return { authenticated: false, state: null };
    return { authenticated: true, state: await response.json() };
  } catch {
    return { authenticated: false, state: null };
  }
}

export async function loadDashboardState() {
  try {
    const response = await fetch('/api/state', { credentials: 'include' });
    if (response.status === 401) return { status: 'unauthenticated', state: null };
    if (response.status === 403) return { status: 'forbidden', state: null };
    if (!response.ok) return { status: 'error', state: null };
    const state = await response.json();
    ready = true;
    return { status: 'ok', state };
  } catch {
    return { status: 'error', state: null };
  }
}

// keepalive: true로 보내면 pagehide/탭 종료 직후에도 이미 시작된 요청은 브라우저가 이어서
// 전송한다. 디바운스가 없어진 지금은 모든 PUT이 "즉시 보내는" 요청이므로 항상 켜둔다.
async function pushNow(state) {
  try {
    const response = await fetch('/api/state', {
      method: 'PUT',
      credentials: 'include',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function reportStatus(statusElement, ok, mySeq) {
  // 보낸 뒤 응답이 오기 전에 더 최신 edit이 이미 큐에 들어갔다면(seq 증가) 이 응답은 낡은
  // 것이다 — 뒤이어 최신 상태를 보내는 전송이 자신의 결과로 상태 텍스트를 갱신할 것이므로
  // 여기서는 건드리지 않는다.
  if (!statusElement || mySeq !== seq) return;
  statusElement.textContent = ok
    ? '계정과 동기화됩니다.'
    : '계정 동기화에 실패했습니다 — 이 기기에는 저장되어 있습니다.';
}

async function sendLoop() {
  sending = true;
  while (dirty) {
    dirty = false;
    const stateToSend = latestState;
    const statusElement = latestStatusElement;
    const mySeq = seq;
    const ok = await pushNow(stateToSend);
    reportStatus(statusElement, ok, mySeq);
  }
  sending = false;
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
        await pushNow(localState);
        statusElement.textContent = '이 기기의 데이터를 계정에 저장했습니다. 이제 다른 기기에서도 보입니다.';
        return null;
      }
      statusElement.textContent = '계정에 저장된 데이터로 동기화했습니다.';
      return serverState;
    }
    if (!isMeaningfullyEmpty(localState)) {
      await pushNow(localState);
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
  if (!ready) return;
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
  if (!ready) return false;
  if (!dirty) return sending;
  dirty = false;
  const stateToSend = latestState;
  const statusElement = latestStatusElement;
  const mySeq = seq;
  const ok = await pushNow(stateToSend);
  reportStatus(statusElement, ok, mySeq);
  return ok;
}
