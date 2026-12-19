export class HttpError extends Error {
  constructor(status, message, code = undefined, extra = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

export async function readJson(request) {
  let text;
  try {
    text = await request.text();
  } catch {
    throw new HttpError(400, "请求体不是合法的 JSON", "BADJSON");
  }
  if (!text || !text.trim()) return {};
  try {
    const value = JSON.parse(text);
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("not an object");
    }
    return value;
  } catch {
    throw new HttpError(400, "请求体不是合法的 JSON", "BADJSON");
  }
}

export function errorResponse(err) {
  if (err instanceof HttpError) {
    return json({ error: err.message, code: err.code, ...(err.extra || {}) }, err.status);
  }
  console.error("unhandled error", err && err.stack ? err.stack : err);
  return json({ error: "服务器内部错误", code: "INTERNAL" }, 500);
}

export function isUniqueViolation(err) {
  return /UNIQUE constraint failed/i.test(String(err && err.message));
}
