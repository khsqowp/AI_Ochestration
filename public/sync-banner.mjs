import { onProblem } from './sync.mjs';

// 저장 실패/충돌을 사라지지 않는 배너로 보여준다(textContent만 사용). 성공하면 스스로 사라진다.
export function installSyncBanner(doc = document) {
  const banner = doc.createElement('div');
  banner.className = 'sync-banner';
  banner.setAttribute('role', 'alert');
  banner.hidden = true;
  const text = doc.createElement('span');
  const retry = doc.createElement('button');
  retry.type = 'button'; retry.textContent = '다시 시도';
  banner.append(text, retry);
  doc.body.prepend(banner);
  let retryFn = null;
  retry.addEventListener('click', () => { if (retryFn) retryFn(); });
  return onProblem((problem) => {
    banner.hidden = !problem;
    text.textContent = problem?.message ?? '';
    retryFn = problem?.retry ?? null;
    retry.hidden = !retryFn;
  });
}
