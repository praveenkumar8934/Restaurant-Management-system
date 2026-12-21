import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db.js";
import { CashfreeAdapter } from "../src/services/payment/CashfreeAdapter.js";
import { generateTableQrToken } from "../src/services/qr.js";
import { setNeonTokenVerifierForTests } from "../src/services/neonAuth.js";
import { getKolkataDateKey, normalizeCustomerKey } from "../src/services/loyalty.js";

const app = createApp();

describe("QR-Based Smart Restaurant Ordering System — PRD Acceptance & Edge-Case Tests", () => {
  let restaurantId = "";
  let restaurantSlug = "";
  let table7Token = "";
  let table1Token = "";
  let managerToken = "";
  let kitchenToken = "";
  let firstMenuItemId = "";
  let secondMenuItemId = "";
  let sharedSessionId = "";

  before(async () => {
    // Wake Neon compute if scaled to zero
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        await prisma.$queryRaw`SELECT 1`;
        break;
      } catch (err) {
        if (attempt === 4) throw err;
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
    const suffix = Date.now().toString(36);
    const rest = await prisma.restaurant.create({
      data: {
        slug: `test-kitchen-${suffix}`,
        name: "Test Kitchen",
        gstNumber: "29AABCT1234F1Z5",
        fssaiNumber: "11224333000000",
        taxRate: 5.0,
      },
    });
    restaurantId = rest.id;
    restaurantSlug = rest.slug;

    const t1 = await prisma.table.create({
      data: {
        restaurantId,
        number: 1,
        name: "Table 1",
        area: "AC",
        capacity: 2,
        qrToken: generateTableQrToken(restaurantId, 1),
      },
    });
    const t7 = await prisma.table.create({
      data: {
        restaurantId,
        number: 7,
        name: "Table 7",
        area: "AC",
        capacity: 4,
        qrToken: generateTableQrToken(restaurantId, 7),
      },
    });
    table1Token = t1.qrToken;
    table7Token = t7.qrToken;

    const cat = await prisma.menuCategory.create({
      data: { restaurantId, name: "Starters", sortOrder: 1 },
    });
    const item1 = await prisma.menuItem.create({
      data: {
        restaurantId,
        categoryId: cat.id,
        name: "Paneer Tikka",
        price: 300,
        isVeg: true,
        isAvailable: true,
      },
    });
    const item2 = await prisma.menuItem.create({
      data: {
        restaurantId,
        categoryId: cat.id,
        name: "Butter Naan",
        price: 80,
        isVeg: true,
        isAvailable: true,
      },
    });
    firstMenuItemId = item1.id;
    secondMenuItemId = item2.id;

    const passwordHash = await bcrypt.hash("testpass123", 10);
    const mgrEmail = `mgr-${suffix}@test.local`;
    const kdsEmail = `kds-${suffix}@test.local`;
    await prisma.user.createMany({
      data: [
        {
          restaurantId,
          name: "Test Manager",
          email: mgrEmail,
          passwordHash,
          role: "MANAGER",
        },
        {
          restaurantId,
          name: "Test Chef",
          email: kdsEmail,
          passwordHash,
          role: "KITCHEN",
        },
      ],
    });

    const mgrLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: mgrEmail, password: "testpass123" });
    assert.equal(mgrLogin.status, 200);
    managerToken = mgrLogin.body.token;

    const kdsLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: kdsEmail, password: "testpass123" });
    assert.equal(kdsLogin.status, 200);
    kitchenToken = kdsLogin.body.token;
  });

  after(async () => {
    setNeonTokenVerifierForTests(null);
    if (restaurantId) {
      await prisma.restaurant.delete({ where: { id: restaurantId } });
    }
    await prisma.$disconnect();
  });

  it("Setup status reports initialized when staff users exist and blocks duplicate /setup", async () => {
    const statusRes = await request(app).get("/api/auth/setup-status");
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.needsSetup, false);

    const setupRes = await request(app).post("/api/auth/setup").send({
      restaurantName: "Duplicate",
      ownerName: "Hacker",
      email: "dup@test.local",
      password: "password123",
    });
    assert.equal(setupRes.status, 403);
  });

  it("AC1: Scanning Table 7 QR opens menu with Table 7 & shared session; two phones share one session", async () => {
    const scan1 = await request(app).get(`/api/public/t/${restaurantSlug}/${table7Token}`);
    assert.equal(scan1.status, 200);
    assert.equal(scan1.body.table.number, 7);
    assert.ok(scan1.body.categories.length >= 1);
    assert.ok(scan1.body.items.length >= 2);
    sharedSessionId = scan1.body.session.id;

    // Second phone scans same Table 7 QR -> joins same session
    const scan2 = await request(app).get(`/api/public/t/${restaurantSlug}/${table7Token}`);
    assert.equal(scan2.status, 200);
    assert.equal(scan2.body.session.id, sharedSessionId);

    // Invalid QR token rejected
    const badScan = await request(app).get(`/api/public/t/${restaurantSlug}/tbl_invalid_token_123`);
    assert.equal(badScan.status, 404);
  });

  it("AC7a: Blocks cross-table session access using another table's token", async () => {
    const crossRes = await request(app)
      .post(`/api/public/sessions/${sharedSessionId}/orders`)
      .send({
        tableToken: table1Token,
        idempotencyKey: `cross_${Date.now()}`,
        items: [{ itemId: firstMenuItemId, quantity: 1 }],
      });
    assert.equal(crossRes.status, 403);
  });

  it("AC7b: Prevents duplicate orders on repeated taps via idempotencyKey", async () => {
    const idemKey = `idem_test_${Date.now()}`;
    const payload = {
      tableToken: table7Token,
      idempotencyKey: idemKey,
      notes: "Less spicy please",
      items: [{ itemId: firstMenuItemId, quantity: 2 }],
    };

    const res1 = await request(app)
      .post(`/api/public/sessions/${sharedSessionId}/orders`)
      .send(payload);
    assert.equal(res1.status, 201);
    assert.equal(res1.body.deduplicated, false);

    const res2 = await request(app)
      .post(`/api/public/sessions/${sharedSessionId}/orders`)
      .send(payload);
    assert.equal(res2.status, 200);
    assert.equal(res2.body.deduplicated, true);
    assert.equal(res2.body.order.id, res1.body.order.id);
    assert.equal(res2.body.session.orders.length, 1);
  });

  it("Edge Case: Sold-out item blocked at order placement; manager can toggle availability", async () => {
    const toggleOff = await request(app)
      .patch(`/api/manager/menu-items/${secondMenuItemId}/availability`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ isAvailable: false });
    assert.equal(toggleOff.status, 200);
    assert.equal(toggleOff.body.item.isAvailable, false);

    const orderAttempt = await request(app)
      .post(`/api/public/sessions/${sharedSessionId}/orders`)
      .send({
        tableToken: table7Token,
        idempotencyKey: `soldout_${Date.now()}`,
        items: [{ itemId: secondMenuItemId, quantity: 1 }],
      });
    assert.equal(orderAttempt.status, 409);
    assert.ok(orderAttempt.body.unavailableItems.length === 1);

    await request(app)
      .patch(`/api/manager/menu-items/${secondMenuItemId}/availability`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ isAvailable: true });
  });

  it("AC2 & AC3: Placed order and Call Waiter / Request Bill alerts reach Manager Portal", async () => {
    const waiterAlert = await request(app)
      .post(`/api/public/sessions/${sharedSessionId}/service-requests`)
      .send({ tableToken: table7Token, type: "CALL_WAITER", reason: "Need Water" });
    assert.equal(waiterAlert.status, 201);

    const billAlert = await request(app)
      .post(`/api/public/sessions/${sharedSessionId}/service-requests`)
      .send({ tableToken: table7Token, type: "REQUEST_BILL", reason: "Customer requested bill" });
    assert.equal(billAlert.status, 201);

    const bootstrap = await request(app)
      .get("/api/manager/bootstrap")
      .set("Authorization", `Bearer ${managerToken}`);
    assert.equal(bootstrap.status, 200);

    const table7Orders = bootstrap.body.orders.filter(
      (o: { sessionId: string }) => o.sessionId === sharedSessionId
    );
    assert.ok(table7Orders.length >= 1);
    assert.equal(table7Orders[0].table.number, 7);

    const pendingAlerts = bootstrap.body.alerts.filter(
      (a: { sessionId: string; status: string }) =>
        a.sessionId === sharedSessionId && a.status === "PENDING"
    );
    assert.ok(pendingAlerts.length >= 2);
  });

  it("AC4: Online payment rejects tampered webhook signatures & settles via verified HMAC-SHA256 webhook", async () => {
    const payInit = await request(app)
      .post(`/api/public/sessions/${sharedSessionId}/payments/online`)
      .send({ tableToken: table7Token, tipAmount: 20 });
    assert.equal(payInit.status, 201);
    const providerOrderId = payInit.body.payment.providerOrderId;
    const amount = payInit.body.payment.amount;

    const webhookPayload = JSON.stringify({
      type: "PAYMENT_SUCCESS_WEBHOOK",
      data: {
        order: { order_id: providerOrderId, order_amount: amount },
        payment: {
          cf_payment_id: "cf_test_pay_999",
          payment_status: "SUCCESS",
          payment_amount: amount,
          payment_group: "upi",
        },
      },
    });

    const badWebhook = await request(app)
      .post("/api/webhooks/cashfree")
      .set("x-webhook-timestamp", "1700000000")
      .set("x-webhook-signature", "invalid_signature")
      .set("Content-Type", "application/json")
      .send(webhookPayload);
    assert.equal(badWebhook.status, 401);

    const adapter = new CashfreeAdapter();
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = adapter.signWebhookPayload(ts, webhookPayload);

    const goodWebhook = await request(app)
      .post("/api/webhooks/cashfree")
      .set("x-webhook-timestamp", ts)
      .set("x-webhook-signature", sig)
      .set("Content-Type", "application/json")
      .send(webhookPayload);
    assert.equal(goodWebhook.status, 200);
    assert.equal(goodWebhook.body.status, "PAID");

    const receiptRes = await request(app).get(
      `/api/public/sessions/${sharedSessionId}/receipt?tableToken=${table7Token}`
    );
    assert.equal(receiptRes.status, 200);
    assert.equal(receiptRes.body.receipt.payment.status, "PAID");
    assert.equal(receiptRes.body.receipt.payment.paymentChannel, "UPI");
  });

  it("AC4b: Cash payment flow alerts staff and marks Paid (Cash)", async () => {
    const scanT1 = await request(app).get(`/api/public/t/${restaurantSlug}/${table1Token}`);
    assert.equal(scanT1.status, 200);
    const t1SessionId = scanT1.body.session.id;

    const ord = await request(app)
      .post(`/api/public/sessions/${t1SessionId}/orders`)
      .send({
        tableToken: table1Token,
        idempotencyKey: `cash_ord_${Date.now()}`,
        items: [{ itemId: firstMenuItemId, quantity: 1 }],
      });
    assert.equal(ord.status, 201);

    const cashReq = await request(app)
      .post(`/api/public/sessions/${t1SessionId}/payments/cash`)
      .send({ tableToken: table1Token });
    assert.equal(cashReq.status, 201);
    assert.equal(cashReq.body.session.status, "PAYMENT_CASH_PENDING");

    const markPaid = await request(app)
      .post(`/api/manager/sessions/${t1SessionId}/mark-cash-paid`)
      .set("Authorization", `Bearer ${managerToken}`);
    assert.equal(markPaid.status, 200);
    assert.equal(markPaid.body.session.status, "PAID");
  });

  it("AC6 & RBAC: Manager creates table, downloads QR PNG, regenerates QR (invalidating old token); Kitchen role restricted", async () => {
    const kdsBlocked = await request(app)
      .post("/api/manager/tables")
      .set("Authorization", `Bearer ${kitchenToken}`)
      .send({ number: 99, name: "Blocked", area: "AC", capacity: 4 });
    assert.equal(kdsBlocked.status, 403);

    const tblNum = 90 + Math.floor(Math.random() * 100);
    const created = await request(app)
      .post("/api/manager/tables")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ number: tblNum, name: `Test Table ${tblNum}`, area: "Rooftop", capacity: 4 });
    assert.equal(created.status, 201);
    const tableId = created.body.table.id;
    const oldToken = created.body.table.qrToken;

    const qrPng = await request(app)
      .get(`/api/manager/tables/${tableId}/qr.png`)
      .set("Authorization", `Bearer ${managerToken}`);
    assert.equal(qrPng.status, 200);
    assert.equal(qrPng.headers["content-type"], "image/png");

    const regen = await request(app)
      .post(`/api/manager/tables/${tableId}/regenerate-qr`)
      .set("Authorization", `Bearer ${managerToken}`);
    assert.equal(regen.status, 200);
    const newToken = regen.body.table.qrToken;
    assert.notEqual(newToken, oldToken);

    const oldScan = await request(app).get(`/api/public/t/${restaurantSlug}/${oldToken}`);
    assert.equal(oldScan.status, 404);

    const newScan = await request(app).get(`/api/public/t/${restaurantSlug}/${newToken}`);
    assert.equal(newScan.status, 200);

    await prisma.table.delete({ where: { id: tableId } });
  });

  it("Security: Unauthenticated, deactivated staff, privilege escalation, QR leak, payment order leak & bad uploads blocked", async () => {
    // 1. Unauthenticated manager routes return 401
    const unauth = await request(app).get("/api/manager/bootstrap");
    assert.equal(unauth.status, 401);

    // 2. KITCHEN cannot download QR PNG and bootstrap omits qrToken & sessionPin
    const tables = await prisma.table.findMany({ where: { restaurantId } });
    const kdsQr = await request(app)
      .get(`/api/manager/tables/${tables[0].id}/qr.png`)
      .set("Authorization", `Bearer ${kitchenToken}`);
    assert.equal(kdsQr.status, 403);

    const kdsBoot = await request(app)
      .get("/api/manager/bootstrap")
      .set("Authorization", `Bearer ${kitchenToken}`);
    assert.equal(kdsBoot.status, 200);
    assert.equal(kdsBoot.body.tables[0].qrToken, undefined);
    assert.equal(kdsBoot.body.restaurant.sessionPin, "");

    // 3. MANAGER cannot create an OWNER account (privilege escalation blocked)
    const escRes = await request(app)
      .post("/api/manager/staff")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        name: "Fake Owner",
        email: `fake-owner-${Date.now()}@test.local`,
        password: "password123",
        role: "OWNER",
      });
    assert.equal(escRes.status, 403);

    // 4. Non-image upload rejected (stored XSS prevention)
    const badUpload = await request(app)
      .post("/api/manager/upload")
      .set("Authorization", `Bearer ${managerToken}`)
      .attach("image", Buffer.from("<script>alert(1)</script>"), {
        filename: "evil.html",
        contentType: "text/html",
      });
    assert.equal(badUpload.status, 400);

    // 5. Payment order lookup & sandbox-complete reject unauthorized / mismatched tableToken
    const payments = await prisma.payment.findMany({ where: { restaurantId } });
    assert.ok(payments.length >= 1);
    const anyOrderId = payments[0].providerOrderId;
    const noTokOrder = await request(app).get(`/api/public/payments/order/${anyOrderId}`);
    assert.equal(noTokOrder.status, 403);

    const badSandbox = await request(app)
      .post("/api/public/payments/sandbox-complete")
      .send({
        tableToken: "tbl_wrong_token_1234",
        providerOrderId: anyOrderId,
        outcome: "SUCCESS",
      });
    assert.equal(badSandbox.status, 403);

    // 6. Deactivated staff JWT is rejected immediately
    const kdsUser = await prisma.user.findFirstOrThrow({
      where: { restaurantId, role: "KITCHEN" },
    });
    const deact = await request(app)
      .patch(`/api/manager/staff/${kdsUser.id}`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ isActive: false });
    assert.equal(deact.status, 200);

    const afterDeact = await request(app)
      .get("/api/manager/bootstrap")
      .set("Authorization", `Bearer ${kitchenToken}`);
    assert.equal(afterDeact.status, 401);
  });

  it("Google Auth: Manager login, unverified rejection, pending signup approval & activation", async () => {
    const mgrUser = await prisma.user.findFirstOrThrow({
      where: { restaurantId, role: "MANAGER" },
    });

    // 1. Unverified Google email rejected
    setNeonTokenVerifierForTests(async () => ({
      sub: "g_unverified",
      email: mgrUser.email,
      emailVerified: false,
      name: "Test Manager",
    }));
    const unverifiedRes = await request(app)
      .post("/api/auth/google")
      .send({ neonToken: "dummy_jwt_token_1234", mode: "login" });
    assert.equal(unverifiedRes.status, 403);

    // 2. Existing active manager logs in via Google
    setNeonTokenVerifierForTests(async () => ({
      sub: "g_mgr",
      email: mgrUser.email,
      emailVerified: true,
      name: "Test Manager",
    }));
    const loginRes = await request(app)
      .post("/api/auth/google")
      .send({ neonToken: "dummy_jwt_token_1234", mode: "login" });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.token);
    assert.equal(loginRes.body.user.role, "MANAGER");

    // 3. Unknown Google email blocked on login, allowed as pending on signup
    const newGoogleEmail = `newmgr-${Date.now()}@gmail.com`;
    setNeonTokenVerifierForTests(async () => ({
      sub: "g_new",
      email: newGoogleEmail,
      emailVerified: true,
      name: "New Google Manager",
    }));

    const unknownLogin = await request(app)
      .post("/api/auth/google")
      .send({ neonToken: "dummy_jwt_token_1234", mode: "login" });
    assert.equal(unknownLogin.status, 403);

    const signupRes = await request(app)
      .post("/api/auth/google")
      .send({ neonToken: "dummy_jwt_token_1234", mode: "signup", restaurantSlug });
    assert.equal(signupRes.status, 202);
    assert.equal(signupRes.body.pendingApproval, true);

    // Pending manager cannot log in until activated
    const beforeApproval = await request(app)
      .post("/api/auth/google")
      .send({ neonToken: "dummy_jwt_token_1234", mode: "login" });
    assert.equal(beforeApproval.status, 403);

    // Manager/Owner activates pending user -> Google login now succeeds
    const pendingUser = await prisma.user.findUniqueOrThrow({ where: { email: newGoogleEmail } });
    const approveRes = await request(app)
      .patch(`/api/manager/staff/${pendingUser.id}`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ isActive: true });
    assert.equal(approveRes.status, 200);

    const afterApproval = await request(app)
      .post("/api/auth/google")
      .send({ neonToken: "dummy_jwt_token_1234", mode: "login" });
    assert.equal(afterApproval.status, 200);
    assert.ok(afterApproval.body.token);
    assert.equal(afterApproval.body.user.role, "MANAGER");
  });

  it("KDS Security: PIN/password lock blocks /kds/tickets until unlocked and rotates on update", async () => {
    // Enable KDS lock with PIN 4821
    const lockOn = await request(app)
      .patch("/api/manager/kds/security")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ enabled: true, passcode: "4821" });
    assert.equal(lockOn.status, 200);
    assert.equal(lockOn.body.kdsLockEnabled, true);
    assert.equal(lockOn.body.hasKdsPasscode, true);

    // Accessing KDS tickets without x-kds-token returns 423 Locked
    const blocked = await request(app)
      .get("/api/manager/kds/tickets")
      .set("Authorization", `Bearer ${managerToken}`);
    assert.equal(blocked.status, 423);
    assert.equal(blocked.body.locked, true);

    // Wrong PIN returns 401
    const wrongVerify = await request(app)
      .post("/api/manager/kds/verify")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ passcode: "0000" });
    assert.equal(wrongVerify.status, 401);

    // Correct PIN returns kdsToken -> unlocks /kds/tickets
    const okVerify = await request(app)
      .post("/api/manager/kds/verify")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ passcode: "4821" });
    assert.equal(okVerify.status, 200);
    assert.ok(okVerify.body.kdsToken);

    const unlockedRes = await request(app)
      .get("/api/manager/kds/tickets")
      .set("Authorization", `Bearer ${managerToken}`)
      .set("x-kds-token", okVerify.body.kdsToken);
    assert.equal(unlockedRes.status, 200);
    assert.ok(Array.isArray(unlockedRes.body.orders));

    // Rotating passcode invalidates old kdsToken
    const rotateRes = await request(app)
      .patch("/api/manager/kds/security")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ enabled: true, passcode: "9988" });
    assert.equal(rotateRes.status, 200);

    const staleAttempt = await request(app)
      .get("/api/manager/kds/tickets")
      .set("Authorization", `Bearer ${managerToken}`)
      .set("x-kds-token", okVerify.body.kdsToken);
    assert.equal(staleAttempt.status, 423);
  });

  it("Registered Customers: customer QR login aggregates customer profile and order history", async () => {
    const custLogin = await request(app)
      .post(`/api/public/sessions/${sharedSessionId}/customer-login`)
      .send({
        tableToken: table7Token,
        name: "Aarav Verma",
        mobileNumber: "9876543210",
        sameAsMobile: true,
      });
    assert.equal(custLogin.status, 200);

    const custRes = await request(app)
      .get("/api/manager/customers")
      .set("Authorization", `Bearer ${managerToken}`);
    assert.equal(custRes.status, 200);
    assert.ok(Array.isArray(custRes.body.customers));
    const aarav = custRes.body.customers.find((c: { name: string }) => c.name === "Aarav Verma");
    assert.ok(aarav);
    assert.equal(aarav.visitsCount, 1);
    assert.ok(aarav.ordersCount >= 1);
    assert.ok(aarav.sessions.length === 1);
    assert.ok(aarav.sessions[0].orders.length >= 1);
    assert.equal(custLogin.body.newCheckInRecorded, true);
    assert.equal(custLogin.body.loyalty.checkInsCount, 1);
  });

  it("6-Day Check-In & Next-Day Scratch Card: daily cap, next-day lock, scratch win, and Rs.0 free redemption", async () => {
    const phone = "9876500001";
    const customerKey = normalizeCustomerKey(phone);

    // 1. Login + first order marks check-in #1; second order same day stays capped at 1/day
    const scan2 = await request(app).get(
      `/api/public/t/${restaurantSlug}/${table1Token}?newSession=1`
    );
    assert.equal(scan2.status, 200);
    const loyaltySessId = scan2.body.session.id;

    await request(app)
      .post(`/api/public/sessions/${loyaltySessId}/customer-login`)
      .send({
        tableToken: table1Token,
        name: "Riya Sharma",
        mobileNumber: phone,
        sameAsMobile: true,
      })
      .expect(200);

    const firstOrder = await request(app)
      .post(`/api/public/sessions/${loyaltySessId}/orders`)
      .send({
        tableToken: table1Token,
        idempotencyKey: `first-checkin-${Date.now()}`,
        items: [{ itemId: secondMenuItemId, quantity: 1 }],
      });
    assert.equal(firstOrder.status, 201);
    assert.equal(firstOrder.body.newCheckInRecorded, true);
    assert.equal(firstOrder.body.loyalty.checkInsCount, 1);

    const sameDayOrder = await request(app)
      .post(`/api/public/sessions/${loyaltySessId}/orders`)
      .send({
        tableToken: table1Token,
        idempotencyKey: `same-day-cap-${Date.now()}`,
        items: [{ itemId: secondMenuItemId, quantity: 1 }],
      });
    assert.equal(sameDayOrder.status, 201);
    assert.equal(sameDayOrder.body.newCheckInRecorded, false);
    assert.equal(sameDayOrder.body.loyalty.checkInsCount, 1);

    // 2. Scratching with only 1 check-in is rejected
    const tooEarlyScratch = await request(app).post("/api/public/loyalty/scratch").send({
      restaurantSlug,
      tableToken: table1Token,
      sessionId: loyaltySessId,
      phone,
    });
    assert.equal(tooEarlyScratch.status, 400);
    assert.equal(tooEarlyScratch.body.code, "NOT_ENOUGH_CHECKINS");

    // 3. Seed 5 previous days (total 6 check-ins ending today) -> unlocks NEXT DAY only
    const dateBefore = (daysAgo: number) => {
      const d = new Date(Date.now() - daysAgo * 86_400_000);
      return getKolkataDateKey(d);
    };

    await prisma.customerCheckIn.createMany({
      data: [5, 4, 3, 2, 1].map((d) => ({
        restaurantId,
        customerKey,
        customerName: "Aarav Verma",
        customerPhone: phone,
        sessionId: loyaltySessId,
        checkInDate: dateBefore(d),
      })),
    });

    const sameDayStatus = await request(app).get(
      `/api/public/loyalty/status?restaurantSlug=${restaurantSlug}&tableToken=${table1Token}&phone=${phone}`
    );
    assert.equal(sameDayStatus.status, 200);
    assert.equal(sameDayStatus.body.loyalty.checkInsCount, 6);
    assert.equal(sameDayStatus.body.loyalty.pendingNextDay, true);
    assert.equal(sameDayStatus.body.loyalty.eligibleToScratch, false);

    const sameDayScratch = await request(app).post("/api/public/loyalty/scratch").send({
      restaurantSlug,
      tableToken: table1Token,
      phone,
    });
    assert.equal(sameDayScratch.status, 400);
    assert.equal(sameDayScratch.body.code, "UNLOCKS_NEXT_DAY");

    // 4. Simulate NEXT DAY scan by shifting the 6 check-in dates back by 1 day
    const existingCheckIns = await prisma.customerCheckIn.findMany({
      where: { restaurantId, customerKey, consumedByRewardId: null },
      orderBy: { checkInDate: "asc" },
    });
    assert.equal(existingCheckIns.length, 6);
    await prisma.customerCheckIn.deleteMany({
      where: { id: { in: existingCheckIns.map((c) => c.id) } },
    });
    await prisma.customerCheckIn.createMany({
      data: [6, 5, 4, 3, 2, 1].map((daysAgo) => ({
        restaurantId,
        customerKey,
        customerName: "Aarav Verma",
        customerPhone: phone,
        sessionId: loyaltySessId,
        checkInDate: dateBefore(daysAgo),
      })),
    });

    const nextDayStatus = await request(app).get(
      `/api/public/loyalty/status?restaurantSlug=${restaurantSlug}&tableToken=${table1Token}&phone=${phone}`
    );
    assert.equal(nextDayStatus.status, 200);
    assert.equal(nextDayStatus.body.loyalty.eligibleToScratch, true);

    const scratchRes = await request(app).post("/api/public/loyalty/scratch").send({
      restaurantSlug,
      tableToken: table1Token,
      sessionId: loyaltySessId,
      phone,
      customerName: "Aarav Verma",
    });
    assert.equal(scratchRes.status, 200);
    assert.equal(scratchRes.body.reward.status, "SCRATCHED");
    assert.ok(scratchRes.body.reward.wonItemName);
    assert.equal(scratchRes.body.loyalty.checkInsCount, 0);

    const rewardId = scratchRes.body.reward.id;

    // 5. Another customer on a separate table cannot hijack this reward
    const thiefTable = await prisma.table.create({
      data: {
        restaurantId,
        number: 99,
        name: "Table 99",
        area: "Patio",
        capacity: 2,
        qrToken: generateTableQrToken(restaurantId, 99),
      },
    });
    const thiefScan = await request(app).get(
      `/api/public/t/${restaurantSlug}/${thiefTable.qrToken}`
    );
    await request(app)
      .post(`/api/public/sessions/${thiefScan.body.session.id}/customer-login`)
      .send({
        tableToken: thiefTable.qrToken,
        name: "Other Guest",
        mobileNumber: "9111222333",
        sameAsMobile: true,
      })
      .expect(200);

    const hijackOrder = await request(app)
      .post(`/api/public/sessions/${thiefScan.body.session.id}/orders`)
      .send({
        tableToken: thiefTable.qrToken,
        idempotencyKey: `hijack-${Date.now()}`,
        rewardId,
        items: [],
      });
    assert.equal(hijackOrder.status, 403);

    // 6. Owner of the reward redeems it at Rs.0
    const redeemRes = await request(app)
      .post(`/api/public/sessions/${loyaltySessId}/orders`)
      .send({
        tableToken: table1Token,
        idempotencyKey: `redeem-${Date.now()}`,
        rewardId,
        items: [],
      });
    assert.equal(redeemRes.status, 201);
    assert.equal(redeemRes.body.order.subtotal, 0);
    assert.equal(redeemRes.body.order.items.length, 1);
    assert.equal(redeemRes.body.order.items[0].lineTotal, 0);
    assert.equal(redeemRes.body.order.items[0].unitPriceSnapshot, 0);
    assert.equal(redeemRes.body.loyalty.activeReward, null);
    assert.equal(redeemRes.body.loyalty.redeemedCount, 1);

    // 7. Staff CRM shows redeemed reward summary
    const crmRes = await request(app)
      .get("/api/manager/customers")
      .set("Authorization", `Bearer ${managerToken}`);
    assert.equal(crmRes.status, 200);
    const aarav = crmRes.body.customers.find((c: { customerKey: string }) => c.customerKey === customerKey);
    assert.ok(aarav);
    assert.equal(aarav.redeemedRewardsCount, 1);
  });

  it("Manager Scratch Cards: configure rules/prize pool, grant bonus card, void/redeem, and enforce RBAC", async () => {
    // Active Kitchen role cannot access scratch card admin endpoints (403)
    const activeChefEmail = `chef-sc-${Date.now()}@test.local`;
    await request(app)
      .post("/api/manager/staff")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        name: "Active Chef",
        email: activeChefEmail,
        password: "chefpass123",
        role: "KITCHEN",
      })
      .expect(201);
    const chefLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: activeChefEmail, password: "chefpass123" })
      .expect(200);

    const kdsAttempt = await request(app)
      .get("/api/manager/scratch-cards")
      .set("Authorization", `Bearer ${chefLogin.body.token}`);
    assert.equal(kdsAttempt.status, 403);

    // Update rules & prize pool
    const cfgRes = await request(app)
      .patch("/api/manager/scratch-cards/config")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        enabled: true,
        requiredCheckIns: 4,
        nextDayOnly: false,
        prizeItemIds: [firstMenuItemId],
      });
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.body.config.requiredCheckIns, 4);
    assert.equal(cfgRes.body.config.nextDayOnly, false);
    assert.deepEqual(cfgRes.body.config.prizeItemIds, [firstMenuItemId]);

    // Grant VIP bonus card
    const grantRes = await request(app)
      .post("/api/manager/scratch-cards/grant")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        phone: "9988776655",
        customerName: "VIP Meera",
        menuItemId: firstMenuItemId,
      });
    assert.equal(grantRes.status, 201);
    assert.equal(grantRes.body.reward.status, "SCRATCHED");
    assert.equal(grantRes.body.reward.wonMenuItemId, firstMenuItemId);

    const grantedId = grantRes.body.reward.id;

    // Dashboard lists the granted card & updated stats
    const listRes = await request(app)
      .get("/api/manager/scratch-cards")
      .set("Authorization", `Bearer ${managerToken}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.config.requiredCheckIns, 4);
    assert.ok(listRes.body.rewards.some((r: { id: string }) => r.id === grantedId));

    // Manager voids the granted card
    const voidRes = await request(app)
      .patch(`/api/manager/scratch-cards/${grantedId}`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ status: "CANCELLED" });
    assert.equal(voidRes.status, 200);
    assert.equal(voidRes.body.reward.status, "CANCELLED");
  });
});
