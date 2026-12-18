import { unavailable } from "./_launch.js";

export function onRequest({ request, next }) {
  const path = new URL(request.url).pathname;
  if (path === "/api/unsubscribe" && ["GET", "POST"].includes(request.method)) return next();
  return unavailable();
}
