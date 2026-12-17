# ochestration_finance

개인 금융 관리 페이지입니다. 급여 배분 계산, 월간·연간 고정지출, 가계부, 사용자 카테고리, 저축 계획을 제공합니다. Ochestration 계정으로 로그인하면 어느 기기에서든 같은 데이터가 동기화됩니다. 로그인하지 않은 경우에는 브라우저 `localStorage`에만 저장되며 서버로 전송하지 않습니다.

## 로컬 실행

```bash
npm ci
npm start
# http://localhost:5555
```

## 테스트

```bash
npm test
```

## Docker

```bash
docker compose up -d
```

`ochestration_app` 외부 네트워크가 미리 있어야 합니다(Ochestration 메인 스택이 먼저 실행되어야 함). Cloudflare Tunnel의 Service URL은 컨테이너 네트워크 기준 `http://finance:5555`입니다.

## 인증

`JWT_SECRET` 환경변수를 Ochestration 메인 앱과 동일하게 맞춰야 로그인 연동이 됩니다(`.env.example` 참고). 자세한 동작 방식은 `CLAUDE.md`를 보세요.
