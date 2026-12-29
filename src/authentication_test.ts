import { assert, assertEquals, assertRejects, assertThrows } from "@std/assert";
import { createHash, X509Certificate } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  kernelDatabaseBackendSymbol,
  kernelInvokeSymbol,
  kernelSecretSymbol,
  type TokenClaims,
} from "@the8020/kernel";
import { hashPassword, verifyPassword } from "./password.ts";
import { fieldMetadata } from "/p/the8020/db/fields.ts";
import { username } from "../types/user.ts";
import { installContextProvider } from "../../kernel/defaults/config/runtime/deno/context/runtime.ts";
import type { ExecutionContext } from "@the8020/context";

const globals = globalThis as unknown as Record<symbol, unknown>;
globals[kernelDatabaseBackendSymbol] = "sqlite";
const users = await import("../mod.ts");
const admin = await import("./admin.ts");
const certificates = await import("./certificates.ts");
import {
  caCertificate,
  clientCertificate,
  expiredCertificate,
  futureCertificate,
  serverCertificate,
} from "./certificate_fixtures.ts";

Deno.test("certificate enrollment accepts one valid client X.509 certificate in PEM or DER", () => {
  const parsed = certificates.inspectCertificate(clientCertificate);
  assertEquals(
    certificates.inspectCertificate(
      new TextEncoder().encode(clientCertificate),
    ),
    parsed,
  );
  assertEquals(
    parsed,
    certificates.inspectCertificate(new X509Certificate(clientCertificate).raw),
  );
  assert(/^[a-f0-9]{64}$/.test(parsed.fingerprint));
  for (
    const invalid of [
      "",
      "invalid",
      clientCertificate + clientCertificate,
      clientCertificate + "-----BEGIN PRIVATE KEY-----",
      serverCertificate,
      expiredCertificate,
      futureCertificate,
      caCertificate,
      "a".repeat(65537),
    ]
  ) {
    assertThrows(() => certificates.inspectCertificate(invalid));
    assertThrows(() =>
      certificates.inspectCertificate(new TextEncoder().encode(invalid))
    );
  }
  const der = new X509Certificate(clientCertificate).raw;
  assertThrows(() =>
    certificates.inspectCertificate(new Uint8Array([...der, 0]))
  );
});

Deno.test("certificate validity counts whole remaining days with severity", () => {
  const now = new Date("2026-10-23T12:00:00Z");
  const at = (days: number) => new Date(now.getTime() + days * 86_400_000);
  const validity = (days: number) => {
    const result = certificates.certificateValidity(at(days), now);
    return [result.days, result.status, result.text, result.expired];
  };
  assertEquals(validity(45), [45, "ok", "Days until expiry: 45", false]);
  assertEquals(validity(30), [30, "ok", "Days until expiry: 30", false]);
  assertEquals(validity(29.5), [29, "warning", "Days until expiry: 29", false]);
  assertEquals(validity(10), [10, "warning", "Days until expiry: 10", false]);
  assertEquals(validity(9.9), [9, "danger", "Days until expiry: 9", false]);
  assertEquals(validity(1), [1, "danger", "Days until expiry: 1", false]);
  assertEquals(validity(0.5), [0, "danger", "Expires within a day", false]);
  assertEquals(validity(0), [0, "danger", "Expired", true]);
  assertEquals(validity(-3), [0, "danger", "Expired", true]);
});

Deno.test("password records bind exact usernames and reject obsolete or malformed records", async () => {
  let digestCalls = 0;
  globals[kernelInvokeSymbol] = (
    _operation: string,
    input: Record<string, unknown>,
  ) => {
    assertEquals(input.operation, "crypto.password.digest");
    digestCalls++;
    return Promise.resolve({
      success: true,
      result: {
        digest: fixtureDigest(input.input as Record<string, unknown>),
      },
    });
  };
  try {
    const password = "unicode-🔐\0exact";
    const hash = await hashPassword("alice", password);
    assertEquals(digestCalls, 1);
    assert(hash.startsWith("$8020-hmac-sha256$v=1$"));
    assert(await verifyPassword("alice", hash, password));
    assertEquals(digestCalls, 2);
    for (
      const bad of ["wrong", "", "x".repeat(1_048_577), "🔐".repeat(262145)]
    ) {
      assertEquals(await verifyPassword("alice", hash, bad), false);
    }
    assertEquals(digestCalls, 3);
    for (
      const record of [
        undefined,
        "",
        "malformed",
        "$argon2id$v=19$m=65536,t=3,p=1$old$hash",
        hash + "$extra",
        hash.replace("v=1", "v=2"),
      ]
    ) {
      assertEquals(await verifyPassword("alice", record, password), false);
    }
    assertEquals(digestCalls, 3);
    assertEquals(await verifyPassword("other", hash, password), false);
    assertEquals(await verifyPassword("Alice", hash, password), false);
    await assertRejects(() => hashPassword("Alice", password), TypeError);
    await assertRejects(() => hashPassword("alice", ""), TypeError);
    assert(hash !== await hashPassword("alice", password));
    assertEquals(digestCalls, 5);
    globals[kernelInvokeSymbol] = () =>
      Promise.resolve({ success: true, result: { digest: "AA==" } });
    await assertRejects(
      () => verifyPassword("alice", hash, password),
      Error,
      "invalid password digest",
    );
    globals[kernelInvokeSymbol] = () =>
      Promise.reject(new Error("digest unavailable"));
    await assertRejects(
      () => hashPassword("alice", password),
      Error,
      "digest unavailable",
    );
  } finally {
    delete globals[kernelInvokeSymbol];
  }
});

function fixtureDigest(input: Record<string, unknown>): string {
  return createHash("sha256").update(
    JSON.stringify([input.user_id, input.password, input.nonce]),
  ).digest("base64");
}

Deno.test("users own login, session eligibility, revocation, and stale-cookie logout", async () => {
  const database = new DatabaseSync(":memory:");
  let testUsername = "system";
  let beforeDigest: (() => void) | undefined;
  const restoreContext = installContextProvider(
    () => ({ username: testUsername, authenticated: true } as ExecutionContext),
  );
  database.exec(`CREATE TABLE the8020__users__users (
    username TEXT PRIMARY KEY, passwordHash TEXT NOT NULL, enabled INTEGER NOT NULL,
    authVersion INTEGER NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    fullName TEXT NOT NULL DEFAULT '', language TEXT,
    technical INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE the8020__system__settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, definitionHash TEXT NOT NULL, updatedAt TEXT NOT NULL);
    INSERT INTO the8020__system__settings VALUES ('system.profile', '{"id":"sys-aaaaaaaaaa","name":"Development","role":"development"}', 'the8020/system', '2026-01-01T00:00:00Z');
    CREATE TABLE the8020__users__sessions (sessionId TEXT PRIMARY KEY, username TEXT NOT NULL,
    authVersion INTEGER NOT NULL, createdAt TEXT NOT NULL, expiresAt TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'username', transport TEXT NOT NULL DEFAULT 'remote');
    CREATE TABLE the8020__users__certificates (
      fingerprint TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES the8020__users__users(username),
      label TEXT NOT NULL, subject TEXT NOT NULL, issuer TEXT NOT NULL,
      validFrom TEXT NOT NULL, expiresAt TEXT NOT NULL, createdAt TEXT NOT NULL);
    CREATE INDEX certificate_user ON the8020__users__certificates(username);`);
  const tokens = new Map<string, TokenClaims>();
  const deletedUsers: unknown[] = [];
  const createdUsers: unknown[] = [];
  let databaseCalls = 0;
  globals[kernelInvokeSymbol] = (
    operation: string,
    input: Record<string, unknown>,
  ) => {
    if (operation === "runtime.operation") {
      const data = input.input as Record<string, unknown>;
      if (input.operation === "event.emit" && data.name === "users.created") {
        createdUsers.push(data.data);
        return Promise.resolve({
          success: true,
          result: { id: "event", listeners: 1 },
        });
      }
      if (input.operation === "event.emit") {
        assertEquals(data.name, "users.deleted");
        assertEquals(
          database.prepare(
            "SELECT username FROM the8020__users__users WHERE username = ?",
          )
            .all("alice"),
          [],
        );
        assertEquals(
          database.prepare(
            "SELECT username FROM the8020__users__sessions WHERE username = ?",
          )
            .all("alice"),
          [],
        );
        deletedUsers.push(data.data);
        assertEquals(
          database.prepare(
            "SELECT fingerprint FROM the8020__users__certificates WHERE username = ?",
          ).all("alice"),
          [],
        );
        return Promise.resolve({
          success: true,
          result: { id: "event", listeners: 0 },
        });
      }
      if (input.operation === "crypto.password.digest") {
        beforeDigest?.();
        return Promise.resolve({
          success: true,
          result: { digest: fixtureDigest(data) },
        });
      }
      if (input.operation === "crypto.token.sign") {
        const token = `test-token-${tokens.size}`;
        tokens.set(token, structuredClone(data.claims as TokenClaims));
        return Promise.resolve({ success: true, result: { token } });
      }
      const claims = tokens.get(String(data.token));
      return Promise.resolve({
        success: true,
        result: claims !== undefined && Number(claims.exp) > Date.now() / 1000
          ? claims
          : null,
      });
    }
    if (operation.startsWith("database.transaction.")) {
      const action = operation.split(".").at(-1)!;
      database.exec(action === "begin" ? "BEGIN" : action.toUpperCase());
      return Promise.resolve({ transaction: "transaction" });
    }
    if (operation !== "database.execute") {
      throw new Error(`unexpected operation ${operation}`);
    }
    databaseCalls++;
    const parameters = (input.parameters as unknown[]).map((value) => {
      if (value !== null && typeof value === "object") {
        const tagged = value as { type: string; value: string | boolean };
        return tagged.type === "boolean" ? Number(tagged.value) : tagged.value;
      }
      return typeof value === "boolean" ? Number(value) : value;
    }) as Array<string | number | null>;
    const statement = database.prepare(String(input.statement));
    if (input.return_rows) {
      const rows = statement.all(...parameters);
      const columns = Object.keys(rows[0] ?? {});
      return Promise.resolve({
        columns,
        rows: rows.map((row) => columns.map((column) => row[column])),
      });
    }
    const result = statement.run(...parameters);
    return Promise.resolve({
      columns: [],
      rows: [],
      affected_rows: { type: "bigint", value: String(result.changes) },
      insert_id: { type: "bigint", value: String(result.lastInsertRowid) },
    });
  };
  const request = new Request("https://example.test/login", {
    headers: { cookie: "the8020_auth_sys-aaaaaaaaaa=stale" },
  });
  let hookPassword = "correct horse";
  let currentPassword: string | undefined;
  globals[kernelSecretSymbol] = (name: string) =>
    name === "current-password" ? currentPassword : hookPassword;
  const hook = async (
    input: Parameters<typeof users.authenticate>[1],
    expected: string | number,
  ) => {
    const result = await users.authenticate(request, input, {
      action: "reject",
      status: 401,
    });
    if (typeof expected === "string") {
      assertEquals(result, { userId: `user:${expected}`, username: expected });
    } else {
      assert(result instanceof Response);
      assertEquals(result.status, expected);
      assertEquals(result.headers.get("cache-control"), "no-store");
      assertEquals(
        result.headers.get("www-authenticate"),
        'Basic realm="80|20", charset="UTF-8"',
      );
    }
  };
  try {
    await admin.add("alice", "correct horse", " Alice Example ");
    await admin.add("passwordless");
    await hook({ method: "password", username: "alice" }, "alice");
    hookPassword = "wrong";
    await hook({ method: "password", username: "alice" }, 401);
    hookPassword = "correct horse";
    await hook({ method: "password", username: "passwordless" }, 401);
    assertEquals(
      database.prepare("SELECT count(*) AS n FROM the8020__users__sessions")
        .get()!.n,
      0,
    );
    const lookup = fieldMetadata(username)!.valueHelp!;
    const beforeLookup = databaseCalls;
    const query = { search: "", filters: {}, sort: null };
    const first = await lookup({ query, offset: 0, limit: 1 });
    assertEquals(first.rows, [{
      username: "alice",
      fullName: "Alice Example",
      enabled: true,
    }]);
    assertEquals([first.more, first.totalItems], [true, 2]);
    assertEquals(databaseCalls - beforeLookup, 2);
    const last = await lookup({ query, offset: 1, limit: 1 });
    assertEquals(last.rows, [{
      username: "passwordless",
      fullName: "",
      enabled: true,
    }]);
    assertEquals([last.more, last.totalItems], [false, 2]);
    const found = await lookup({
      query: { ...query, search: " EXAMPLE " },
      offset: 0,
      limit: 20,
    });
    assertEquals(found.rows, first.rows);
    assertEquals([found.more, found.totalItems], [false, 1]);
    assertEquals(await users.eligibleUser("passwordless"), undefined);
    testUsername = "passwordless";
    const enrolled = await certificates.addCertificate(
      "passwordless",
      "Service caller",
      clientCertificate,
    );
    assertEquals(
      (await certificates.listCertificates("passwordless"))[0]?.label,
      "Service caller",
    );
    // The fixture certificate expires at 2100-01-01T00:00:00Z.
    const nearest = await certificates.nearestCertificateExpiry(
      "passwordless",
      new Date("2099-12-25T12:00:00Z"),
    );
    assertEquals(
      [nearest?.label, nearest?.days, nearest?.status, nearest?.text],
      ["Service caller", 6, "danger", "Days until expiry: 6"],
    );
    assertEquals(
      await certificates.nearestCertificateExpiry(
        "passwordless",
        new Date("2100-01-01T00:00:00Z"),
      ),
      undefined,
    );
    await hook(
      { method: "certificate", fingerprint: enrolled.fingerprint },
      "passwordless",
    );
    const beforeCertificateLookup = databaseCalls;
    assertEquals(
      (await users.authenticateCertificate(enrolled.fingerprint))?.username,
      "passwordless",
    );
    assertEquals(databaseCalls - beforeCertificateLookup, 1);
    assertEquals(
      await users.authenticateCertificate("malformed"),
      undefined,
    );
    assertEquals(databaseCalls - beforeCertificateLookup, 1);
    await assertRejects(() =>
      certificates.addCertificate(
        "passwordless",
        "Duplicate",
        clientCertificate,
      )
    );
    await assertRejects(() =>
      certificates.addCertificate("alice", "Not my account", clientCertificate)
    );
    testUsername = "system";
    await assertRejects(() =>
      certificates.addCertificate("alice", "Already owned", clientCertificate)
    );
    await admin.disable("passwordless");
    await hook(
      { method: "certificate", fingerprint: enrolled.fingerprint },
      401,
    );
    assertEquals(
      await users.authenticateCertificate(enrolled.fingerprint),
      undefined,
    );
    await admin.enable("passwordless");
    assertEquals(
      (await users.authenticateCertificate(enrolled.fingerprint))?.username,
      "passwordless",
    );
    database.prepare(
      "UPDATE the8020__users__certificates SET expiresAt = ? WHERE fingerprint = ?",
    ).run("2000-01-01T00:00:00.000Z", enrolled.fingerprint);
    assertEquals(
      await users.authenticateCertificate(enrolled.fingerprint),
      undefined,
    );
    await certificates.removeCertificate("alice", enrolled.fingerprint);
    assertEquals(
      (await certificates.listCertificates("passwordless")).length,
      1,
    );
    await certificates.removeCertificate("passwordless", enrolled.fingerprint);
    await hook(
      { method: "certificate", fingerprint: enrolled.fingerprint },
      401,
    );
    assertEquals(
      await users.authenticateCertificate(enrolled.fingerprint),
      undefined,
    );
    await certificates.addCertificate(
      "alice",
      "Service caller",
      clientCertificate,
    );
    assertEquals(await users.authenticatePassword("alice", "wrong"), undefined);
    const result = await users.login(request, {
      username: "alice",
      password: "correct horse",
    });
    assert(
      result.authenticated && result.token !== undefined &&
        result.setCookie !== undefined,
    );
    assert(result.setCookie.includes("Path=/; HttpOnly; SameSite=Lax"));
    assert(result.setCookie.includes("; Secure"));
    assert(result.setCookie.startsWith("the8020_auth_sys-aaaaaaaaaa="));
    // Technical accounts authenticate services but never the user interface.
    await admin.add("monitor", "service pass", "", true);
    assertEquals(
      await users.login(request, {
        username: "monitor",
        password: "service pass",
      }),
      { authenticated: false, technical: true },
    );
    assertEquals(
      (await users.authenticatePassword("monitor", "service pass"))?.username,
      "monitor",
    );
    assertEquals(
      [
        await users.interfaceUser("monitor"),
        await users.interfaceUser("alice"),
        await users.interfaceUser("nobody"),
      ],
      [false, true, false],
    );
    await admin.setTechnical("monitor", false);
    assert(
      (await users.login(request, {
        username: "monitor",
        password: "service pass",
      })).authenticated,
    );
    assertEquals(
      (await admin.user("monitor")).active_authentication_session_count,
      1,
    );
    // Marking an account technical ends its sign-ins.
    const technical = await admin.setTechnical("monitor", true);
    assertEquals(
      [
        technical.user.technical,
        technical.user.active_authentication_session_count,
      ],
      [true, 0],
    );
    assertEquals(
      await users.requestToken(
        new Request(request.url, {
          headers: {
            cookie:
              `the8020_auth_sys-bbbbbbbbbb=other; the8020_auth_sys-aaaaaaaaaa=${result.token}`,
          },
        }),
      ),
      result.token,
    );
    const foreign = new Request(request.url, {
      headers: { cookie: "the8020_auth_sys-bbbbbbbbbb=other" },
    });
    assertEquals(await users.requestToken(foreign), "");
    assert(
      (await users.clearCookie(foreign)).startsWith(
        "the8020_auth_sys-aaaaaaaaaa=;",
      ),
    );
    const claims = tokens.get(result.token)!;
    const beforeInvalidClaims = databaseCalls;
    for (
      const sid of [undefined, null, "", "x".repeat(129), 12, { new: "format" }]
    ) {
      assertEquals(await users.validateSession({ ...claims, sid }), undefined);
    }
    for (
      const ver of [
        undefined,
        null,
        "1",
        0,
        -1,
        1.5,
        Number.MAX_SAFE_INTEGER + 1,
      ]
    ) {
      assertEquals(await users.validateSession({ ...claims, ver }), undefined);
    }
    assertEquals(databaseCalls, beforeInvalidClaims);
    const account = await admin.user("alice");
    assertEquals(account.full_name, "Alice Example");
    assertEquals(account.active_authentication_session_count, 1);
    assertEquals(Object.hasOwn(account, "passwordHash"), false);
    const updated = await admin.updateDetails("alice", {
      fullName: " Alice Updated ",
    });
    assertEquals(updated.user.full_name, "Alice Updated");
    const { preferredLanguage } = await import("../language.ts");
    assertEquals(await preferredLanguage("alice"), null);
    await admin.updateDetails("alice", {
      fullName: "Alice Updated",
      language: "en",
    });
    assertEquals(await preferredLanguage("alice"), "en");
    await admin.updateDetails("alice", { fullName: "Alice Updated" });
    assertEquals(await preferredLanguage("alice"), "en");
    await assertRejects(() =>
      admin.updateDetails("alice", {
        fullName: "Alice Updated",
        language: "eo",
      })
    );
    await admin.updateDetails("alice", {
      fullName: "Alice Updated",
      language: null,
    });
    assertEquals(await preferredLanguage("alice"), null);
    assertEquals(await preferredLanguage("public-principal"), null);

    assertEquals(updated.user.auth_version, account.auth_version);
    assertEquals(updated.user.active_authentication_session_count, 1);
    assertEquals((await users.validateSession(claims))?.username, "alice");
    assertEquals(
      (await admin.list()).users.find((user) => user.username === "alice")
        ?.full_name,
      "Alice Updated",
    );
    await assertRejects(() =>
      admin.updateDetails("alice", { fullName: "x".repeat(201) })
    );
    await assertRejects(() =>
      admin.updateDetails("missing", { fullName: "Missing" })
    );
    assertEquals((await admin.user("alice")).full_name, "Alice Updated");
    const beforeSessionLookup = databaseCalls;
    assertEquals(
      (await admin.listSessions("alice")).authentication_sessions.length,
      1,
    );
    assertEquals(databaseCalls - beforeSessionLookup, 2);
    assertEquals(
      (await admin.listSessions("passwordless")).authentication_sessions,
      [],
    );
    assertEquals(claims.sub, "user:alice");
    assertEquals(claims.iss, "the8020");
    assertEquals(claims.aud, "the8020");
    assertEquals(Number(claims.exp) - Number(claims.iat), 12 * 60 * 60);
    assertEquals((await users.validateSession(claims))?.username, "alice");
    await admin.revokeSession(String(claims.sid));
    assertEquals(await users.validateSession(claims), undefined);

    testUsername = "alice";
    try {
      const allowance = await users.issueAllowance();
      const tokenClaims = tokens.get(allowance.token)!;
      assertEquals(tokenClaims.transport, "local");
      assertEquals(
        (await users.validateSession(tokenClaims))?.username,
        "alice",
      );
      assertEquals(
        await users.validateSession({ ...tokenClaims, transport: "remote" }),
        undefined,
      );
      const signIn = (await admin.listSessions("alice")).authentication_sessions
        .find((session) => session.session_id === tokenClaims.sid)!;
      assertEquals([signIn.type, signIn.transport, signIn.valid], [
        "token",
        "local",
        true,
      ]);
      await admin.revokeSession(String(tokenClaims.sid));
      assertEquals(await users.validateSession(tokenClaims), undefined);
    } finally {
      testUsername = "system";
    }

    const second = await users.login(request, {
      username: "alice",
      password: "correct horse",
    });
    const secondClaims = tokens.get(second.token!)!;
    await hook({ method: "token", claims: secondClaims }, "alice");
    await admin.disable("alice");
    const disabled = await lookup({
      query: { ...query, search: "alice" },
      offset: 0,
      limit: 20,
    });
    assertEquals(disabled.rows, [{
      username: "alice",
      fullName: "Alice Updated",
      enabled: false,
    }]);
    assertEquals([disabled.more, disabled.totalItems], [false, 1]);
    assertEquals(await users.validateSession(secondClaims), undefined);
    assertEquals(await users.eligibleUser("alice"), undefined);
    assertEquals(
      (await users.authenticate(request, {
        method: "token",
        claims: secondClaims,
      }, {
        action: "redirect",
        status: 303,
        redirect_url: "/login",
      }) as Response).headers.get("location"),
      "/login",
    );
    await admin.enable("alice");
    assertEquals(await users.validateSession(secondClaims), undefined);

    const beforeReset = await users.login(request, {
      username: "alice",
      password: "correct horse",
    });
    testUsername = "alice";
    const setPassword =
      (await import("../programs/set-password/program.ts")).default;
    hookPassword = "updated password";
    await assertRejects(
      () => setPassword("alice", "correct horse"),
      Error,
      "Incorrect current password.",
    );
    currentPassword = "wrong";
    await assertRejects(
      () => setPassword("alice"),
      Error,
      "Incorrect current password.",
    );
    assertEquals(
      (await users.validateSession(tokens.get(beforeReset.token!)!))?.username,
      "alice",
    );
    // A competing verifier write after the read must invalidate this attempt.
    const replacement = await hashPassword("alice", "correct horse");
    beforeDigest = () => {
      beforeDigest = undefined;
      database.prepare(
        "UPDATE the8020__users__users SET passwordHash = ? WHERE username = 'alice'",
      ).run(replacement);
    };
    currentPassword = "correct horse";
    await assertRejects(
      () => setPassword("alice"),
      Error,
      "Incorrect current password.",
    );
    assertEquals(
      (await users.validateSession(tokens.get(beforeReset.token!)!))?.username,
      "alice",
    );
    await setPassword("alice");
    currentPassword = undefined;
    await assertRejects(
      () => admin.setPassword("alice", "ignored", "correct horse"),
      Error,
      "Incorrect current password.",
    );
    testUsername = "system";
    assertEquals(
      await users.validateSession(tokens.get(beforeReset.token!)!),
      undefined,
    );
    assertEquals(
      await users.authenticatePassword("alice", "correct horse"),
      undefined,
    );
    assertEquals(
      (await users.authenticatePassword("alice", "updated password"))?.username,
      "alice",
    );

    const expired = await users.login(request, {
      username: "alice",
      password: "updated password",
    });
    database.exec(
      "UPDATE the8020__users__sessions SET expiresAt = '2000-01-01T00:00:00Z' WHERE username = 'alice'",
    );
    assertEquals(
      await users.validateSession(tokens.get(expired.token!)!),
      undefined,
    );
    const third = await users.login(request, {
      username: "alice",
      password: "updated password",
    });
    const { default: cleanup } = await import(
      "../programs/sessions-cleanup/program.ts"
    );
    assertEquals(await cleanup(), { removed_count: 1 });
    assertEquals(await cleanup(), { removed_count: 0 });
    assert(await users.validateSession(tokens.get(third.token!)!));
    const validRequest = new Request(request.url, {
      headers: { cookie: `the8020_auth_sys-aaaaaaaaaa=${third.token}` },
    });
    const logout = await users.logout(validRequest);
    assertEquals(logout.status, 204);
    assertEquals(
      await users.validateSession(tokens.get(third.token!)!),
      undefined,
    );
    for (const token of ["", "invalid", "expired"]) {
      tokens.set("expired", { ...claims, exp: 1 });
      const before = databaseCalls;
      const response = await users.logout(
        new Request(request.url, {
          headers: { cookie: `the8020_auth_sys-aaaaaaaaaa=${token}` },
        }),
      );
      assertEquals(response.status, 204);
      assertEquals(databaseCalls, before + 2);
      assert(response.headers.get("set-cookie")!.includes("Max-Age=0"));
      assert(
        response.headers.get("set-cookie")!.includes(
          "Path=/; HttpOnly; SameSite=Lax",
        ),
      );
    }
    // No auth tables exist in this fixture: deletion must remain users-owned.
    await users.login(request, {
      username: "alice",
      password: "updated password",
    });
    assertEquals(
      (await admin.listSessions("alice")).authentication_sessions.length,
      1,
    );
    await admin.remove("alice");
    assertEquals(
      await users.authenticateCertificate(enrolled.fingerprint),
      undefined,
    );
    assertEquals(deletedUsers, [{ username: "alice" }]);
    // Every account creation was announced for listeners such as auth.
    assert(
      createdUsers.some((item) =>
        (item as { username: string }).username === "alice"
      ),
    );
    await assertRejects(() => admin.remove("alice"));
    assertEquals(deletedUsers.length, 1);
    testUsername = "system";
    await admin.add("recovery", "before-reset");
    await admin.add("resetother", "before-reset");
    const beforeRecoveryReset = await users.login(request, {
      username: "recovery",
      password: "before-reset",
    });
    const recoveryClaims = tokens.get(beforeRecoveryReset.token!)!;
    const resetCommand =
      (await import("../programs/reset-passwords/program.ts")).default;
    hookPassword = "recovered-password";
    await assertRejects(() =>
      Promise.resolve().then(() => resetCommand("recovery"))
    );
    await assertRejects(() =>
      admin.resetPasswords("missing", "recovered-password")
    );
    assert(
      (await users.login(request, {
        username: "resetother",
        password: "before-reset",
      })).authenticated,
    );
    await resetCommand("recovery", "--confirm");
    assertEquals(await users.validateSession(recoveryClaims), undefined);
    assertEquals(
      await users.authenticatePassword("resetother", "before-reset"),
      undefined,
    );
    assertEquals(
      (await users.authenticatePassword("recovery", "recovered-password"))
        ?.username,
      "recovery",
    );
    assertEquals(
      await users.authenticatePassword("recovery", "before-reset"),
      undefined,
    );
    // A repeated CBus request is another explicit reset and preserves recovery access.
    await resetCommand("recovery", "--confirm");
    assertEquals(
      (await users.authenticatePassword("recovery", "recovered-password"))
        ?.username,
      "recovery",
    );
    assertEquals(
      database.prepare("SELECT count(*) AS n FROM the8020__users__sessions")
        .get()!.n,
      0,
    );
    database.exec("DROP TABLE the8020__users__sessions");
    hookPassword = "uncommitted-recovery-password";
    await assertRejects(() => resetCommand("recovery", "--confirm"));
    assertEquals(
      (await users.authenticatePassword("recovery", "recovered-password"))
        ?.username,
      "recovery",
    );
    const failedLogout = await users.logout(validRequest);
    assertEquals(failedLogout.status, 503);
    assert(failedLogout.headers.get("set-cookie")!.includes("Max-Age=0"));
    const explicit = new Request(request.url, {
      headers: {
        "the8020-authorization": "bad",
        cookie: `the8020_auth_sys-aaaaaaaaaa=${third.token}`,
      },
    });
    assertEquals(await users.requestToken(explicit), "");
    assertEquals(
      await users.requestToken(
        new Request(request.url, {
          headers: {
            "the8020-authorization": "Bearer header",
            cookie: "the8020_auth_sys-aaaaaaaaaa=cookie",
          },
        }),
      ),
      "header",
    );
  } finally {
    restoreContext();
    delete globals[kernelInvokeSymbol];
    delete globals[kernelSecretSymbol];
    database.close();
  }
});
