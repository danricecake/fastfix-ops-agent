export async function getErrorsForApp(serviceId, baseUrl, secret, since, minCount) {
  try {
    const sinceStr = since.toISOString();
    const url = `${baseUrl}/platform/ops/errors/?since=${sinceStr}&min_count=${minCount}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (!res.ok) {
      console.warn(`[inapp] ${baseUrl} returned ${res.status}`);
      return [];
    }
    const { errors } = await res.json();
    return errors.map((e) => ({
      fingerprint: e.fingerprint,
      source: "inapp",
      serviceId,
      exceptionType: e.exception_type,
      message: e.message,
      traceback: e.traceback,
      file: e.file,
      line: e.line,
      count: e.count,
      firstSeen: e.first_seen,
      lastSeen: e.last_seen,
      tenantSlug: e.tenant_slug,
      requestPath: e.request_path,
      requestMethod: e.request_method,
    }));
  } catch (err) {
    console.error(`[inapp] Failed to fetch from ${baseUrl}: ${err.message}`);
    return [];
  }
}
