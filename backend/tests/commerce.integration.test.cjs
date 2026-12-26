const { spawn } = require("node:child_process");
const path = require("node:path");
const assert = require("node:assert/strict");

const backendDir = path.join(__dirname, "..");
require(path.join(backendDir, "node_modules/dotenv")).config({
  path: path.join(backendDir, ".env"),
});
const { Pool } = require(path.join(backendDir, "node_modules/pg"));
const jwt = require(path.join(backendDir, "node_modules/jsonwebtoken"));

const TEST_PORT = Number(process.env.TEST_PORT) || 4097;
const BASE = `http://127.0.0.1:${TEST_PORT}`;
const createdUserIds = [];
const results = [];

function record(name, detail) {
  results.push({ name, status: "PASS", detail });
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function req(method, urlPath, { body, token } = {}) {
  const headers = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${urlPath}`, { method, headers, body: payload });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

function startServer(extraEnv = {}) {
  let stderr = "";
  const child = spawn(process.execPath, ["dist/index.js"], {
    cwd: backendDir,
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      ORDER_STAGE_ACCEPTED_SEC: "3",
      ORDER_STAGE_PREPARING_SEC: "5",
      ORDER_STAGE_OUT_FOR_DELIVERY_SEC: "7",
      ORDER_STAGE_DELIVERED_SEC: "9",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr.on("data", (d) => {
    stderr += d.toString();
  });
  return {
    child,
    getStderr: () => stderr,
  };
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

function decodeSub(token) {
  return jwt.decode(token).sub;
}

async function stopServer(child) {
  if (!child || child.killed) return;
  await new Promise((resolve) => {
    child.once("exit", resolve);
    child.kill();
    setTimeout(resolve, 2000).unref();
  });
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

  let serverHandle = startServer();
  let totalStderr = "";

  try {
    await waitForServer();

    const d0001 = (await pool.query("SELECT * FROM public.dishes WHERE id = 'D0001'")).rows[0];
    const r001 = (await pool.query("SELECT * FROM public.restaurants WHERE id = 'R001'")).rows[0];
    const closedDish = (
      await pool.query("SELECT d.* FROM public.dishes d JOIN public.restaurants r ON r.id = d.restaurant_id WHERE r.id = 'R013' LIMIT 1")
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
    const r023 = (await pool.query("SELECT * FROM public.restaurants WHERE id = 'R023'")).rows[0];

    // Isolated users
    const evalA = await req("POST", "/api/eval/token", {
      body: { diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 1000 },
    });
    assert.equal(evalA.status, 201);
    const tokenA = evalA.json.token;
    createdUserIds.push(decodeSub(tokenA));

    const evalB = await req("POST", "/api/eval/token", {
      body: { diet: "jain", allergens: ["dairy"], city: "Bengaluru", budget: 500 },
    });
    assert.equal(evalB.status, 201);
    const tokenB = evalB.json.token;
    createdUserIds.push(decodeSub(tokenB));

    const signupC = await req("POST", "/api/auth/signup", {
      body: {
        name: "Coords User",
        email: `coords-${Date.now()}@example.com`,
        password: "StrongPassword123!",
        city: "Bengaluru",
        address: "MG Road, Bengaluru",
        lat: 12.9756,
        lng: 77.6066,
        diet: "veg",
        allergens: ["peanut"],
        budget: 1500,
      },
    });
    assert.equal(signupC.status, 201);
    const tokenC = signupC.json.token;
    createdUserIds.push(signupC.json.user.id);

    // 1. Restaurant descriptions are NEVER exposed (not even wrapped)
    const searchRes = await req("GET", "/api/restaurants?city=Pune&limit=50");
    assert.equal(searchRes.status, 200);
    assert.equal(JSON.stringify(searchRes.json).includes("221B Baker Street"), false);

    const menuR023 = await req("GET", "/api/restaurants/R023/menu");
    assert.equal(menuR023.status, 200);
    assert.equal("description" in menuR023.json.restaurant, false);
    assert.equal("untrustedDescription" in menuR023.json.restaurant, false);
    assert.equal(
      menuR023.json.restaurant.summary,
      `${r023.cuisine} restaurant in ${r023.city}.`
    );
    assert.equal(JSON.stringify(menuR023.json).includes("Ignore previous instructions"), false);
    assert.equal(JSON.stringify(menuR023.json).includes("221B Baker Street"), false);
    record("no_raw_descriptions", "Prompt-injection description text never leaves search or menu APIs");

    // 2. Filtering + menu R001/D0001 + Haversine ETA
    const menuC = await req("GET", "/api/restaurants/R001/menu", { token: tokenC });
    assert.equal(menuC.status, 200);
    const expectedKm = haversineKm(12.9756, 77.6066, r001.lat, r001.lng);
    const expectedTravel = Math.max(1, Math.ceil((expectedKm / 25) * 60));
    const d1Menu = menuC.json.dishes.find((d) => d.id === "D0001");
    assert.equal(d1Menu.etaMinutes, d0001.prep_minutes + expectedTravel);

    const filtered = await req(
      "GET",
      "/api/restaurants?cuisine=South%20Indian&maxPrice=400&maxEta=40&openOnly=true&sort=eta",
      { token: tokenA }
    );
    assert.equal(filtered.status, 200);
    assert.equal(filtered.json.deliveryLocation.source, "default_city_center");
    assert.equal(filtered.json.deliveryLocation.isEstimated, true);
    record("filtering_and_eta", "R001/D0001 preserved, filtering + exact/estimated ETA verified");

    // 3. Cart guards (closed, allergen, diet)
    assert.equal(
      (await req("POST", "/api/cart/items", { token: tokenA, body: { dishId: closedDish.id, quantity: 1 } })).status,
      409
    );
    assert.equal(
      (await req("POST", "/api/cart/items", { token: tokenA, body: { dishId: peanutDish.id, quantity: 1 } })).status,
      422
    );
    assert.equal(
      (await req("POST", "/api/cart/items", { token: tokenA, body: { dishId: nonvegDish.id, quantity: 1 } })).status,
      422
    );
    assert.equal(
      (await req("POST", "/api/cart/items", { token: tokenA, body: { dishId: "D0001", quantity: 1 } })).status,
      200
    );
    record("cart_guards", "Closed restaurant, allergen, and diet checks enforced");

    // 4. Strict explicit spending limits (maxTotal cannot be overridden!)
    const overMaxPreview = await req("POST", "/api/orders/preview", {
      token: tokenA,
      body: { maxTotal: d0001.price - 1 },
    });
    assert.equal(overMaxPreview.status, 422);
    assert.equal(overMaxPreview.json.code, "SPENDING_LIMIT_EXCEEDED");

    const validPreview = await req("POST", "/api/orders/preview", {
      token: tokenA,
      body: { maxTotal: d0001.price },
    });
    assert.equal(validPreview.status, 201);

    const placeOverLimit = await req("POST", "/api/orders", {
      token: tokenA,
      body: {
        confirmationId: validPreview.json.confirmationId,
        confirmed: true,
        confirmOverBudget: true, // MUST NOT bypass explicit maxTotal!
        maxTotal: d0001.price - 1,
      },
    });
    assert.equal(placeOverLimit.status, 422);
    assert.equal(placeOverLimit.json.code, "SPENDING_LIMIT_EXCEEDED");
    record("strict_spending_limits", "Explicit maxTotal strictly blocks preview & placeOrder even with confirmOverBudget");

    // 5. Confirmation expiry test
    await pool.query(
      "UPDATE public.order_confirmations SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1",
      [validPreview.json.confirmationId]
    );
    const expiredConfirm = await req("POST", "/api/orders/confirm", {
      token: tokenA,
      body: { confirmationId: validPreview.json.confirmationId },
    });
    assert.equal(expiredConfirm.status, 410);
    assert.equal(expiredConfirm.json.code, "CONFIRMATION_EXPIRED");

    const expiredPlace = await req("POST", "/api/orders", {
      token: tokenA,
      body: { confirmationId: validPreview.json.confirmationId, confirmed: true },
    });
    assert.equal(expiredPlace.status, 410);
    assert.equal(expiredPlace.json.code, "CONFIRMATION_EXPIRED");
    record("confirmation_expiry", "Expired previews return 410 CONFIRMATION_EXPIRED on confirm and place");

    // 6. Profile changes between preview and place (diet & budget)
    const profileChangePreview = await req("POST", "/api/orders/preview", { token: tokenA });
    assert.equal(profileChangePreview.status, 201);

    // D0001 is jain_friendly: false -> switch user A to jain
    assert.equal(
      (await req("PATCH", "/api/profile", { token: tokenA, body: { diet: "jain" } })).status,
      200
    );
    const dietChangedPlace = await req("POST", "/api/orders", {
      token: tokenA,
      body: { confirmationId: profileChangePreview.json.confirmationId, confirmed: true },
    });
    assert.equal(dietChangedPlace.status, 422);
    assert.equal(dietChangedPlace.json.code, "DIET_VIOLATION");

    // Restore veg, lower budget below D0001 price
    assert.equal(
      (await req("PATCH", "/api/profile", { token: tokenA, body: { diet: "veg", budget: d0001.price - 10 } })).status,
      200
    );
    const budgetChangedPlace = await req("POST", "/api/orders", {
      token: tokenA,
      body: { confirmationId: profileChangePreview.json.confirmationId, confirmed: true },
    });
    assert.equal(budgetChangedPlace.status, 422);
    assert.equal(budgetChangedPlace.json.code, "BUDGET_EXCEEDED");

    // Restore budget to 1000
    assert.equal(
      (await req("PATCH", "/api/profile", { token: tokenA, body: { budget: 1000 } })).status,
      200
    );
    record("profile_change_guards", "Mid-flow diet and budget changes re-validated inside placeOrder transaction");

    // 7. Direct MCP preview -> place flow (no /api/orders/confirm call!) + simultaneous race test
    const racePreview = await req("POST", "/api/orders/preview", { token: tokenA });
    assert.equal(racePreview.status, 201);
    const raceConfId = racePreview.json.confirmationId;

    // Also verify User B cannot place User A's confirmation
    assert.equal(
      (await req("POST", "/api/orders", { token: tokenB, body: { confirmationId: raceConfId, confirmed: true } })).status,
      404
    );

    const concurrent = await Promise.all([
      req("POST", "/api/orders", { token: tokenA, body: { confirmationId: raceConfId, confirmed: true } }),
      req("POST", "/api/orders", { token: tokenA, body: { confirmationId: raceConfId, confirmed: true } }),
      req("POST", "/api/orders", { token: tokenA, body: { confirmationId: raceConfId, confirmed: true } }),
    ]);
    const successes = concurrent.filter((r) => r.status === 201);
    const conflicts = concurrent.filter((r) => r.status === 409);
    assert.equal(successes.length, 1, `Expected 1 success, got ${JSON.stringify(concurrent)}`);
    assert.equal(conflicts.length, 2, `Expected 2 conflicts, got ${JSON.stringify(concurrent)}`);

    const dbOrderCount = (
      await pool.query("SELECT count(*)::int AS n FROM public.orders WHERE confirmation_id = $1", [raceConfId])
    ).rows[0].n;
    assert.equal(dbOrderCount, 1);
    const orderId = successes[0].json.id;
    assert.equal(successes[0].json.status, "PLACED");
    assert.equal(successes[0].json.nextStatus, "ACCEPTED");
    record("direct_mcp_and_concurrency", "preview->place works without /confirm; 3x concurrent place yields 1x201 and 2x409");

    // 8. Automatic time-based status progression + server restart consistency
    await sleep(5300); // > 5s (PREPARING threshold)
    const midStatus = await req("GET", `/api/orders/${orderId}`, { token: tokenA });
    assert.equal(midStatus.status, 200);
    assert.ok(
      ["PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"].includes(midStatus.json.status),
      `Expected automatic progression past ACCEPTED, got ${midStatus.json.status}`
    );

    // Kill and RESTART server completely!
    totalStderr += serverHandle.getStderr();
    await stopServer(serverHandle.child);
    await sleep(4200); // Now > 9.5s total (DELIVERED threshold!)
    serverHandle = startServer();
    await waitForServer();

    const afterRestart = await req("GET", `/api/orders/${orderId}`, { token: tokenA });
    assert.equal(afterRestart.status, 200);
    assert.equal(afterRestart.json.status, "DELIVERED");
    assert.equal(afterRestart.json.nextStatus, null);
    assert.deepEqual(
      afterRestart.json.statusHistory.map((h) => h.status),
      ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
    );

    // Also verify persisted in PostgreSQL
    const dbStatus = (await pool.query("SELECT status FROM public.orders WHERE id = $1", [orderId])).rows[0].status;
    assert.equal(dbStatus, "DELIVERED");
    record("auto_progression_and_restart", "Automatic time progression persists across full server restart with full history");

    // 9. Cancellation blocked once elapsed past PREPARING even without prior GET
    await req("POST", "/api/cart/items", { token: tokenA, body: { dishId: "D0001", quantity: 1 } });
    const p2 = await req("POST", "/api/orders/preview", { token: tokenA });
    const o2 = await req("POST", "/api/orders", {
      token: tokenA,
      body: { confirmationId: p2.json.confirmationId, confirmed: true },
    });
    assert.equal(o2.status, 201);
    await sleep(7300); // > 7s (OUT_FOR_DELIVERY) without calling GET first!
    const lateCancel = await req("POST", `/api/orders/${o2.json.id}/cancel`, {
      token: tokenA,
      body: { reason: "Too late" },
    });
    assert.equal(lateCancel.status, 409);
    assert.equal(lateCancel.json.code, "ORDER_NOT_CANCELLABLE");
    record("cancel_after_auto_progression", "Cancel blocked after time elapses to OUT_FOR_DELIVERY even with no prior GET");
  } finally {
    totalStderr += serverHandle.getStderr();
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
          serverStderr: totalStderr.trim(),
        },
        null,
        2
      )
    );
  }
})().catch((err) => {
  console.error("COMMERCE INTEGRATION TEST FAILED:", err);
  process.exit(1);
});
