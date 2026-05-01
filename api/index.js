export const config = { runtime: "edge" };

const FORWARD_BASE_URL = (process.env.TARGET_DOMAIN || "").replace(/\/$/, "");

const IGNORED_HEADERS = new Set([
  "host",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "forwarded",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-port",
]);

export default async function proxyHandler(request) {
  if (!FORWARD_BASE_URL) {
    return new Response("Misconfigured: TARGET_DOMAIN is not set", {
      status: 500,
    });
  }

  try {
    const urlPathIndex = request.url.indexOf("/", 8);
    const forwardUrl =
      urlPathIndex === -1
        ? FORWARD_BASE_URL + "/"
        : FORWARD_BASE_URL + request.url.slice(urlPathIndex);

    const filteredHeaders = new Headers();
    let clientIpAddress = null;

    for (const [headerKey, headerValue] of request.headers) {
      if (IGNORED_HEADERS.has(headerKey)) continue;
      if (headerKey.startsWith("x-vercel-")) continue;

      if (headerKey === "x-real-ip") {
        clientIpAddress = headerValue;
        continue;
      }

      if (headerKey === "x-forwarded-for") {
        if (!clientIpAddress) clientIpAddress = headerValue;
        continue;
      }

      filteredHeaders.set(headerKey, headerValue);
    }

    if (clientIpAddress) {
      filteredHeaders.set("x-forwarded-for", clientIpAddress);
    }

    const httpMethod = request.method;
    const shouldIncludeBody = httpMethod !== "GET" && httpMethod !== "HEAD";

    return await fetch(forwardUrl, {
      method: httpMethod,
      headers: filteredHeaders,
      body: shouldIncludeBody ? request.body : undefined,
      duplex: "half",
      redirect: "manual",
    });
  } catch (error) {
    console.error("Proxy relay error:", error);
    return new Response("Bad Gateway: Tunnel Failed", { status: 502 });
  }
}
