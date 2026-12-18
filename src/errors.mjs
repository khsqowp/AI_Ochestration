// 라우트가 던지는 타입 있는 HTTP 오류. 오류 핸들러가 status/code/message만 응답에 싣는다(스택·내부 정보 없음).
export class HttpError extends Error {
  constructor(status, message, code, extra = {}) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
