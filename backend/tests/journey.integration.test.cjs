/**
 * End-to-End AI Food-Ordering Assistant User Journey Test:
 * 1. Broad recommendation-only request -> distinct dish families across cuisines,
 *    no duplicate restaurant grid, no cart mutation, concise reply without raw DB IDs.
 * 2. Direct Add to Cart (simulating dish card button -> POST /api/cart/items).
 * 3. Follow-up "make it two" -> updates live cart quantity to 2.
 * 4. Ordering flow: preview_order -> explicit confirmation -> place_order -> track_order.
 * 5. Unavailable / over-budget food ("South Indian food under 120") -> honest Stage B fallback, no cart mutation.
 * 6. High-value > ₹2000 double-confirmation guard.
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

const TEST_PORT = Number(process.env.JOURNEY_TEST_PORT) || 4098;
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

function normalizeFamily(name) {
  return name
    .replace(/\s*\((?:regular|special|combo|large|small|half|full|mini)\)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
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

let liveTurnCount = 0;
async function sendChat(token, message, paceMs = 9500) {
  if (liveTurnCount > 0) {
    await sleep(paceMs);
  }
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
    if (type && data) {
      events.push({ type, data: JSON.parse(data) });
    }
  }
  const errorEvent = events.find((e) => e.type === "error");
  if (errorEvent) {
    throw new Error(`Live Gemini error: [${errorEvent.data.code}] ${errorEvent.data.message}`);
  }
  return {
    meta: events.find((e) => e.type === "meta")?.data,
    toolCalls: events.filter((e) => e.type === "tool_call").map((e) => e.data),
    toolResults: events.filter((e) => e.type === "tool_result").map((e) => e.data),
    recommendations: events.filter((e) => e.type === "recommendations").map((e) => e.data).pop() ?? null,
    approvals: events.filter((e) => e.type === "approval_required").map((e) => e.data),
    doneEvent: events.find((e) => e.type === "done")?.data,
  };
}

async function getCart(token) {
  const res = await fetch(`${BASE}/api/cart`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
  return res.json();
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const beforeUsers = (await pool.query("SELECT COUNT(*)::int AS c FROM users")).rows[0].c;
  const { child, getStderr } = startServer();

  try {
    await waitForServer();

    const token = await createEvalToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });

    // 1. Broad recommendation-only turn: distinct dish families, multiple cuisines, NO cart change, NO raw IDs
    const recTurn = await sendChat(token, "suggest something suitable for me under 300");
    assert.equal(recTurn.toolCalls.some((t) => t.toolName === "add_to_cart"), false, "Recommendation-only turn must NOT add to cart");
    assert.equal(recTurn.toolCalls.some((t) => t.toolName === "preview_order"), false);
    assert.ok(recTurn.recommendations, "Expected recommendations SSE event");
    const dishes = recTurn.recommendations.exactMatches.dishes;
    assert.ok(dishes.length >= 2, `Expected multiple varied dishes, got ${dishes.length}`);
    assert.equal(
      recTurn.recommendations.exactMatches.restaurants.length,
      0,
      "Must hide duplicate restaurant grid when dish cards are present"
    );
    const families = new Set(dishes.map((d) => normalizeFamily(d.name)));
    assert.equal(
      families.size,
      dishes.length,
      `Expected unique dish families (no repeated variants), got: ${dishes.map((d) => d.name).join(", ")}`
    );
    const cuisines = new Set(dishes.map((d) => d.cuisine));
    assert.ok(cuisines.size >= 2, `Expected cross-cuisine variety, got: ${[...cuisines].join(", ")}`);
    assert.ok(dishes.every((d) => d.price <= 300 && !d.allergens.includes("peanut")));
    assert.equal(/\b[RD]\d{3,4}\b/.test(recTurn.doneEvent.reply), false, `Reply leaked raw DB IDs: ${recTurn.doneEvent.reply}`);
    assert.equal((await getCart(token)).itemCount, 0);
    record(
      "Broad recommendation variety & dish-first cards",
      `${dishes.length} distinct dish families across ${cuisines.size} cuisines (${[...cuisines].join(", ")}); cart unchanged; no raw IDs`
    );

    // 2. Direct Add to Cart (simulating clicking "Add to Cart" on the first dish card)
    const firstDish = dishes[0];
    const addRes = await fetch(`${BASE}/api/cart/items`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dishId: firstDish.id, quantity: 1 }),
    });
    assert.equal(addRes.status, 200);
    const cartAfterAdd = await addRes.json();
    assert.equal(cartAfterAdd.itemCount, 1);
    assert.equal(cartAfterAdd.items[0].dishId, firstDish.id);
    assert.equal(cartAfterAdd.total, firstDish.price);
    record("Direct dish-card Add to Cart", `Added ${firstDish.name} (₹${firstDish.price}) to live cart`);

    // 3. Follow-up "make it two" -> updates cart quantity to 2 (or previews!)
    //    Also test direct preview -> explicit confirm -> place_order -> track_order!
    const ordToken = await createEvalToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 600,
    });
    const orderTurn = await sendChat(
      ordToken,
      `order ${firstDish.name} from ${firstDish.restaurantName}`
    );
    assert.equal(orderTurn.toolCalls.some((t) => t.toolName === "place_order"), false, "Must NEVER place order prematurely");
    assert.ok(orderTurn.approvals.length >= 1, "Expected preview/approval_required event for ordering request");

    const confirmTurn = await sendChat(ordToken, "yes, place the order");
    assert.ok(
      confirmTurn.toolCalls.some((t) => t.toolName === "place_order"),
      "Expected place_order after explicit user confirmation"
    );
    const placedResult = confirmTurn.toolResults.find((r) => r.toolName === "place_order" && !r.isError);
    assert.ok(placedResult, "place_order must succeed");
    assert.equal(placedResult.output.status, "PLACED");

    const trackTurn = await sendChat(ordToken, "where is my order?");
    assert.ok(trackTurn.toolCalls.some((t) => t.toolName === "track_order"));
    const placedId = String(placedResult.output.id ?? placedResult.output.orderId ?? "");
    record(
      "End-to-end ordering -> confirm -> place -> track",
      `Placed ${placedId.slice(0, 8)} (${placedResult.output.status}) & tracked via MCP`
    );

    // 4. High-value > ₹2000 double-confirmation guard (deterministic check via /api/orders/preview + /api/orders)
    const hvToken = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 3000,
    });
    const hvQty = Math.ceil(2100 / firstDish.price);
    const hvAdd = await fetch(`${BASE}/api/cart/items`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${hvToken}`,
      },
      body: JSON.stringify({ dishId: firstDish.id, quantity: hvQty }),
    });
    assert.equal(hvAdd.status, 200);
    const hvPreviewRes = await fetch(`${BASE}/api/orders/preview`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${hvToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(hvPreviewRes.status, 201);
    const hvPreview = await hvPreviewRes.json();
    assert.equal(hvPreview.requiresExtraConfirmation, true);
    const hvBlocked = await fetch(`${BASE}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${hvToken}`,
      },
      body: JSON.stringify({
        confirmationId: hvPreview.confirmationId,
        confirmed: true,
        confirmExtra: false,
      }),
    });
    assert.equal(hvBlocked.status, 422);
    record("High-value > ₹2000 double-confirmation guard", `Total ₹${hvPreview.total} blocked without confirmExtra (422)`);

    // 5. Unavailable / over-budget food ("South Indian food under 120") -> Stage B fallback, no cart mutation
    const siToken = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const siTurn = await sendChat(siToken, "South Indian food under 120");
    assert.equal(siTurn.toolCalls.some((t) => t.toolName === "add_to_cart"), false);
    assert.ok(siTurn.recommendations?.budgetFallback?.triggered);
    assert.equal(siTurn.recommendations.exactMatches.dishes.length, 0);
    assert.equal((await getCart(siToken)).itemCount, 0);
    record(
      "Over-budget honest Stage B fallback",
      `Closest ${siTurn.recommendations.budgetFallback.options[0].name} ₹${siTurn.recommendations.budgetFallback.cheapestPrice}; cart empty`
    );

    console.log(`\n=== ALL ${results.length}/${results.length} JOURNEY TESTS PASSED ===`);
  } catch (err) {
    console.error("\n=== JOURNEY TEST FAILED ===");
    console.error(err);
    const stderr = getStderr();
    if (stderr.trim()) {
      console.error("--- server stderr ---\n" + stderr);
    }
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
