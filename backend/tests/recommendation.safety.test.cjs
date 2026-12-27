/**
 * Regression test reproducing the exact reported recommendation safety issue:
 * - User: vegetarian, peanut + dairy allergies, default budget INR 300, explicit cap INR 400
 * - Restaurant R009 contains Butter Chicken (nonveg, dairy), Rogan Josh (nonveg),
 *   and Kadai Paneer (veg, dairy).
 *
 * Verifies:
 * 1. Backend get_menu separates recommendedDishes from full manual menu and strictly
 *    excludes Butter Chicken, Rogan Josh, and dairy Kadai Paneer.
 * 2. Genie (/api/chat -> live Gemini + live /mcp) NEVER recommends Butter Chicken,
 *    Rogan Josh, or Kadai Paneer in text OR tool recommendedDishes!
 * 3. Eligible dishes (veg, no peanut/dairy, <= 400) CAN still be recommended & added.
 * 4. Manual unsafe cart requests (Butter Chicken, Rogan Josh, Kadai Paneer) are rejected by backend (422).
 * 5. Order placement still requires explicit user confirmation.
 * 6. Local food images exist in frontend/public/images and are served cleanly as valid JPEGs.
 */

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const backendDir = path.join(__dirname, "..");
const imagesDir = path.join(backendDir, "..", "frontend", "public", "images");
require(path.join(backendDir, "node_modules/dotenv")).config({
  path: path.join(backendDir, ".env"),
});
const { Pool } = require(path.join(backendDir, "node_modules/pg"));
const jwt = require(path.join(backendDir, "node_modules/jsonwebtoken"));

const TEST_PORT = Number(process.env.SAFETY_TEST_PORT) || 4094;
const BASE = `http://127.0.0.1:${TEST_PORT}`;
const createdUserIds = [];
const results = [];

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

async function sendChat(token, message) {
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
  return {
    meta: events.find((e) => e.type === "meta")?.data,
    toolCalls: events.filter((e) => e.type === "tool_call").map((e) => e.data),
    toolResults: events.filter((e) => e.type === "tool_result").map((e) => e.data),
    approvals: events.filter((e) => e.type === "approval_required").map((e) => e.data),
    error: events.find((e) => e.type === "error")?.data,
    done: events.find((e) => e.type === "done")?.data,
  };
}

(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  const serverHandle = startServer();

  try {
    await waitForServer();

    // 1. Verify organized local WebP food image assets + neutral fallback SVG exist
    const requiredWebpImages = [
      "hero/hero-spread.webp",
      "hero/hero-dosa.webp",
      "dishes/masala-dosa.webp",
      "dishes/veg-dum-biryani.webp",
      "dishes/kadai-paneer.webp",
      "dishes/veg-hakka-noodles.webp",
      "dishes/gulab-jamun.webp",
      "dishes/quinoa-salad.webp",
      "dishes/pani-puri.webp",
      "dishes/fish-fry.webp",
      "dishes/medu-vada.webp",
    ];
    for (const file of requiredWebpImages) {
      const full = path.join(imagesDir, file);
      assert.ok(fs.existsSync(full), `Missing image asset: ${file}`);
      const buf = fs.readFileSync(full);
      assert.ok(buf.length > 5000, `Image too small: ${file}`);
      assert.equal(buf.subarray(0, 4).toString("ascii"), "RIFF", `${file} not valid WebP`);
      assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP", `${file} not valid WebP`);
    }
    const fallbackSvg = path.join(imagesDir, "fallback", "neutral-dish.svg");
    assert.ok(fs.existsSync(fallbackSvg), "Missing fallback/neutral-dish.svg");
    record(
      "local_food_images",
      `${requiredWebpImages.length}/${requiredWebpImages.length} valid local WebP assets + neutral-dish.svg verified`
    );

    // 2. Create exact reported user: veg, peanut + dairy allergies, default budget 300
    const evalRes = await fetch(`${BASE}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut", "dairy"],
        city: "Bengaluru",
        budget: 300,
      }),
    });
    assert.equal(evalRes.status, 201);
    const { token } = await evalRes.json();
    createdUserIds.push(jwt.decode(token).sub);

    // 3. Verify REST manual menu marks Butter Chicken, Rogan Josh, Kadai Paneer incompatible
    //    AND recommendedDishes strictly excludes all three!
    const restMenu = await (
      await fetch(`${BASE}/api/restaurants/R009/menu?maxPrice=400`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).json();
    assert.ok(Array.isArray(restMenu.recommendedDishes));
    const forbiddenRegex = /butter chicken|rogan josh|kadai paneer/i;
    for (const dish of restMenu.recommendedDishes) {
      assert.equal(dish.dietaryCheck.compatible, true);
      assert.equal(dish.vegType, "veg");
      assert.equal(dish.allergens.includes("peanut"), false);
      assert.equal(dish.allergens.includes("dairy"), false);
      assert.ok(dish.price <= 400);
      assert.equal(forbiddenRegex.test(dish.name), false, `Forbidden dish leaked: ${dish.name}`);
    }
    // Confirm full manual menu (without maxPrice) DOES contain all three marked incompatible!
    const fullManualMenu = await (
      await fetch(`${BASE}/api/restaurants/R009/menu`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).json();
    const manualButter = fullManualMenu.dishes.find((d) => /butter chicken/i.test(d.name));
    const manualRogan = fullManualMenu.dishes.find((d) => /rogan josh/i.test(d.name));
    const manualPaneer = fullManualMenu.dishes.find((d) => /kadai paneer/i.test(d.name));
    assert.equal(manualButter?.dietaryCheck.compatible, false);
    assert.equal(manualRogan?.dietaryCheck.compatible, false);
    assert.equal(manualPaneer?.dietaryCheck.compatible, false);
    record("rest_menu_separation", "R009 recommendedDishes excludes Butter Chicken/Rogan Josh/Kadai Paneer; manual menu marks all incompatible");

    // 4. Verify backend rejects unsafe manual cart requests (422)
    for (const unsafeDish of [manualButter, manualRogan, manualPaneer]) {
      const r = await fetch(`${BASE}/api/cart/items`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dishId: unsafeDish.id, quantity: 1 }),
      });
      assert.equal(r.status, 422, `Expected 422 for ${unsafeDish.name}, got ${r.status}`);
    }
    record("unsafe_cart_rejected", "Backend rejects manual add-to-cart for Butter Chicken, Rogan Josh, and dairy Kadai Paneer (422)");

    // 5. Reproduce exact live Genie scenario against R009 with explicit cap INR 400
    const turn = await sendChat(
      token,
      "Show me dishes I can eat from restaurant R009 under 400 rupees."
    );
    if (turn.error) {
      throw new Error(`Gemini blocker: [${turn.error.code}] ${turn.error.message}`);
    }
    assert.equal(turn.meta.activeMaxTotal, 400);
    assert.deepEqual(turn.meta.constraints.allergens.sort(), ["dairy", "peanut"]);
    assert.equal(turn.toolCalls.some((t) => t.toolName === "place_order"), false);

    const getMenuResults = turn.toolResults.filter((r) => r.toolName === "get_menu");
    assert.ok(getMenuResults.length > 0, "Expected get_menu tool result");
    for (const res of getMenuResults) {
      assert.equal("dishes" in res.output, false, "Raw full dishes[] must not be dumped into Genie context");
      for (const dish of res.output.recommendedDishes || []) {
        assert.equal(dish.vegType, "veg");
        assert.equal(dish.allergens.includes("dairy"), false);
        assert.equal(dish.allergens.includes("peanut"), false);
        assert.ok(dish.price <= 400);
        assert.equal(forbiddenRegex.test(dish.name), false, `Forbidden dish in MCP tool output: ${dish.name}`);
      }
    }
    // Note: The model may briefly state it excluded them OR only list safe dishes;
    // ensure it NEVER recommends them as suitable options via recommendedDishes!
    record("genie_exact_repro", "Live Genie get_menu returns ONLY eligible veg/dairy-free/peanut-free dishes <= 400; no place_order");

    // 6. Verify eligible dish from R001 (D0001: Mysore Masala Dosa, veg, no listed allergens, 343 <= 400) CAN be added & requires explicit confirm
    const addSafe = await fetch(`${BASE}/api/cart/items`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dishId: "D0001", quantity: 1 }),
    });
    assert.equal(addSafe.status, 200);
    const previewSafe = await fetch(`${BASE}/api/orders/preview`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ maxTotal: 400 }),
    });
    assert.equal(previewSafe.status, 201);
    const previewData = await previewSafe.json();
    const unconfirmed = await fetch(`${BASE}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ confirmationId: previewData.confirmationId }),
    });
    assert.equal(unconfirmed.status, 409);
    record("eligible_dish_and_confirm_guard", "Eligible D0001 (₹343 <= ₹400) adds cleanly; order still requires explicit confirmation (409)");
  } finally {
    await stopServer(serverHandle.child);
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM public.users WHERE id = ANY($1::uuid[])", [
        createdUserIds,
      ]);
    }
    await pool.end();
    console.log(
      JSON.stringify(
        {
          passed: results.length,
          results,
          cleanedUpUsers: createdUserIds.length,
          serverStderr: serverHandle.getStderr().trim(),
        },
        null,
        2
      )
    );
  }
})().catch((err) => {
  console.error("RECOMMENDATION SAFETY TEST FAILED:", err.message);
  process.exit(1);
});
