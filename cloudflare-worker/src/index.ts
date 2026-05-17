export interface Env {
  APP_ENV: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === "/health") {
      return Response.json({
        ok: true,
        service: "propertyscout-worker",
        environment: env.APP_ENV,
        timestamp: new Date().toISOString(),
      });
    }

    return Response.json({
      ok: true,
      message: "PropertyScout Cloudflare Worker scaffold is running.",
      hint: "Use /health for a lightweight health check.",
    });
  },
};
