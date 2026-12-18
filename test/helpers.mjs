import { mkdtemp } from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import jwt from 'jsonwebtoken';

export const SECRET = 'test-secret-test-secret-test-secret-0123456789';
// 테스트 서버 공용 헬퍼: 임시 DATA_DIR, 실제 앱, ADMIN 쿠키 발급.
export async function startServer(prefix = 'finance-test-') {
  process.env.JWT_SECRET = SECRET;
  process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), prefix));
  const { createApp } = await import('../src/app.mjs');
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { server, base, dataDir: process.env.DATA_DIR, close: () => new Promise((resolve) => server.close(resolve)) };
}
export const cookieFor = (sub, role = 'ADMIN') => `orchestration_session=${jwt.sign({ sub, role }, SECRET, { expiresIn: '1h' })}`;
export const fullState = (transactions = [], extra = {}) => ({
  salary: 2500000, monthlyExpenses: [], annualExpenses: [],
  categories: [{ id: 'expense-food', name: '식비', kind: 'expense' }, { id: 'expense-shopping', name: '쇼핑', kind: 'expense' }],
  transactions, ...extra,
});
export const entry = (id, over = {}) => ({ id, date: '2026-12-15', type: 'expense', amount: 5800, categoryId: 'expense-food', note: `n-${id}`, ...over });
