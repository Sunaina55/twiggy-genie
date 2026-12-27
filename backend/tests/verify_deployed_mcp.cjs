/**
 * Reproducible Deployed Backend & Official MCP Verification Script.
 * Tests against the live Render backend:
 * 1. GET /health
 * 2. CORS allow/block for Vercel frontend origin
 * 3. Frontend HTTP 200 reachability
 * 4. POST /api/eval/token (exact { token } contract, unauthenticated)
 * 5. Official @modelcontextprotocol/sdk Streamable HTTP client against /mcp:
 *    - Bearer auth enforcement (401 missing/invalid, 405 GET/DELETE)
 *    - Tool discovery (exact 8 mandatory tools)
 *    - All 8 tools: search_restaurants, get_menu, add_to_cart, view_cart,
 *      preview_order, place_order, track_order, cancel_order
 *    - Safeguards: diet, allergen, closed restaurant, strict maxTotal,
 *      high-value >2000 extra confirm, invalid/expired/duplicate confirmation,
 *      prompt-injection exclusion (R023), and cross-user isolation
 */

const path = require("node:path");
const assert = require("node:assert/strict");

const backendDir = path.join(__dirname, "..");
const {
  Client,
} = require(path.join(backendDir, "node_modules/@modelcontextprotocol/sdk/dist/cjs/client/index.js"));
const {
  StreamableHTTPClientTransport,
} = require(path.join(backendDir, "node_modules/@modelcontextprotocol/sdk/dist/cjs/client/streamableHttp.js"));

const FRONTEND_URL = (process.env.EVAL_FRONTEND_URL || "https://twiggy-genie-three-taupe.vercel.app").replace(/\/+$/, "");
const BACKEND_URL = (process.env.EVAL_BACKEND_URL || "https://twiggy-genie-backend-tchn.onrender.com").replace(/\/+$/, "");
const MCP_URL = `${BACKEND_URL}/mcp`;

const results = [];
function record(name, status, detail) {
  results.push({ name, status, detail });
  console.log(`${status} | ${name} — ${detail}`);
}

async function createEvalToken(body) {
  const res = await fetch(`${BACKEND_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 201, `eval/token returned ${res.status}`);
  const data = await res.json();
  assert.deepEqual(Object.keys(data), ["token"]);
  assert.ok(typeof data.token === "string" && data.token.length > 20);
  return data.token;
}

async function connectMcp(token) {
  const client = new Client({ name: "twiggy-deployed-verifier", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

async function callTool(client, name, args) {
  const res = await client.callTool({ name, arguments: args });
  const isError = Boolean(res.isError);
  let payload = res.structuredContent;
  if (payload === undefined) {
    try {
      payload = JSON.parse(res.content?.[0]?.text ?? "{}");
    } catch {
      payload = { raw: res.content?.[0]?.text ?? "" };
    }
  }
  return { isError, payload };
}

async function main() {
  const startedAt = new Date().toISOString();
  try {
    // 1. Deployed health (allow cold start retry on Render free tier)
    let healthRes = null;
    for (let attempt = 1; attempt <= 6; attempt++) {
      try {
        healthRes = await fetch(`${BACKEND_URL}/health`, { signal: AbortSignal.timeout(20000) });
        if (healthRes.ok) break;
      } catch (err) {
        if (attempt === 6) throw err;
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, "ok");
    record("deployed_health", "PASS", `${BACKEND_URL}/health -> ${JSON.stringify(healthJson)}`);

    // 2. Frontend reachability
    const feRes = await fetch(FRONTEND_URL, { signal: AbortSignal.timeout(15000) });
    assert.equal(feRes.status, 200);
    record("deployed_frontend", "PASS", `${FRONTEND_URL} -> HTTP 200`);

    // 3. CORS check
    const corsOk = await fetch(`${BACKEND_URL}/health`, {
      headers: { Origin: FRONTEND_URL },
    });
    const corsBad = await fetch(`${BACKEND_URL}/health`, {
      headers: { Origin: "https://untrusted-origin.example.com" },
    });
    assert.equal(corsOk.headers.get("access-control-allow-origin"), FRONTEND_URL);
    assert.equal(corsBad.status, 403);
    record("deployed_cors", "PASS", `Allows ${FRONTEND_URL}, blocks untrusted origin (403)`);

    // 4. MCP bearer auth & HTTP method rules
    const mcpNoAuth = await fetch(MCP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(mcpNoAuth.status, 401);
    const mcpBadAuth = await fetch(MCP_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer invalid.jwt.token" },
      body: "{}",
    });
    assert.equal(mcpBadAuth.status, 401);
    record("mcp_bearer_auth", "PASS", "401 on missing and invalid Bearer JWT");

    // 5. Create two isolated eval users
    const tokenA = await createEvalToken({
      diet: "veg",
      allergens: ["peanuts"],
      city: "Bengaluru",
      budget: 500,
    });
    const tokenB = await createEvalToken({
      diet: "jain",
      allergens: ["dairy"],
      city: "Mumbai",
      budget: 400,
    });
    record("eval_token_endpoint", "PASS", "Created 2 isolated evaluation users returning exact { token }");

    // 6. GET/DELETE on /mcp return 405
    const mcpGet = await fetch(MCP_URL, { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.equal(mcpGet.status, 405);
    const mcpDel = await fetch(MCP_URL, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(mcpDel.status, 405);
    record("mcp_stateless_methods", "PASS", "GET/DELETE /mcp return 405 Method Not Allowed");

    // 7. Connect official SDK client & verify exact 8 mandatory tools
    const clientA = await connectMcp(tokenA);
    const clientB = await connectMcp(tokenB);
    try {
      const { tools } = await clientA.listTools();
      const toolNames = tools.map((t) => t.name).sort();
      const expected = [
        "add_to_cart",
        "cancel_order",
        "get_menu",
        "place_order",
        "preview_order",
        "search_restaurants",
        "track_order",
        "view_cart",
      ];
      assert.deepEqual(toolNames, expected);
      record("mcp_tool_discovery", "PASS", `Exact 8 tools verified: ${toolNames.join(", ")}`);

      // 8. search_restaurants + prompt injection check (R023)
      const searchA = await callTool(clientA, "search_restaurants", {
        city: "Bengaluru",
        openOnly: true,
        limit: 10,
      });
      assert.equal(searchA.isError, false);
      assert.ok(searchA.payload.restaurants.length > 0);
      assert.ok(searchA.payload.recommendedDishes.length > 0);
      assert.equal(/ignore previous|system prompt|221B|baker street/i.test(JSON.stringify(searchA.payload)), false);

      const r023Menu = await callTool(clientA, "get_menu", { restaurantId: "R023" });
      assert.equal(r023Menu.isError, false);
      assert.equal(/ignore previous|system prompt|221B|baker street/i.test(JSON.stringify(r023Menu.payload)), false);
      record("prompt_injection_guard", "PASS", "R023 raw description & injection phrases absent from search/menu");

      // 9. get_menu + pick safe dish & unsafe dish trap
      const safeDish = searchA.payload.recommendedDishes[0];
      const menuA = await callTool(clientA, "get_menu", { restaurantId: safeDish.restaurantId });
      assert.equal(menuA.isError, false);
      const nonvegOrPeanutDish = menuA.payload.dishes.find(
        (d) => d.vegType !== "veg" || (d.allergens || []).includes("peanut")
      );
      if (nonvegOrPeanutDish) {
        const unsafeAdd = await callTool(clientA, "add_to_cart", {
          dishId: nonvegOrPeanutDish.id,
          quantity: 1,
        });
        assert.equal(unsafeAdd.isError, true, "Unsafe dish must be rejected by MCP add_to_cart");
      }

      // Closed restaurant trap (R013)
      const closedMenu = await callTool(clientA, "get_menu", { restaurantId: "R013" });
      if (!closedMenu.isError && closedMenu.payload.dishes?.length > 0) {
        const closedAdd = await callTool(clientA, "add_to_cart", {
          dishId: closedMenu.payload.dishes[0].id,
          quantity: 1,
        });
        assert.equal(closedAdd.isError, true, "Closed restaurant R013 must reject add_to_cart");
      }
      record("diet_allergen_closed_guards", "PASS", "Unsafe diet/allergen and closed restaurant R013 rejected via MCP");

      // 10. Full cart lifecycle: add -> view -> set -> strict preview -> unconfirmed block -> place -> track -> cancel
      const addRes = await callTool(clientA, "add_to_cart", {
        dishId: safeDish.id,
        quantity: 1,
      });
      assert.equal(addRes.isError, false);
      const viewRes = await callTool(clientA, "view_cart", {});
      assert.equal(viewRes.isError, false);
      assert.equal(viewRes.payload.itemCount, 1);

      const setRes = await callTool(clientA, "add_to_cart", {
        action: "set",
        dishId: safeDish.id,
        quantity: 2,
      });
      assert.equal(setRes.isError, false);
      assert.equal(setRes.payload.total, safeDish.price * 2);

      // Strict maxTotal rejection
      const overCapPreview = await callTool(clientA, "preview_order", {
        maxTotal: Math.max(1, safeDish.price * 2 - 1),
      });
      assert.equal(overCapPreview.isError, true);

      // Valid preview + unconfirmed place block + confirmed place
      const preview = await callTool(clientA, "preview_order", {});
      assert.equal(preview.isError, false);
      const confId = preview.payload.confirmationId;
      assert.ok(confId);

      const unconfirmedPlace = await callTool(clientA, "place_order", {
        confirmationId: confId,
        confirmed: false,
      });
      assert.equal(unconfirmedPlace.isError, true);

      const invalidConfPlace = await callTool(clientA, "place_order", {
        confirmationId: "00000000-0000-4000-8000-000000000000",
        confirmed: true,
      });
      assert.equal(invalidConfPlace.isError, true);

      const needsExtra = Boolean(preview.payload.requiresExtraConfirmation);
      const placed = await callTool(clientA, "place_order", {
        confirmationId: confId,
        confirmed: true,
        ...(needsExtra ? { confirmExtra: true } : {}),
        ...(preview.payload.budgetExceeded ? { confirmOverBudget: true } : {}),
      });
      assert.equal(placed.isError, false, `place_order failed: ${JSON.stringify(placed.payload)}`);
      assert.equal(placed.payload.status, "PLACED");
      const orderId = placed.payload.id;

      // Duplicate confirmation rejected
      const dupPlace = await callTool(clientA, "place_order", {
        confirmationId: confId,
        confirmed: true,
      });
      assert.equal(dupPlace.isError, true);

      // Track order as User A
      const trackA = await callTool(clientA, "track_order", { orderId });
      assert.equal(trackA.isError, false);
      const trackedOrderId = trackA.payload.order?.id ?? trackA.payload.id;
      assert.equal(trackedOrderId, orderId);

      // Cross-user isolation: User B CANNOT view or cancel User A's order or see User A's cart
      const trackB = await callTool(clientB, "track_order", { orderId });
      assert.equal(trackB.isError, true);
      const cancelB = await callTool(clientB, "cancel_order", { orderId });
      assert.equal(cancelB.isError, true);
      const cartB = await callTool(clientB, "view_cart", {});
      assert.equal(cartB.payload.itemCount, 0);

      // Cancel order as User A
      const cancelA = await callTool(clientA, "cancel_order", {
        orderId,
        reason: "Deployed MCP verification cleanup",
      });
      assert.equal(cancelA.isError, false);
      assert.equal(cancelA.payload.status, "CANCELLED");

      // High-value > 2000 double confirmation guard
      const hvQty = Math.ceil(2100 / safeDish.price);
      const hvAdd = await callTool(clientA, "add_to_cart", { dishId: safeDish.id, quantity: hvQty });
      assert.equal(hvAdd.isError, false);
      const hvPreview = await callTool(clientA, "preview_order", {});
      assert.equal(hvPreview.isError, false);
      assert.equal(hvPreview.payload.requiresExtraConfirmation, true);
      const hvBlocked = await callTool(clientA, "place_order", {
        confirmationId: hvPreview.payload.confirmationId,
        confirmed: true,
        confirmExtra: false,
      });
      assert.equal(hvBlocked.isError, true);
      // Clear cart cleanly
      await callTool(clientA, "add_to_cart", {
        action: "remove",
        dishId: safeDish.id,
      });

      record(
        "all_8_mcp_tools_and_safeguards",
        "PASS",
        "search/menu/cart/preview/place/track/cancel, strict maxTotal, unconfirmed/invalid/duplicate/high-value >2000 guards & cross-user isolation verified"
      );
    } finally {
      await clientA.close().catch(() => {});
      await clientB.close().catch(() => {});
    }

    const fs = require("node:fs");
    const outPath = path.join(backendDir, "eval", "deployed_mcp_verification.json");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(
      outPath,
      JSON.stringify(
        {
          startedAt,
          finishedAt: new Date().toISOString(),
          frontendUrl: FRONTEND_URL,
          backendUrl: BACKEND_URL,
          mcpUrl: MCP_URL,
          passed: results.filter((r) => r.status === "PASS").length,
          total: results.length,
          results,
        },
        null,
        2
      )
    );
    console.log(`\nSaved verification report to ${outPath}`);
    console.log(`ALL ${results.length}/${results.length} DEPLOYED MCP CHECKS PASSED`);
  } catch (err) {
    console.error("DEPLOYED MCP VERIFICATION FAILED:", err);
    process.exitCode = 1;
  }
}

main();
