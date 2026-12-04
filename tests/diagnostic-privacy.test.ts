import { describe, expect, it, vi } from "vitest";
import { approvedDiagnosticFields, automaticDiagnostic, installDiagnosticConsole, redactDiagnosticText, redactLogText } from "../src/services/diagnostic-privacy.js";

describe("diagnostic privacy", () => {
  it("removes configured secrets even without a credential label", () => {
    vi.stubEnv("DIAGNOSTIC_TEST_TOKEN","not-labelled-sensitive-value");
    try { expect(redactDiagnosticText("Failure not-labelled-sensitive-value")).toBe("Failure [redacted]"); }
    finally { vi.unstubAllEnvs(); }
  });
  it("redacts credentials, encoded secrets, URLs, paths and payloads before truncation", () => {
    const secret="a/private&token=secret123";
    const input=[secret,encodeURIComponent(secret),"Authorization: Bearer abc123", "Cookie: session=abcdef",
      '"access_token":"unknown-value"', "password='private words'", "sessionId=session-private",
      "https://host.invalid/private?signature=secret", "postgresql://user:pass@host/db", "https%3A%2F%2Fhost.invalid%2Fprivate",
      "C:\\Users\\PrivateName\\secret.log", "/home/private/.config", "@everyone <@123456789012345678>",
      "-----BEGIN PRIVATE KEY-----\nprivate-pem\n-----END PRIVATE KEY-----", 'payload={"private chat":"not-for-logs"}'].join("\n");
    const redacted=redactDiagnosticText(input,10000,[secret]);
    for(const denied of [secret,"unknown-value","private words","session-private","host.invalid","PrivateName","private-pem","not-for-logs","@everyone"]) expect(redacted).not.toContain(denied);
    expect(redactDiagnosticText(`token=${"x".repeat(10000)}`,50,[])).toBe("credential=[redacted]");
    expect(redactDiagnosticText({private:"payload"})).toBe("[non-text diagnostic omitted]");
  });
  it("automatic diagnostics keep class, approved code and basename frames, never exception text or objects", () => {
    const error=Object.assign(new TypeError("private chat and token=SECRET"),{code:"P2002",request:{token:"SECRET"}});
    error.stack="TypeError: private chat\n    at handler (C:\\Users\\private\\app.ts:42:3)\n    at http (https://host.invalid/app.js?token=SECRET:1:2)";
    const detail=automaticDiagnostic(error);
    expect(detail.message).toMatch(/^TypeError code=P2002 \[error:[a-f0-9]{12}\]$/);
    expect(detail.stack).toBe("app.ts:42:3");
    expect(JSON.stringify(detail)).not.toMatch(/private|SECRET|host.invalid/);
    expect(automaticDiagnostic({token:"SECRET"}).message).toMatch(/^UnknownError/);
  });
  it("only allows bounded edition/build/capability identifiers", () => {
    expect(approvedDiagnosticFields({edition:"forever",build:70532,interface:16001,routeId:3065,encounterId:3496,
      addonVersion:"7.5.1",event:"BOSS_KILL",capability:"native",chat:"private",token:"secret",sessionId:"123",url:"https://secret"}))
      .toEqual({addonVersion:"7.5.1",build:70532,interface:16001,routeId:3065,encounterId:3496,edition:"forever",event:"BOSS_KILL",capability:"native"});
    expect(approvedDiagnosticFields({build:Infinity,edition:"secret",event:"private chat",addonVersion:"token=secret"})).toEqual({});
  });
  it("console errors and warnings keep readable text and numbers, never secrets, objects or exception messages", () => {
    const error=vi.fn(),warn=vi.fn(),target={error,warn};
    const restore=installDiagnosticConsole(target);
    target.error("Mobile alerts paused: apply database migrations",{secret:"private object"},new Error("private exception"),3);
    target.warn("https://secret.invalid");
    expect(JSON.stringify([error.mock.calls,warn.mock.calls])).not.toMatch(/private object|private exception|secret.invalid/);
    expect(error.mock.calls[0]![0]).toBe("Mobile alerts paused: apply database migrations");
    expect(error.mock.calls[0]![1]).toBe("[value omitted]");
    expect(error.mock.calls[0]![3]).toBe(3);
    restore();expect(target.error).toBe(error);
  });
});

describe("log text", () => {
  it("removes tokens, push tokens, emails and echoed queries, and keeps ids and the reason on one line", () => {
    const credential="Ab3_".repeat(11);
    const line=redactLogText(`Upload failed for guild 123456789012345678\nkey ${credential} ExponentPushToken[abc123] someone@example.com password=hunter22`,[]);
    expect(line).toContain("Upload failed for guild 123456789012345678");
    expect(line).not.toMatch(/Ab3_|abc123|example\.com|hunter22|\n/);
    expect(redactLogText("Relayed runs failed: Invalid `prisma.dungeonRun.create()` invocation:\n{ data: { name: \"PrivateName\" } }",[])).toBe("Relayed runs failed: Invalid `prisma.dungeonRun.create()` invocation [payload removed]");
    expect(redactLogText("x ".repeat(2000),[]).length).toBe(500);
  });
});

describe("Discord invalid form body diagnostics", () => {
  it("keeps the refused field paths and codes, never content or ids", () => {
    const error = Object.assign(new Error("Invalid Form Body\ndata.embeds[0].fields[1].value[BASE_TYPE_MAX_LENGTH]: secret chat text"), {
      code: 50035, method: "PATCH", url: "https://discord.com/api/v10/webhooks/123456789012345678/tokenSECRET/messages/@original",
      rawError: { errors: { data: { embeds: { 0: { fields: { 1: { value: { _errors: [{ code: "BASE_TYPE_MAX_LENGTH", message: "secret chat text" }] } } } } } } } }
    });
    const message = automaticDiagnostic(error).message;
    expect(message).toMatch(/^Error code=50035 \[error:[a-f0-9]{12}\] \[PATCH .*data\.embeds\.0\.fields\.1\.value:BASE_TYPE_MAX_LENGTH\]$/);
    expect(message).not.toMatch(/secret|SECRET|123456789012345678/);
  });
});

describe("isDatabaseUnavailable", () => {
  it("recognises pool and connection failures, not ordinary bugs", async () => {
    const { isDatabaseUnavailable } = await import("../src/services/diagnostic-privacy.js");
    expect(isDatabaseUnavailable(new Error("timeout exceeded when trying to connect"))).toBe(true);
    expect(isDatabaseUnavailable(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(isDatabaseUnavailable(Object.assign(new Error("x"), { code: "P2024" }))).toBe(true);
    expect(isDatabaseUnavailable(Object.assign(new Error("Unable to start a transaction in the given time."), { code: "P2028" }))).toBe(true);
    expect(isDatabaseUnavailable(new TypeError("Cannot read properties of undefined"))).toBe(false);
    expect(isDatabaseUnavailable(Object.assign(new Error("expired"), { code: "P2028" }))).toBe(false);
    expect(isDatabaseUnavailable(null)).toBe(false);
  });
});
