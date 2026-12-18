import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// scripts/deploy.sh를 가짜 docker/curl과 로컬 bare origin으로 실행한다. 운영 환경에는 아무 영향이 없다.
const REAL_SCRIPT = path.resolve(import.meta.dirname, '../scripts/deploy.sh');
const sh = (cmd, cwd, env = {}) => { const r = spawnSync('bash', ['-c', cmd], { cwd, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', ...env }, encoding: 'utf8' }); assert.equal(r.status, 0, `${cmd}\n${r.stderr}`); return r.stdout.trim(); };

const DOCKER_SHIM = `#!/usr/bin/env bash
echo "docker $* [IMAGE_TAG=\${IMAGE_TAG:-}]" >> "$SHIM_DIR/docker.log"
mkdir -p "$SHIM_DIR/tags"
case "$1" in
  compose)
    shift; while [[ \${1:-} == -* ]]; do shift 2; done
    case "$1" in
      ps) [[ -f "$SHIM_DIR/has-container" ]] && echo cid123; exit 0 ;;
      build) [[ -f "$SHIM_DIR/fail-build" ]] && { echo "build boom" >&2; exit 1; }; exit 0 ;;
      up) [[ -f "$SHIM_DIR/fail-up" ]] && exit 1; echo "\${IMAGE_TAG:-}" > "$SHIM_DIR/current-tag"; exit 0 ;;
      *) exit 0 ;;
    esac ;;
  inspect) echo sha256:runningimage; exit 0 ;;
  tag) touch "$SHIM_DIR/tags/$(echo "$3" | tr '/:' '__')"; exit 0 ;;
  image) case "$2" in inspect) [[ -f "$SHIM_DIR/tags/$(echo "$3" | tr '/:' '__')" ]]; exit $? ;; *) exit 0 ;; esac ;;
  volume) exit 0 ;;
  run)
    case "$*" in
      *chown*) rm -f "$SHIM_DIR/stray"; exit 0 ;;
      *find*) [[ -f "$SHIM_DIR/stray" ]] && echo /data/user.json; exit 0 ;;
    esac; exit 0 ;;
  *) exit 0 ;;
esac
`;
const CURL_SHIM = `#!/usr/bin/env bash
echo "curl $*" >> "$SHIM_DIR/curl.log"
if [[ -f "$SHIM_DIR/bad-tag" && -f "$SHIM_DIR/current-tag" && "$(cat "$SHIM_DIR/current-tag")" == "$(cat "$SHIM_DIR/bad-tag")" ]]; then exit 22; fi
exit 0
`;
// macOS에는 flock이 없다. 같은 flock(2) 의미를 fd 9에 대해 흉내 낸다(리눅스에서는 진짜 flock이 먼저 잡힌다).
const FLOCK_SHIM = `#!/usr/bin/env bash
exec perl -MFcntl=:flock -e 'open(my $f, "<&=", 9) or exit 2; flock($f, LOCK_EX|LOCK_NB) or exit 1;'
`;

function sandbox() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'finance-deploy-'));
  const shim = path.join(root, 'shim'), bin = path.join(root, 'bin');
  for (const d of [shim, bin, path.join(root, 'home')]) mkdirSync(d, { recursive: true });
  const put = (name, body) => { const f = path.join(bin, name); writeFileSync(f, body); chmodSync(f, 0o755); };
  put('docker', DOCKER_SHIM); put('curl', CURL_SHIM); put('sleep', '#!/usr/bin/env bash\nexit 0\n');
  if (spawnSync('which', ['flock']).status !== 0) put('flock', FLOCK_SHIM);
  const origin = path.join(root, 'origin.git'), seed = path.join(root, 'seed'), work = path.join(root, 'work');
  sh(`git init -q --bare -b finance "${origin}" && git init -q -b finance "${seed}"`, root);
  mkdirSync(path.join(seed, 'scripts'));
  copyFileSync(REAL_SCRIPT, path.join(seed, 'scripts/deploy.sh'));
  writeFileSync(path.join(seed, 'docker-compose.yml'), 'services: {}\n');
  sh(`git add -A && git commit -qm c1 && git remote add origin "${origin}" && git push -q origin finance`, seed);
  sh(`git clone -q -b finance "${origin}" "${work}"`, root);
  const commit = (msg) => { writeFileSync(path.join(seed, 'app.txt'), `${msg}\n${Math.random()}`); sh(`git add -A && git commit -qm "${msg}" && git push -q origin finance`, seed); return sh('git rev-parse HEAD', seed); };
  const env = { PATH: `${bin}:${process.env.PATH}`, HOME: path.join(root, 'home'), SHIM_DIR: shim, DEPLOY_SLEEP: '0', HEALTH_URL: 'http://shim/healthz' };
  const stateDir = path.join(root, 'home/.local/state/ochestration_finance');
  const run = () => spawnSync('bash', [path.join(work, 'scripts/deploy.sh')], { env, encoding: 'utf8', cwd: root });
  const log = () => readFileSync(path.join(root, 'home/logs/host/finance-deploy.log'), 'utf8');
  const dockerLog = () => (existsSync(path.join(shim, 'docker.log')) ? readFileSync(path.join(shim, 'docker.log'), 'utf8') : '');
  const flag = (name, content = '1') => writeFileSync(path.join(shim, name), content);
  const head = () => sh('git rev-parse HEAD', work);
  return { root, work, shim, stateDir, env, run, log, dockerLog, flag, head, commit, seedHead: () => sh('git rev-parse HEAD', seed), done: () => rmSync(root, { recursive: true, force: true }) };
}
const branchOf = (s) => sh('git branch --show-current', s.work);
const clean = (s) => sh('git status --porcelain --untracked-files=no', s.work) === '';

test('success: fast-forwards, builds, starts the new image tag, no failed-sha', () => {
  const s = sandbox();
  try {
    s.flag('has-container'); const c2 = s.commit('c2');
    const r = s.run();
    assert.equal(r.status, 0, r.stderr + s.log());
    assert.equal(s.head(), c2); assert.match(s.log(), /DEPLOYED/);
    assert.match(s.dockerLog(), new RegExp(`up -d --no-build \\[IMAGE_TAG=${c2.slice(0, 12)}\\]`));
    assert.equal(existsSync(path.join(s.stateDir, 'failed-sha')), false);
    assert.equal(branchOf(s), 'finance'); assert.ok(clean(s));
    assert.equal(s.run().status, 0); assert.match(s.log(), /CURRENT/);
  } finally { s.done(); }
});

test('build failure: code rolled back on the branch (not detached), running service untouched, failed-sha recorded and not retried', () => {
  const s = sandbox();
  try {
    s.flag('has-container'); s.flag('fail-build'); const before = s.head(); const c2 = s.commit('bad');
    const r = s.run();
    assert.equal(r.status, 1);
    assert.equal(s.head(), before, 'HEAD back at the previous commit');
    assert.equal(branchOf(s), 'finance', 'not detached'); assert.ok(clean(s));
    assert.equal(readFileSync(path.join(s.stateDir, 'failed-sha'), 'utf8').trim(), c2);
    assert.doesNotMatch(s.dockerLog(), / up -d/, 'service never restarted');
    s.run(); assert.match(s.log(), /SKIP FAILED SHA/);
    const c3 = s.commit('good'); rmSync(path.join(s.shim, 'fail-build'));
    assert.equal(s.run().status, 0); assert.equal(s.head(), c3, 'a new commit is tried again');
    assert.equal(existsSync(path.join(s.stateDir, 'failed-sha')), false);
  } finally { s.done(); }
});

test('health failure after up: previous image is restarted, branch restored, failed-sha written', () => {
  const s = sandbox();
  try {
    s.flag('has-container'); const before = s.head(); const c2 = s.commit('unhealthy');
    s.flag('bad-tag', c2.slice(0, 12));
    const r = s.run();
    assert.equal(r.status, 1);
    assert.match(s.log(), /ROLLED BACK/);
    assert.equal(s.head(), before); assert.equal(branchOf(s), 'finance'); assert.ok(clean(s));
    assert.equal(readFileSync(path.join(s.stateDir, 'failed-sha'), 'utf8').trim(), c2);
    const ups = s.dockerLog().split('\n').filter((l) => /up -d --no-build/.test(l));
    assert.equal(ups.length, 2); assert.match(ups[1], new RegExp(`IMAGE_TAG=${before.slice(0, 12)}`), 'rollback starts the previous tag');
    assert.equal(readFileSync(path.join(s.shim, 'current-tag'), 'utf8').trim(), before.slice(0, 12));
  } finally { s.done(); }
});

test('rollback with no previous container/image is reported honestly instead of pretending', () => {
  const s = sandbox();
  try {
    const c2 = s.commit('first'); s.flag('bad-tag', c2.slice(0, 12));
    assert.equal(s.run().status, 1); assert.match(s.log(), /NO PREVIOUS IMAGE/);
  } finally { s.done(); }
});

test('flock: a held lock makes the run exit 0 untouched; a stale lock file does not block; the lock file is never removed', async () => {
  const s = sandbox();
  try {
    s.commit('c2'); mkdirSync(s.stateDir, { recursive: true });
    const lock = path.join(s.stateDir, 'deploy.lock');
    const holder = spawn('perl', ['-MFcntl=:flock', '-e', 'open(F,">>",$ARGV[0]) or die; flock(F,LOCK_EX|LOCK_NB) or die "busy"; print "held\\n"; $|=1; sleep 60;', lock], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((resolve) => holder.stdout.once('data', resolve));
    const before = s.head();
    const blocked = s.run();
    assert.equal(blocked.status, 0); assert.match(s.log(), /LOCKED/);
    assert.equal(s.head(), before, 'nothing happened while locked');
    assert.ok(existsSync(lock), 'another process lock file is not removed');
    holder.kill('SIGKILL'); await new Promise((resolve) => holder.once('exit', resolve));
    assert.ok(existsSync(lock), 'stale lock file remains (killed holder)');
    const after = s.run();
    assert.equal(after.status, 0, after.stderr + s.log()); assert.match(s.log(), /DEPLOYED/);
    assert.ok(existsSync(lock), 'own lock file is not deleted either');
  } finally { s.done(); }
});

test('refuses to deploy a dirty tree or the wrong branch and changes nothing', () => {
  const s = sandbox();
  try {
    s.commit('c2'); const before = s.head();
    writeFileSync(path.join(s.work, 'docker-compose.yml'), 'services: {x: {}}\n');
    assert.equal(s.run().status, 1); assert.match(s.log(), /dirty/); assert.equal(s.head(), before);
    sh('git checkout -q -- . && git checkout -q -b other', s.work);
    assert.equal(s.run().status, 1); assert.match(s.log(), /branch is other/);
    assert.equal(s.head(), before);
  } finally { s.done(); }
});

test('volume owner migration: only on mismatch, service stopped before chown, chown before up; idempotent', () => {
  const s = sandbox();
  try {
    s.flag('has-container'); s.flag('stray'); s.commit('c2');
    assert.equal(s.run().status, 0, s.log());
    const lines = s.dockerLog().split('\n');
    const idx = (re) => lines.findIndex((l) => re.test(l));
    assert.ok(idx(/compose.* stop finance/) > idx(/compose.* build/), 'stop after build');
    assert.ok(idx(/chown -R 1000:1000 \/data/) > idx(/compose.* stop finance/), 'chown after stop');
    assert.ok(idx(/up -d --no-build/) > idx(/chown -R/), 'up after chown');
    assert.match(s.log(), /MIGRATE done/);
    s.commit('c3');
    assert.equal(s.run().status, 0);
    assert.equal(s.dockerLog().split('\n').filter((l) => /chown -R/.test(l)).length, 1, 'no second chown when owners already match');
  } finally { s.done(); }
});

test('PAUSE file skips everything', () => {
  const s = sandbox();
  try {
    s.commit('c2'); mkdirSync(s.stateDir, { recursive: true }); writeFileSync(path.join(s.stateDir, 'PAUSE'), '');
    const before = s.head(); assert.equal(s.run().status, 0); assert.match(s.log(), /PAUSED/); assert.equal(s.head(), before);
  } finally { s.done(); }
});
