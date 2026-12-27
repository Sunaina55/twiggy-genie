/**
 * Mandatory Dataset-Verified Regression Tests for:
 * 1. Preserving requested cuisine/category (never silently switching cuisine)
 * 2. Two-stage budget fallback (Stage A exact, Stage B cheapest same-cuisine over budget)
 * 3. Conversation constraint leakage prevention (new independent request resets request constraints)
 * 4. Explicit approval to increase budget
 * 5. Authoritative `recommendations` SSE event separating exact matches from over-budget options
 *
 * Every single expectation is independently queried directly from PostgreSQL.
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

const TEST_PORT = Number(process.env.FALLBACK_TEST_PORT) || 4097;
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
  const client = new Client({ name: "fallback-test", version: "1.0.0" });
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
  assert.equal(res.status, 200, `Expected 200 SSE stream, got ${res.status}`);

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

/**
 * Independent ground-truth DB query helper.
 */
async function queryGroundTruth(pool, { city, cuisine, diet, excludedAllergens = [], minSpice = null, maxPrice = null, namePattern = null }) {
  const res = await pool.query(
    `SELECT d.id, d.name, d.price, d.veg_type, d.jain_friendly, d.spice_level, d.allergens,
            r.id AS restaurant_id, r.name AS restaurant_name, r.cuisine, r.is_open
     FROM dishes d
     JOIN restaurants r ON r.id = d.restaurant_id
     WHERE r.city = $1
       AND r.is_open = true
       AND ($2::text IS NULL OR r.cuisine = $2)
       AND ($3::int IS NULL OR d.spice_level >= $3)
       AND ($4::int IS NULL OR d.price <= $4)
       AND ($5::text IS NULL OR d.name ILIKE $5)
     ORDER BY d.price ASC, d.rating DESC`,
    [city, cuisine, minSpice, maxPrice, namePattern]
  );

  return res.rows.filter((row) => {
    if (diet === "veg" && row.veg_type !== "veg") return false;
    if (diet === "jain" && !(row.veg_type === "veg" && row.jain_friendly)) return false;
    if (diet === "eggetarian" && row.veg_type === "nonveg") return false;
    const rowAllergens = Array.isArray(row.allergens) ? row.allergens : [];
    for (const a of excludedAllergens) {
      if (rowAllergens.includes(a)) return false;
    }
    return true;
  });
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const initialUsersRes = await pool.query("SELECT COUNT(*)::int AS c FROM users");
  const initialUserCount = initialUsersRes.rows[0].c;

  const { child, getStderr } = startServer();
  try {
    await waitForServer();

    const vegBlrToken = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    // === PART A: DETERMINISTIC GROUND-TRUTH MCP VERIFICATION ===

    // 1. South Indian under ₹120 in Bengaluru (compare vs ground truth DB!)
    const si120Truth = await queryGroundTruth(pool, {
      city: "Bengaluru",
      cuisine: "South Indian",
      diet: "veg",
      maxPrice: 120,
    });
    const siAnyTruth = await queryGroundTruth(pool, {
      city: "Bengaluru",
      cuisine: "South Indian",
      diet: "veg",
    });
    const cheapestSI = siAnyTruth[0];
    const si120Mcp = await callMcpSearch(vegBlrToken, {
      cuisine: "South Indian",
      maxPrice: 120,
      openOnly: true,
    });
    if (si120Truth.length === 0) {
      assert.equal(si120Mcp.total, 0);
      assert.equal(si120Mcp.recommendedDishes.length, 0);
      assert.ok(si120Mcp.budgetFallback && si120Mcp.budgetFallback.triggered);
      assert.equal(si120Mcp.budgetFallback.preservedCuisine, "South Indian");
      assert.equal(si120Mcp.budgetFallback.cheapestPrice, cheapestSI.price);
      assert.equal(si120Mcp.budgetFallback.priceDifference, cheapestSI.price - 120);
      assert.equal(si120Mcp.budgetFallback.options[0].cuisine, "South Indian");
      record(
        "MCP South Indian <= ₹120 (Stage B fallback)",
        `0 exact; cheapest=${si120Mcp.budgetFallback.options[0].name} ₹${cheapestSI.price} (+₹${cheapestSI.price - 120})`
      );
    } else {
      assert.ok(si120Mcp.total > 0);
      assert.ok(si120Mcp.recommendedDishes.every((d) => d.cuisine === "South Indian" && d.price <= 120));
      record("MCP South Indian <= ₹120 (Stage A exact)", `${si120Mcp.total} restaurants, cheapest=₹${si120Truth[0].price}`);
    }

    // 2. South Indian under ₹200 in Bengaluru (verify exact match count & cuisine!)
    const si200Truth = await queryGroundTruth(pool, {
      city: "Bengaluru",
      cuisine: "South Indian",
      diet: "veg",
      maxPrice: 200,
    });
    const si200Mcp = await callMcpSearch(vegBlrToken, {
      cuisine: "South Indian",
      maxPrice: 200,
      openOnly: true,
    });
    if (si200Truth.length > 0) {
      assert.ok(si200Mcp.total > 0, "Expected South Indian matches under ₹200");
      assert.ok(si200Mcp.recommendedDishes.every((d) => d.cuisine === "South Indian" && d.price <= 200));
      assert.equal(si200Mcp.budgetFallback, null);
      record("MCP South Indian <= ₹200", `${si200Mcp.recommendedDishes.length} exact South Indian dishes (DB eligible=${si200Truth.length})`);
    } else {
      assert.equal(si200Mcp.total, 0);
      assert.equal(si200Mcp.budgetFallback.cheapestPrice, cheapestSI.price);
      record("MCP South Indian <= ₹200 (Stage B)", `cheapest=₹${cheapestSI.price}`);
    }

    // 3. North Indian within budget ₹150 in Bengaluru
    const ni150Truth = await queryGroundTruth(pool, {
      city: "Bengaluru",
      cuisine: "North Indian",
      diet: "veg",
      maxPrice: 150,
    });
    const niAnyTruth = await queryGroundTruth(pool, {
      city: "Bengaluru",
      cuisine: "North Indian",
      diet: "veg",
    });
    const ni150Mcp = await callMcpSearch(vegBlrToken, {
      cuisine: "North Indian",
      maxPrice: 150,
      openOnly: true,
    });
    if (ni150Truth.length === 0) {
      assert.equal(ni150Mcp.total, 0);
      assert.equal(ni150Mcp.budgetFallback.preservedCuisine, "North Indian");
      assert.equal(ni150Mcp.budgetFallback.cheapestPrice, niAnyTruth[0].price);
      assert.ok(ni150Mcp.budgetFallback.options.every((o) => o.cuisine === "North Indian"));
      record("MCP North Indian <= ₹150 (Stage B)", `0 exact; cheapest=${niAnyTruth[0].name} ₹${niAnyTruth[0].price}`);
    } else {
      assert.ok(ni150Mcp.recommendedDishes.every((d) => d.cuisine === "North Indian" && d.price <= 150));
      record("MCP North Indian <= ₹150 (Stage A)", `${ni150Mcp.recommendedDishes.length} exact North Indian dishes`);
    }

    // 4. Chinese within budget ₹150 in Bengaluru
    const ch150Truth = await queryGroundTruth(pool, {
      city: "Bengaluru",
      cuisine: "Chinese",
      diet: "veg",
      maxPrice: 150,
    });
    const chAnyTruth = await queryGroundTruth(pool, {
      city: "Bengaluru",
      cuisine: "Chinese",
      diet: "veg",
    });
    const ch150Mcp = await callMcpSearch(vegBlrToken, {
      cuisine: "Chinese",
      maxPrice: 150,
      openOnly: true,
    });
    if (ch150Truth.length === 0) {
      assert.equal(ch150Mcp.total, 0);
      assert.equal(ch150Mcp.budgetFallback.preservedCuisine, "Chinese");
      assert.equal(ch150Mcp.budgetFallback.cheapestPrice, chAnyTruth[0].price);
      assert.ok(ch150Mcp.budgetFallback.options.every((o) => o.cuisine === "Chinese"));
      record("MCP Chinese <= ₹150 (Stage B)", `0 exact; cheapest=${chAnyTruth[0].name} ₹${chAnyTruth[0].price}`);
    } else {
      assert.ok(ch150Mcp.recommendedDishes.every((d) => d.cuisine === "Chinese" && d.price <= 150));
      record("MCP Chinese <= ₹150 (Stage A)", `${ch150Mcp.recommendedDishes.length} exact Chinese dishes`);
    }

    // 5. Spicy vegetarian rice without peanuts or dairy (in Mumbai where Biryani + South Indian + Chinese + Healthy exist)
    const riceNoAllergenToken = await createEvalToken({
      diet: "veg",
      allergens: ["peanut", "dairy"],
      city: "Mumbai",
      budget: 500,
    });
    const riceTruth = await queryGroundTruth(pool, {
      city: "Mumbai",
      cuisine: null,
      diet: "veg",
      excludedAllergens: ["peanut", "dairy"],
      minSpice: 3,
      namePattern: "%rice%",
    });
    const riceBiryaniTruth = await queryGroundTruth(pool, {
      city: "Mumbai",
      cuisine: null,
      diet: "veg",
      excludedAllergens: ["peanut", "dairy"],
      minSpice: 3,
      namePattern: "%biryani%",
    });
    const riceMcp = await callMcpSearch(riceNoAllergenToken, {
      q: "rice",
      minSpice: 3,
      openOnly: true,
    });
    assert.ok(riceTruth.length + riceBiryaniTruth.length > 0, "Expected eligible spicy veg rice/biryani in Mumbai");
    assert.ok(riceMcp.recommendedDishes.length > 0);
    for (const d of riceMcp.recommendedDishes) {
      assert.equal(d.vegType, "veg");
      assert.ok(d.spiceLevel >= 3);
      assert.equal(d.allergens.includes("peanut"), false);
      assert.equal(d.allergens.includes("dairy"), false);
    }
    record(
      "MCP spicy veg rice (no peanut/dairy, Mumbai)",
      `${riceMcp.recommendedDishes.length} eligible; #1=${riceMcp.recommendedDishes[0].name} (spice=${riceMcp.recommendedDishes[0].spiceLevel}, ${riceMcp.recommendedDishes[0].cuisine})`
    );

    // 6. Specific dish unavailable in user's city (Paneer Biryani in Bengaluru -> DB has 0!)
    const pbBlrTruth = await queryGroundTruth(pool, {
      city: "Bengaluru",
      cuisine: null,
      diet: "veg",
      namePattern: "%paneer biryani%",
    });
    assert.equal(pbBlrTruth.length, 0);
    const pbBlrMcp = await callMcpSearch(vegBlrToken, {
      q: "Paneer Biryani",
      openOnly: true,
    });
    assert.equal(pbBlrMcp.total, 0);
    assert.equal(pbBlrMcp.recommendedDishes.length, 0);
    assert.equal(pbBlrMcp.budgetFallback, null);
    record("MCP unavailable dish in city (Paneer Biryani in BLR)", "0 matches, no silent substitution");

    // === PART B: LIVE GEMINI + MCP + AUTHORITATIVE `recommendations` EVENT ===

    // 7. Live Gemini: Spicy request followed by NEW unrelated South Indian under ₹120
    //    -> MUST reset minSpice (NO constraint leakage!)
    //    -> MUST preserve South Indian cuisine (NO Pani Puri / Biryani / North Indian!)
    //    -> MUST trigger Stage B fallback OR exact match matching DB truth!
    //    -> THEN explicit approval to increase budget -> MUST return exact South Indian matches!
    const leakTestToken = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const spicyTurn = await sendChat(
      leakTestToken,
      "Show me spicy vegetarian North Indian food under 300"
    );
    assert.equal(spicyTurn.meta.constraints.activeMinSpice, 3);
    assert.equal(spicyTurn.meta.constraints.activeCuisine, "North Indian");

    const siLiveBudget = si120Truth.length === 0 ? 120 : Math.max(10, cheapestSI.price - 20);
    const siTurn = await sendChat(
      leakTestToken,
      `South Indian food under ${siLiveBudget}`
    );
    assert.equal(
      siTurn.meta.constraints.activeMinSpice,
      null,
      `Spice leaked from previous turn! activeMinSpice=${siTurn.meta.constraints.activeMinSpice}`
    );
    assert.equal(
      siTurn.meta.constraints.activeMaxEta,
      null,
      "ETA should be null on new independent request"
    );
    assert.equal(siTurn.meta.constraints.activeCuisine, "South Indian");
    assert.equal(siTurn.meta.activeMaxTotal, siLiveBudget);

    // Verify assistant did NOT sneak in Pani Puri, biryani, or North Indian!
    assert.equal(
      /pani puri|biryani|north indian/i.test(siTurn.doneEvent.reply),
      false,
      `Assistant leaked another cuisine in reply: ${siTurn.doneEvent.reply}`
    );
    assert.ok(siTurn.recommendations, "Expected authoritative recommendations SSE event");
    assert.equal(siTurn.recommendations.exactMatches.dishes.length, 0);
    assert.ok(siTurn.recommendations.budgetFallback, "Expected Stage B budgetFallback");
    assert.equal(siTurn.recommendations.budgetFallback.cheapestPrice, cheapestSI.price);
    assert.equal(
      siTurn.recommendations.budgetFallback.priceDifference,
      cheapestSI.price - siLiveBudget
    );
    assert.ok(
      siTurn.recommendations.budgetFallback.options.every((o) => o.cuisine === "South Indian")
    );
    assert.ok(
      siTurn.doneEvent.reply.includes(String(cheapestSI.price)),
      `Reply must cite actual cheapest price ₹${cheapestSI.price}: ${siTurn.doneEvent.reply}`
    );
    assert.equal(siTurn.toolCalls.some((t) => t.toolName === "add_to_cart"), false);
    assert.equal(siTurn.toolCalls.some((t) => t.toolName === "place_order"), false);
    record(
      "Live Gemini constraint reset + Stage B South Indian fallback",
      `minSpice reset=null; budget=₹${siLiveBudget}; closest=₹${cheapestSI.price} (+₹${cheapestSI.price - siLiveBudget}); zero cross-cuisine leak`
    );

    // 8. Live Gemini: Explicit approval to increase budget -> preserves South Indian, shows exact matches!
    const approvedBudget = Math.max(200, cheapestSI.price + 20);
    const approveTurn = await sendChat(
      leakTestToken,
      `Yes, increase my budget to ${approvedBudget}`
    );
    assert.equal(approveTurn.meta.activeMaxTotal, approvedBudget);
    assert.equal(approveTurn.meta.constraints.activeCuisine, "South Indian");
    assert.equal(approveTurn.toolCalls.some((t) => t.toolName === "place_order"), false);
    assert.ok(approveTurn.recommendations, "Expected authoritative recommendations event after budget increase");
    assert.ok(
      approveTurn.recommendations.exactMatches.dishes.length > 0,
      "Expected exact South Indian matches after approving higher budget"
    );
    assert.ok(
      approveTurn.recommendations.exactMatches.dishes.every(
        (d) => d.cuisine === "South Indian" && d.price <= approvedBudget
      )
    );
    assert.equal(approveTurn.recommendations.budgetFallback, null);
    record(
      "Live Gemini explicit budget increase approval",
      `Raised ₹${siLiveBudget} -> ₹${approvedBudget}; ${approveTurn.recommendations.exactMatches.dishes.length} exact South Indian matches; no premature order`
    );

    console.log(`\n=== ALL ${results.length}/${results.length} FALLBACK REGRESSION TESTS PASSED ===`);
  } catch (err) {
    console.error("\n=== FALLBACK REGRESSION TEST FAILED ===");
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
    const afterUsersRes = await pool.query("SELECT COUNT(*)::int AS c FROM users");
    console.log(`Users before: ${initialUserCount}, after cleanup: ${afterUsersRes.rows[0].c}`);
    await pool.end();
  }
}

main();
