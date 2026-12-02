// SPIKE #3960 — shared by the Effect 3 and the Effect 4 copy of run.ts.
// Plain Node, no Effect: the case list, the Node http adapter, the raw client.
import { createServer } from "node:http";
import { appendFileSync, writeFileSync } from "node:fs";

/** The nine endpoints the web calls through the typed client, with their declared errors. */
export const TYPED = {
  getMatchesByTeam: ["HttpServiceUnavailable", "HttpBadGateway", "HttpNotFound"],
  getNextMatches: ["HttpServiceUnavailable", "HttpBadGateway", "HttpNotFound"],
  getMatchesWindow: ["HttpServiceUnavailable", "HttpBadGateway", "HttpNotFound"],
  getUpcomingMatches: ["HttpServiceUnavailable", "HttpBadGateway", "HttpNotFound"],
  getMatchDetail: ["HttpServiceUnavailable", "HttpBadGateway", "HttpNotFound"],
  getPlayerStats: ["HttpServiceUnavailable", "HttpBadGateway", "HttpNotFound"],
  getOpponentHistory: ["HttpServiceUnavailable", "HttpBadGateway", "HttpNotFound"],
  getRanking: ["HttpServiceUnavailable", "HttpBadGateway", "HttpNotFound"],
  getRelated: ["HttpServiceUnavailable"],
};
const NO_PARAMS = ["getNextMatches", "getMatchesWindow", "getUpcomingMatches"];

export const typedCases = (fixtures) =>
  Object.entries(TYPED).flatMap(([name, errors]) =>
    [
      ...fixtures[name].map((_, i) => ({ scenario: `ok:${i}`, i })),
      ...errors.map((e) => ({ scenario: `err:${e}`, i: 0 })),
      { scenario: "die", i: 0 },
      ...(NO_PARAMS.includes(name) ? [] : [{ scenario: "badpath", i: 0 }]),
    ].map((c) => ({ ...c, name, id: `${name}|${c.scenario}` })),
  );

export const ids = (i) => ({
  id: [1, 7, 0, 123456, 42][i % 5],
  clubId: i + 1,
  relatedId: ["abc-123", "drafts.x_Y-9", "a".repeat(128)][i % 3],
  limit: [undefined, 1, 5][i % 3],
});

/** Node http → the web-standard handler both Effect versions build. Logs every exchange. */
export const serve = (handler, port, logFile, inputs) => {
  writeFileSync(logFile, "");
  createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const reqBody = Buffer.concat(chunks).toString("utf8");
    const headers = new Headers();
    Object.entries(req.headers).forEach(([k, v]) => headers.set(k, String(v)));
    const r = await handler(
      new Request(`http://localhost:${port}${req.url}`, {
        method: req.method,
        headers,
        body: chunks.length ? reqBody : undefined,
      }),
    );
    const resBody = await r.text();
    const id = req.headers["x-case"] ?? "";
    appendFileSync(
      logFile,
      JSON.stringify({
        id,
        method: req.method,
        url: req.url,
        reqContentType: req.headers["content-type"] ?? null,
        reqBody,
        input: inputs.get(id) ?? null,
        status: r.status,
        contentType: r.headers.get("content-type"),
        resBody,
      }) + "\n",
    );
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(resBody);
  }).listen(port, () => console.log(`listening ${port}`));
};

const membership = {
  role: "speler",
  firstName: "Jan",
  lastName: "Peeters",
  birthDate: "1990-05-17",
  email: "jan@example.com",
  privacyAccepted: true,
  turnstileToken: "t",
};
const darts = {
  teamName: "De Pijlen",
  captainName: "Jan",
  captainEmail: "jan@example.com",
  captainPhone: "0470 00 00 00",
  rulesAccepted: true,
  paymentAccepted: true,
  turnstileToken: "t",
};

/** The endpoints the web proxies as raw JSON (no typed client), plus bad requests on every route. */
const RAW = {
  search: {
    path: "/search",
    errors: ["HttpServiceUnavailable", "HttpTooManyRequests"],
    good: [
      { query: "trainer U15" },
      { query: "  spaces  ", type: "article", limit: 10 },
      { query: "é ü 日本", limit: 1 },
    ],
    bad: [
      {},
      { query: "" },
      { query: "   " },
      { query: "x", limit: 11 },
      { query: "x", limit: "5" },
      { query: "x", limit: 2.5 },
      { query: "x", type: "nope" },
      { query: "x", extra: 1 },
      { query: "x".repeat(1025) },
      { query: null },
    ],
  },
  teamGuess: {
    path: "/search/team-guess",
    errors: ["HttpTooManyRequests"],
    good: [{ query: "u15", ages: ["U15", "U9"] }, { query: " mini ", ages: ["U6"] }],
    bad: [{ query: "u15", ages: [] }, { query: "u15", ages: ["15"] }, { query: "u15" }],
  },
  membershipForm: {
    path: "/forms/membership",
    errors: ["HttpBadRequest", "HttpBadRequest:nofields", "HttpServiceUnavailable"],
    good: [
      membership,
      {
        ...membership,
        role: "jeugdspeler",
        firstName: "  Mila ",
        gender: "f",
        municipality: "Elewijt",
        priorClub: "",
        remark: "ok",
        parentEmail: "ouder@example.com",
        parentalConsent: true,
        medicalCertAcknowledged: true,
        company: "",
      },
    ],
    bad: [
      { ...membership, privacyAccepted: false },
      { ...membership, email: "nope" },
      { ...membership, birthDate: "17/05/1990" },
      { ...membership, role: "voorzitter" },
      { ...membership, firstName: undefined },
      { ...membership, gender: null },
    ],
  },
  dartsSignup: {
    path: "/forms/darts",
    errors: ["HttpBadRequest", "HttpBadRequest:nofields", "HttpServiceUnavailable"],
    good: [darts, { ...darts, remark: " tot dan ", company: "" }],
    bad: [{ ...darts, rulesAccepted: false }, { ...darts, captainPhone: "" }, { ...darts, teamName: "x".repeat(101) }],
  },
};

const BAD_GETS = [
  "/matches/abc",
  "/matches/1.5",
  "/matches/1e3",
  "/matches/-1",
  "/matches/%20",
  "/matches/007",
  "/matches/99999999999999999999",
  "/match/abc/detail",
  "/statistics/player/abc",
  "/matches/opponent/1/abc",
  "/ranking/abc",
  "/ranking/",
  "/related",
  "/related?id=bad%20id",
  "/related?id=a&limit=9",
  "/related?id=a&limit=x",
  "/related?id=a&id=b",
  "/related?id=a&unknown=1",
  "/nope",
];

/** Fires every raw case. The evidence is the server log; this prints a count only. */
export const runRaw = async (baseUrl, fixtures) => {
  const send = (id, path, scenario, init = {}) =>
    fetch(baseUrl + path, {
      ...init,
      headers: { ...(init.headers ?? {}), "x-case": id, "x-scenario": scenario },
    }).then((r) => r.text());
  const post = (id, path, scenario, body, contentType = "application/json") =>
    send(id, path, scenario, {
      method: "POST",
      headers: { "content-type": contentType },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const cases = [
    ...Object.entries(RAW).flatMap(([name, r]) => [
      ...fixtures[name].map((_, i) => () => post(`${name}|ok:${i}`, r.path, `ok:${i}`, r.good[i % r.good.length])),
      ...r.good.map((b, i) => () => post(`${name}|good:${i}`, r.path, "ok:0", b)),
      ...r.errors.map((e) => () => post(`${name}|err:${e}`, r.path, `err:${e}`, r.good[0])),
      () => post(`${name}|die`, r.path, "die", r.good[0]),
      ...r.bad.map((b, i) => () => post(`${name}|bad:${i}`, r.path, "ok:0", b)),
      () => post(`${name}|notjson`, r.path, "ok:0", "not json"),
      () => post(`${name}|textplain`, r.path, "ok:0", JSON.stringify(r.good[0]), "text/plain"),
      () => post(`${name}|empty`, r.path, "ok:0", ""),
      () => send(`${name}|wrongmethod`, r.path, "ok:0"),
    ]),
    ...fixtures.dartsSpots.map((_, i) => () => send(`dartsSpots|ok:${i}`, "/forms/darts/spots", `ok:${i}`)),
    () => send("dartsSpots|err:HttpServiceUnavailable", "/forms/darts/spots", "err:HttpServiceUnavailable"),
    () => send("dartsSpots|die", "/forms/darts/spots", "die"),
    ...BAD_GETS.map((p) => () => send(`badget|${p}`, p, "ok:0")),
  ];
  for (const c of cases) await c();
  console.log(`raw cases sent: ${cases.length}`);
};
