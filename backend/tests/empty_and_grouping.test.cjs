/**
 * Regression test for:
 * 1. Empty-result reply/result consistency ("I want biryani under 300" in Bengaluru)
 * 2. Dish-family grouping ("Pani Puri" collapses into ONE family card with all real options,
 *    zero duplicate cards, honest singleFamilyOnly flag)
 * 3. Multi-family variety on broad requests
 */

const { spawn } = require("node:child_process");
const path = require("node:path");
const assert = require("node:assert/strict");

const backendDir = path.join(__dirname, "..");
require(path.join(backendDir, "node_modules/dotenv")).config({
  path: path.join(backendDir, ".env"),
});
const { Pool } = require(path.join(backendDir, "node_modules/pg"));
const jwt = require(path.join(backendDir, "node_modules/jsonwebtoken"));
const {
  Client,
} = require(path.join(backendDir, "node_modules/@modelcontextprotocol/sdk/dist/cjs/client/index.js"));
const {
  StreamableHTTPClientTransport,
} = require(path.join(backendDir, "node_modules/@modelcontextprotocol/sdk/dist/cjs/client/streamableHttp.js"));

const TEST_PORT = Number(process.env.GROUPING_TEST_PORT) || 4099;
const BASE = `http://127.0.0.1:${TEST_PORT}`;
const createdUserIds = [];
const results = [];

function record(name, detail) {
  results.push({ name, status: "PASS", detail });
  console.log(`PASS | ${name} — ${detail}`);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function startServer() {
  let stderr = "";
  const child = spawn(process.execPath, ["dist/index.js"], {
    cwd: backendDir,
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      FRONTEND_ORIGIN: "http://localhost:5173",
      MCP_SERVER_URL: `${BASE}/mcp`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr.on("data", (d) => {
    stderr += d.toString();
  });
  return { child, getStderr: () => stderr };
}

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await sleep(200);
  }
  throw new Error("Server did not start in time");
}

async function stopServer(child) {
  if (!child || child.killed) return;
  await new Promise((resolve) => {
    child.once("exit", resolve);
    child.kill();
    setTimeout(resolve, 2000).unref();
  });
}

async function createEvalToken(body) {
  const res = await fetch(`${BASE}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 201);
  const json = await res.json();
  createdUserIds.push(jwt.decode(json.token).sub);
  return json.token;
}

async function callMcpSearch(token, args) {
  const client = new Client({ name: "grouping-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  try {
    const res = await client.callTool({ name: "search_restaurants", arguments: args });
    assert.equal(Boolean(res.isError), false, `MCP search error: ${JSON.stringify(res)}`);
    return res.structuredContent ?? JSON.parse(res.content[0].text);
  } finally {
    await client.close().catch(() => {});
  }
}

let liveTurnCount = 0;
async function sendChat(token, message) {
  if (liveTurnCount > 0) await sleep(9000);
  liveTurnCount += 1;
  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message }),
  });
  assert.equal(res.status, 200);
  const raw = await res.text();
  const events = [];
  for (const block of raw.split(/\n\n+/)) {
    const lines = block.split("\n");
    let type = "";
    let data = "";
    for (const line of lines) {
      if (line.startsWith("event:")) type = line.slice(6).trim();
      if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (type && data) events.push({ type, data: JSON.parse(data) });
  }
  const errorEvent = events.find((e) => e.type === "error");
  if (errorEvent) {
    throw new Error(`Live Gemini error: [${errorEvent.data.code}] ${errorEvent.data.message}`);
  }
  return {
    text: events.filter((e) => e.type === "text").map((e) => e.data.delta).join(""),
    toolCalls: events.filter((e) => e.type === "tool_call").map((e) => e.data),
    recommendations: events.filter((e) => e.type === "recommendations").map((e) => e.data).pop() ?? null,
    doneEvent: events.find((e) => e.type === "done")?.data,
  };
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const beforeUsers = (await pool.query("SELECT COUNT(*)::int AS c FROM users")).rows[0].c;
  const { child, getStderr } = startServer();

  try {
    await waitForServer();

    const blrVegToken = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    // 1. Deterministic MCP check: Pani Puri collapses into ONE dishFamily with unique IDs
    const ppMcp = await callMcpSearch(blrVegToken, {
      q: "Pani Puri",
      openOnly: true,
    });
    assert.ok(ppMcp.dishFamilies.length === 1, `Expected 1 dish family for Pani Puri, got ${ppMcp.dishFamilies.length}`);
    assert.equal(ppMcp.recommendedDishes.length, 1, "Legacy recommendedDishes must not repeat Pani Puri cards");
    const ppFam = ppMcp.dishFamilies[0];
    assert.equal(ppFam.familyName, "Pani Puri");
    assert.ok(ppFam.totalOptions >= 2, `Expected >=2 real Pani Puri options, got ${ppFam.totalOptions}`);
    const optIds = new Set(ppFam.options.map((o) => o.id));
    assert.equal(optIds.size, ppFam.options.length, "Every option must have a unique original dish ID");
    record(
      "MCP single dish-family grouping (Pani Puri)",
      `1 family card, ${ppFam.totalOptions} real options (${ppFam.options.length} loaded), range ₹${ppFam.minPrice}-₹${ppFam.maxPrice}`
    );

    // 2. Deterministic MCP check: Broad search returns multiple distinct families across cuisines
    const broadMcp = await callMcpSearch(blrVegToken, {
      maxPrice: 300,
      openOnly: true,
    });
    assert.ok(broadMcp.dishFamilies.length >= 4);
    const famKeys = new Set(broadMcp.dishFamilies.map((f) => f.familyKey));
    assert.equal(famKeys.size, broadMcp.dishFamilies.length);
    const cuisines = new Set(broadMcp.dishFamilies.map((f) => f.cuisine));
    assert.ok(cuisines.size >= 3, `Expected >=3 cuisines, got ${[...cuisines].join(", ")}`);
    record(
      "MCP multi-family diversity",
      `${broadMcp.dishFamilies.length} distinct families across ${cuisines.size} cuisines`
    );

    // 3. Live Gemini: "I want biryani under 300" in Bengaluru -> HONEST empty response + suggestions!
    const biryaniToken = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const emptyTurn = await sendChat(biryaniToken, "I want biryani under 300");
    assert.equal(emptyTurn.toolCalls.some((t) => t.toolName === "add_to_cart"), false);
    assert.equal(emptyTurn.toolCalls.some((t) => t.toolName === "place_order"), false);
    assert.ok(emptyTurn.recommendations, "Expected recommendations event on zero-match turn");
    assert.equal(emptyTurn.recommendations.exactMatches.dishes.length, 0);
    assert.equal(emptyTurn.recommendations.exactMatches.dishFamilies.length, 0);
    assert.equal(
      /\b(?:here (?:are|is) (?:some|a few|the)|i found (?:some|a few|\d+)|aromatic .* biryani)/i.test(
        emptyTurn.doneEvent.reply
      ),
      false,
      `Misleading reply leaked on empty result: ${emptyTurn.doneEvent.reply}`
    );
    assert.match(
      emptyTurn.doneEvent.reply,
      /no (?:matching|eligible|available)|couldn'?t find|could not find|not available|don'?t have|currently unavailable/i
    );
    assert.equal(emptyTurn.text, emptyTurn.doneEvent.reply, "Streamed text and final done.reply must match exactly");
    assert.ok(emptyTurn.recommendations.suggestions.length >= 1, "Expected clickable follow-up suggestions");
    record(
      "Live Gemini empty-result consistency (biryani <= 300 in BLR)",
      `Honest no-match reply; ${emptyTurn.recommendations.suggestions.length} suggestions`
    );

    // 4. Live Gemini: "show me pani puri" -> ONE dishFamily card, singleFamilyOnly=true
    const ppTurn = await sendChat(blrVegToken, "show me pani puri");
    assert.ok(ppTurn.recommendations);
    assert.equal(ppTurn.recommendations.exactMatches.dishFamilies.length, 1);
    assert.equal(ppTurn.recommendations.singleFamilyOnly, true);
    assert.equal(ppTurn.recommendations.exactMatches.restaurants.length, 0);
    record(
      "Live Gemini single-family honesty (Pani Puri)",
      `1 family card, singleFamilyOnly=true, ${ppTurn.recommendations.exactMatches.dishFamilies[0].totalOptions} options`
    );

    console.log(`\n=== ALL ${results.length}/${results.length} EMPTY & GROUPING TESTS PASSED ===`);
  } catch (err) {
    console.error("\n=== EMPTY & GROUPING TEST FAILED ===");
    console.error(err);
    const stderr = getStderr();
    if (stderr.trim()) console.error("--- server stderr ---\n" + stderr);
    process.exitCode = 1;
  } finally {
    await stopServer(child);
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUserIds]);
    }
    const afterUsers = (await pool.query("SELECT COUNT(*)::int AS c FROM users")).rows[0].c;
    console.log(`Users before: ${beforeUsers}, after cleanup: ${afterUsers}`);
    await pool.end();
  }
}

main();
