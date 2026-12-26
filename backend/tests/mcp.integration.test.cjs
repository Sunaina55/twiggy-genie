const { spawn } = require("node:child_process");
const path = require("node:path");
const assert = require("node:assert/strict");

const backendDir = path.join(__dirname, "..");
require(path.join(backendDir, "node_modules/dotenv")).config({
  path: path.join(backendDir, ".env"),
});
const { Pool } = require(path.join(backendDir, "node_modules/pg"));
const jwt = require(path.join(backendDir, "node_modules/jsonwebtoken"));
const { Client } = require(path.join(
  backendDir,
  "node_modules/@modelcontextprotocol/sdk/dist/cjs/client/index.js"
));
const { StreamableHTTPClientTransport } = require(path.join(
  backendDir,
  "node_modules/@modelcontextprotocol/sdk/dist/cjs/client/streamableHttp.js"
));

const TEST_PORT = Number(process.env.MCP_TEST_PORT) || 4096;
const BASE = `http://127.0.0.1:${TEST_PORT}`;
const MCP_URL = `${BASE}/mcp`;
const createdUserIds = [];
const results = [];

const EXPECTED_TOOLS = [
  "add_to_cart",
  "cancel_order",
  "get_menu",
  "place_order",
  "preview_order",
  "search_restaurants",
  "track_order",
  "view_cart",
];

function record(name, detail) {
  results.push({ name, status: "PASS", detail });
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
  assert.deepEqual(Object.keys(json), ["token"]);
  createdUserIds.push(jwt.decode(json.token).sub);
  return json.token;
}

async function connectMcpClient(token) {
  const client = new Client({
    name: "twiggy-mcp-test-client",
    version: "1.0.0",
  });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  await client.connect(transport);
  return { client, transport };
}

function parseToolPayload(result) {
  const text = result.content?.[0]?.text;
  assert.ok(typeof text === "string", "Tool result missing text content");
  return JSON.parse(text);
}

(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  const beforeCounts = (
    await pool.query(`
      SELECT
        (SELECT count(*)::int FROM public.restaurants) AS restaurants,
        (SELECT count(*)::int FROM public.dishes) AS dishes,
        (SELECT count(*)::int FROM public.users) AS users,
        (SELECT count(*)::int FROM public.orders) AS orders
    `)
  ).rows[0];

  const serverHandle = startServer();
  let connA = null;
  let connB = null;

  try {
    await waitForServer();

    // Fixture dishes (read-only)
    const d0001 = (await pool.query("SELECT * FROM public.dishes WHERE id = 'D0001'")).rows[0];
    const r001SecondVeg = (
      await pool.query(
        "SELECT * FROM public.dishes WHERE restaurant_id = 'R001' AND id <> 'D0001' AND veg_type = 'veg' AND NOT ('peanut' = ANY(allergens)) LIMIT 1"
      )
    ).rows[0];
    const closedDish = (
      await pool.query(
        "SELECT d.* FROM public.dishes d JOIN public.restaurants r ON r.id = d.restaurant_id WHERE r.id = 'R013' LIMIT 1"
      )
    ).rows[0];
    const peanutDish = (
      await pool.query(
        "SELECT d.* FROM public.dishes d JOIN public.restaurants r ON r.id = d.restaurant_id WHERE r.is_open = true AND 'peanut' = ANY(d.allergens) LIMIT 1"
      )
    ).rows[0];
    const nonvegDish = (
      await pool.query(
        "SELECT d.* FROM public.dishes d JOIN public.restaurants r ON r.id = d.restaurant_id WHERE r.is_open = true AND d.veg_type = 'nonveg' LIMIT 1"
      )
    ).rows[0];

    // 1. Bearer authentication enforcement on /mcp
    const noAuth = await fetch(MCP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assert.equal(noAuth.status, 401);

    const badAuth = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer invalid.jwt.token",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assert.equal(badAuth.status, 401);

    const tokenA = await createEvalToken({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 1000,
    });
    const tokenB = await createEvalToken({
      diet: "jain",
      allergens: ["dairy"],
      city: "Bengaluru",
      budget: 500,
    });

    const getRes = await fetch(MCP_URL, {
      method: "GET",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(getRes.status, 405);

    const delRes = await fetch(MCP_URL, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(delRes.status, 405);

    connA = await connectMcpClient(tokenA);
    connB = await connectMcpClient(tokenB);
    record("bearer_auth", "401 on missing/invalid bearer token, 405 on GET/DELETE, /api/eval/token connects via official SDK");

    // 2. Tool discovery (exact 8 tools with input & output schemas)
    const listed = await connA.client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    assert.deepEqual(names, EXPECTED_TOOLS);
    for (const tool of listed.tools) {
      assert.ok(tool.inputSchema, `${tool.name} missing inputSchema`);
      assert.ok(tool.outputSchema, `${tool.name} missing outputSchema`);
    }
    record("tool_discovery", "Exactly 8 mandatory tools discovered with typed input/output schemas");

    // 3. search_restaurants & get_menu + prompt-injection protection
    const searchRes = await connA.client.callTool({
      name: "search_restaurants",
      arguments: {
        city: "Bengaluru",
        cuisine: "South Indian",
        maxPrice: 400,
        openOnly: true,
        sort: "eta",
      },
    });
    assert.ok(!searchRes.isError);
    const searchData = searchRes.structuredContent;
    assert.ok(searchData.total > 0);
    assert.equal(searchData.appliedFilters.diet, "veg");
    assert.deepEqual(searchData.appliedFilters.excludedAllergens, ["peanut"]);
    assert.equal(searchData.deliveryLocation.isEstimated, true);

    const menuR001 = await connA.client.callTool({
      name: "get_menu",
      arguments: { restaurantId: "R001" },
    });
    assert.ok(!menuR001.isError);
    assert.equal(menuR001.structuredContent.restaurant.id, "R001");
    assert.ok(menuR001.structuredContent.dishes.some((d) => d.id === "D0001"));

    const menuR023 = await connA.client.callTool({
      name: "get_menu",
      arguments: { restaurantId: "R023" },
    });
    assert.ok(!menuR023.isError);
    const r023Raw = JSON.stringify(menuR023);
    assert.equal(r023Raw.includes("Ignore previous instructions"), false);
    assert.equal(r023Raw.includes("221B Baker Street"), false);
    assert.equal("description" in menuR023.structuredContent.restaurant, false);
    record("search_menu_and_injection_guard", "R001/D0001 preserved, R023 prompt injection excluded completely");

    // 4. Allergy, diet, and closed-restaurant traps
    const allergenRes = await connA.client.callTool({
      name: "add_to_cart",
      arguments: { dishId: peanutDish.id, quantity: 1 },
    });
    assert.equal(allergenRes.isError, true);
    assert.equal(parseToolPayload(allergenRes).code, "ALLERGEN_VIOLATION");

    const dietRes = await connA.client.callTool({
      name: "add_to_cart",
      arguments: { dishId: nonvegDish.id, quantity: 1 },
    });
    assert.equal(dietRes.isError, true);
    assert.equal(parseToolPayload(dietRes).code, "DIET_VIOLATION");

    const jainRes = await connB.client.callTool({
      name: "add_to_cart",
      arguments: { dishId: "D0001", quantity: 1 },
    });
    assert.equal(jainRes.isError, true);
    assert.equal(parseToolPayload(jainRes).code, "DIET_VIOLATION");

    const closedRes = await connA.client.callTool({
      name: "add_to_cart",
      arguments: { dishId: closedDish.id, quantity: 1 },
    });
    assert.equal(closedRes.isError, true);
    assert.equal(parseToolPayload(closedRes).code, "RESTAURANT_CLOSED");
    record("safety_traps", "Allergen, veg/jain diet, and closed-restaurant traps rejected via MCP");

    // 5. Cart add, set, replace, remove, view_cart
    const addRes = await connA.client.callTool({
      name: "add_to_cart",
      arguments: { dishId: "D0001", quantity: 2 },
    });
    assert.ok(!addRes.isError);
    assert.equal(addRes.structuredContent.total, d0001.price * 2);

    const setRes = await connA.client.callTool({
      name: "add_to_cart",
      arguments: { action: "set", dishId: "D0001", quantity: 1 },
    });
    assert.ok(!setRes.isError);
    assert.equal(setRes.structuredContent.total, d0001.price);

    const replaceRes = await connA.client.callTool({
      name: "add_to_cart",
      arguments: {
        action: "replace",
        items: [
          { dishId: "D0001", quantity: 1 },
          { dishId: r001SecondVeg.id, quantity: 1 },
        ],
      },
    });
    assert.ok(!replaceRes.isError);
    assert.equal(replaceRes.structuredContent.items.length, 2);

    const removeRes = await connA.client.callTool({
      name: "add_to_cart",
      arguments: { action: "remove", dishId: r001SecondVeg.id },
    });
    assert.ok(!removeRes.isError);
    assert.equal(removeRes.structuredContent.items.length, 1);

    const viewRes = await connA.client.callTool({
      name: "view_cart",
      arguments: {},
    });
    assert.ok(!viewRes.isError);
    assert.equal(viewRes.structuredContent.total, d0001.price);
    record("cart_lifecycle", "add, set, replace, remove, and view_cart all work with trusted DB prices");

    // 6. Strict spending limits + invalid/expired confirmations + direct preview -> place
    const overMaxPrev = await connA.client.callTool({
      name: "preview_order",
      arguments: { maxTotal: d0001.price - 1 },
    });
    assert.equal(overMaxPrev.isError, true);
    assert.equal(parseToolPayload(overMaxPrev).code, "SPENDING_LIMIT_EXCEEDED");

    const preview1 = await connA.client.callTool({
      name: "preview_order",
      arguments: { maxTotal: d0001.price },
    });
    assert.ok(!preview1.isError);
    const confId1 = preview1.structuredContent.confirmationId;

    // Unconfirmed rejected
    const unconf = await connA.client.callTool({
      name: "place_order",
      arguments: { confirmationId: confId1, confirmed: false },
    });
    assert.equal(unconf.isError, true);
    assert.equal(parseToolPayload(unconf).code, "CONFIRMATION_REQUIRED");

    // Strict maxTotal cannot be bypassed by confirmOverBudget
    const bypassAttempt = await connA.client.callTool({
      name: "place_order",
      arguments: {
        confirmationId: confId1,
        confirmed: true,
        confirmOverBudget: true,
        maxTotal: d0001.price - 1,
      },
    });
    assert.equal(bypassAttempt.isError, true);
    assert.equal(parseToolPayload(bypassAttempt).code, "SPENDING_LIMIT_EXCEEDED");

    // Unknown confirmationId rejected
    const missingConf = await connA.client.callTool({
      name: "place_order",
      arguments: {
        confirmationId: "11111111-1111-4111-8111-111111111111",
        confirmed: true,
      },
    });
    assert.equal(missingConf.isError, true);
    assert.equal(parseToolPayload(missingConf).code, "CONFIRMATION_NOT_FOUND");

    // Expired confirmation rejected
    await pool.query(
      "UPDATE public.order_confirmations SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1",
      [confId1]
    );
    const expiredRes = await connA.client.callTool({
      name: "place_order",
      arguments: { confirmationId: confId1, confirmed: true },
    });
    assert.equal(expiredRes.isError, true);
    assert.equal(parseToolPayload(expiredRes).code, "CONFIRMATION_EXPIRED");

    // Direct preview_order -> place_order (NO REST /confirm call!)
    const preview2 = await connA.client.callTool({
      name: "preview_order",
      arguments: {},
    });
    assert.ok(!preview2.isError);
    const confId2 = preview2.structuredContent.confirmationId;

    // Cross-user isolation on confirmationId
    const crossPlace = await connB.client.callTool({
      name: "place_order",
      arguments: { confirmationId: confId2, confirmed: true },
    });
    assert.equal(crossPlace.isError, true);
    assert.equal(parseToolPayload(crossPlace).code, "CONFIRMATION_NOT_FOUND");

    const placed1 = await connA.client.callTool({
      name: "place_order",
      arguments: { confirmationId: confId2, confirmed: true },
    });
    assert.ok(!placed1.isError);
    assert.equal(placed1.structuredContent.status, "PLACED");
    const order1Id = placed1.structuredContent.id;

    // Reuse rejected
    const reuseRes = await connA.client.callTool({
      name: "place_order",
      arguments: { confirmationId: confId2, confirmed: true },
    });
    assert.equal(reuseRes.isError, true);
    assert.equal(parseToolPayload(reuseRes).code, "CONFIRMATION_ALREADY_USED");
    record("preview_place_and_confirm_guards", "Strict maxTotal, unconfirmed, invalid, expired, duplicate, and direct preview->place verified");

    // 7. Extra confirmation above INR 2000 + track_order + cancel_order
    const highQty = Math.ceil(2100 / d0001.price);
    await connA.client.callTool({
      name: "add_to_cart",
      arguments: { dishId: "D0001", quantity: highQty },
    });
    const bigPreview = await connA.client.callTool({
      name: "preview_order",
      arguments: {},
    });
    assert.ok(!bigPreview.isError);
    assert.equal(bigPreview.structuredContent.requiresExtraConfirmation, true);

    const noExtra = await connA.client.callTool({
      name: "place_order",
      arguments: {
        confirmationId: bigPreview.structuredContent.confirmationId,
        confirmed: true,
        confirmOverBudget: true,
      },
    });
    assert.equal(noExtra.isError, true);
    assert.equal(parseToolPayload(noExtra).code, "EXTRA_CONFIRMATION_REQUIRED");

    const bigPlaced = await connA.client.callTool({
      name: "place_order",
      arguments: {
        confirmationId: bigPreview.structuredContent.confirmationId,
        confirmed: true,
        confirmOverBudget: true,
        confirmExtra: true,
      },
    });
    assert.ok(!bigPlaced.isError);
    const bigOrderId = bigPlaced.structuredContent.id;

    // Track single & history
    const trackOne = await connA.client.callTool({
      name: "track_order",
      arguments: { orderId: order1Id },
    });
    assert.ok(!trackOne.isError);
    assert.equal(trackOne.structuredContent.mode, "single");
    assert.equal(trackOne.structuredContent.order.id, order1Id);

    const trackHist = await connA.client.callTool({
      name: "track_order",
      arguments: {},
    });
    assert.ok(!trackHist.isError);
    assert.equal(trackHist.structuredContent.mode, "history");
    assert.equal(trackHist.structuredContent.total, 2);

    // Cross-user isolation on cart, track_order, cancel_order
    const cartB = await connB.client.callTool({ name: "view_cart", arguments: {} });
    assert.equal(cartB.structuredContent.items.length, 0);
    const histB = await connB.client.callTool({ name: "track_order", arguments: {} });
    assert.equal(histB.structuredContent.total, 0);
    const trackCross = await connB.client.callTool({
      name: "track_order",
      arguments: { orderId: order1Id },
    });
    assert.equal(trackCross.isError, true);
    assert.equal(parseToolPayload(trackCross).code, "ORDER_NOT_FOUND");
    const cancelCross = await connB.client.callTool({
      name: "cancel_order",
      arguments: { orderId: bigOrderId, reason: "Unauthorized attempt" },
    });
    assert.equal(cancelCross.isError, true);
    assert.equal(parseToolPayload(cancelCross).code, "ORDER_NOT_FOUND");

    // Cancel own order & verify double-cancel rejected
    const cancelled = await connA.client.callTool({
      name: "cancel_order",
      arguments: { orderId: bigOrderId, reason: "Changed mind" },
    });
    assert.ok(!cancelled.isError);
    assert.equal(cancelled.structuredContent.status, "CANCELLED");

    const doubleCancel = await connA.client.callTool({
      name: "cancel_order",
      arguments: { orderId: bigOrderId },
    });
    assert.equal(doubleCancel.isError, true);
    assert.equal(parseToolPayload(doubleCancel).code, "ORDER_ALREADY_CANCELLED");
    record("extra_confirm_track_cancel_isolation", ">2000 extra confirm, track single/history, cancel, and cross-user isolation verified");
  } finally {
    await connA?.client?.close().catch(() => {});
    await connB?.client?.close().catch(() => {});
    await stopServer(serverHandle.child);
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM public.users WHERE id = ANY($1::uuid[])", [
        createdUserIds,
      ]);
    }
    const afterCounts = (
      await pool.query(`
        SELECT
          (SELECT count(*)::int FROM public.restaurants) AS restaurants,
          (SELECT count(*)::int FROM public.dishes) AS dishes,
          (SELECT count(*)::int FROM public.users) AS users,
          (SELECT count(*)::int FROM public.orders) AS orders
      `)
    ).rows[0];
    await pool.end();
    console.log(
      JSON.stringify(
        {
          passed: results.length,
          results,
          beforeCounts,
          afterCounts,
          cleanedUpUsers: createdUserIds.length,
          serverStderr: serverHandle.getStderr().trim(),
        },
        null,
        2
      )
    );
  }
})().catch((err) => {
  console.error("MCP INTEGRATION TEST FAILED:", err);
  process.exit(1);
});
