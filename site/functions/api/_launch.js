// The staging deployment does not enable these product lanes.
export const enabled = Object.freeze({
  offers: false, signup: false, guided: false, subscriptions: false,
});

export function unavailable() {
  return new Response("Not available", {
    status: 404,
    headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}
