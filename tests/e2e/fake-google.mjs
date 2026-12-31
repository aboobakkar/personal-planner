// Loaded into the test server only (NODE_OPTIONS in playwright.config.ts). Plays Google's side of the code exchange: the "code"
// is the profile itself, written by continueAs() in helpers.ts. Every other address is refused, so no test reaches the network.
const real = globalThis.fetch;
const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (["localhost", "127.0.0.1"].includes(url.hostname)) return real(input, init);
  if (url.href !== "https://oauth2.googleapis.com/token") throw new Error(`Unexpected request to ${url.origin}`);
  const profile = JSON.parse(Buffer.from(new URLSearchParams(String(init.body)).get("code"), "base64url").toString());
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID, iat: now, exp: now + 3600, email_verified: true, ...profile };
  return Response.json({ access_token: "a", expires_in: 3600, token_type: "Bearer", id_token: `${part({ alg: "RS256" })}.${part(claims)}.x` });
};
