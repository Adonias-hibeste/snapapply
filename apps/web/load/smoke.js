// k6 smoke test (M7 step 3, D86): a few visitors for 30 seconds on the public pages and the
// signed-in redirect, against the production build. Fails on any error or a slow p95.
//
//   k6 run -e BASE_URL=http://localhost:3100 apps/web/load/smoke.js
//
// Small on purpose: it checks the server stays healthy under a little concurrency, not capacity.
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE_URL || "http://localhost:3100";

export const options = {
  vus: 5,
  duration: "30s",
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(50)<300", "p(95)<800"],
    checks: ["rate>0.99"],
  },
};

export default function () {
  const signIn = http.get(`${BASE}/sign-in`);
  check(signIn, { "sign-in 200": (r) => r.status === 200 });

  for (const page of ["/", "/privacy", "/terms", "/refunds"]) {
    const res = http.get(`${BASE}${page}`);
    check(res, { [`${page} 200`]: (r) => r.status === 200 });
  }

  // Signed out, the app redirects to sign-in rather than erroring.
  const app = http.get(`${BASE}/app`, { redirects: 0 });
  check(app, { "app redirects": (r) => r.status === 307 || r.status === 302 });

  // An unknown proof link is a quiet 404, not a server error.
  const proof = http.get(`${BASE}/p/${"x".repeat(43)}`, {
    responseCallback: http.expectedStatuses(404),
  });
  check(proof, { "unknown proof 404": (r) => r.status === 404 });

  sleep(1);
}
