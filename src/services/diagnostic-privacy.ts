import { createHash } from "node:crypto";

const OMITTED = "[redacted]";
function secretValues(): string[] {
  return Object.entries(process.env).filter(([key,value])=>/token|secret|password|cookie|session|database_url|dsn|api_?key|private_?key|connection_?string/i.test(key) && value && value.length>=6)
    .map(([,value])=>value!);
}

/** Redact before truncation. No network/file reads; attachment contents are never inspected. */
export function redactDiagnosticText(input: unknown, limit=2000, secrets: readonly string[]=secretValues()): string {
  let text=typeof input==="string" ? input.slice(0,65536) : "[non-text diagnostic omitted]";
  for(const value of [...secrets].filter(v=>v.length>=6).sort((a,b)=>b.length-a.length)) {
    for(const encoded of [value,encodeURIComponent(value),JSON.stringify(value).slice(1,-1)]) text=text.split(encoded).join(OMITTED);
  }
  text=text.replace(/-----BEGIN [^-\r\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\r\n]*PRIVATE KEY-----|$)/gi,OMITTED)
    .replace(/\b(?:authorization|proxy-authorization|cookie|set-cookie)\s*[:=][^\r\n]*/gi,`credential: ${OMITTED}`)
    .replace(/\b(?:bearer|basic)\s+[A-Za-z0-9+/_.=-]+/gi,`credential: ${OMITTED}`)
    .replace(/\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s<>"']+/gi,"[URL removed]")
    .replace(/\b[a-z][a-z0-9+.-]{1,20}%3a%2f%2f[^\s<>"']+/gi,"[URL removed]")
    .replace(/\b(?:token|access[_-]?token|refresh[_-]?token|id[_-]?token|session(?:[_-]?id)?|api[_-]?key|client[_-]?secret|password|passwd|secret|credential|pairing[_-]?code)\b["']?\s*[:=]\s*(?:"[^"\r\n]*(?:"|$)|'[^'\r\n]*(?:'|$)|[^\s,;&}\r\n]+)/gi,`credential=${OMITTED}`)
    .replace(/\b(?:mfa\.[\w-]{20,}|[\w-]{20,}\.[\w-]{6}\.[\w-]{20,}|(?:gh[pousr]_|github_pat_|sk-)[\w-]{16,}|eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+)\b/g,OMITTED)
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,"[identifier removed]")
    .replace(/(?:[A-Za-z]:\\|\\\\)[^\r\n<>"']+/g,"[local path removed]")
    .replace(/\/(?:home|Users|root|tmp|var)\/[^\s<>"']+/g,"[local path removed]")
    .replace(/\b(?:request[_-]?body|response[_-]?body|payload|body|content|private[_-]?chat|transcript|savedvariables)\b["']?\s*[:=][\s\S]*/gi,"[payload removed]")
    .replace(/data:[^\s]+/gi,"[embedded file removed]")
    .replace(/<@!?\d+>|<@&\d+>|@everyone|@here/g,"[mention removed]");
  return text.slice(0,Math.max(0,Math.min(limit,65536)));
}

/**
 * For a Discord "invalid form body" (50035): which request and which fields were refused, with error codes only. Field
 * paths and codes such as BASE_TYPE_MAX_LENGTH are structure, never content, so they are safe to keep. Ids are dropped.
 */
export function discordRequestShape(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const value = error as { code?: unknown; method?: unknown; url?: unknown; rawError?: { errors?: unknown } };
  if (value.code !== 50035) return "";
  const route = typeof value.url === "string" ? value.url.replace(/^https?:\/\/[^/]+/, "").replace(/\/api\/v\d+/, "").replace(/\d{17,20}/g, ":id").replace(/\/callback.*$/, "/callback").replace(/\/webhooks\/:id\/[^/?]+/, "/webhooks/:id/:token") : "";
  const fields: string[] = [];
  const walk = (node: unknown, path: string, depth: number): void => {
    if (!node || typeof node !== "object" || fields.length >= 6 || depth > 8) return;
    const record = node as Record<string, unknown>;
    if (Array.isArray(record["_errors"]) && record["_errors"].length) {
      const codes = record["_errors"].map((entry) => (entry && typeof entry === "object" && typeof (entry as { code?: unknown }).code === "string" ? (entry as { code: string }).code : "")).filter((code) => /^[A-Z_0-9]{3,60}$/.test(code));
      fields.push(`${path || "body"}:${codes.join("|") || "invalid"}`);
    }
    for (const [key, child] of Object.entries(record)) if (key !== "_errors" && /^[A-Za-z0-9_]{1,40}$/.test(key)) walk(child, path ? `${path}.${key}` : key, depth + 1);
  };
  walk(value.rawError?.errors, "", 0);
  return ` [${typeof value.method === "string" && /^[A-Z]{3,7}$/.test(value.method) ? value.method : "?"} ${route.slice(0, 80)}; ${fields.join(", ") || "no field detail"}]`;
}

/**
 * The database was unreachable or its pool was full: node-postgres throws a plain Error ("timeout exceeded when trying to
 * connect", "Connection terminated unexpectedly") that carries no code and, once the message is dropped, shares the one
 * Prisma stack in every job. One bad minute then filed a separate report per job (19-20 Nov 2026, ~40 kinds). Matching
 * is on the message text only; nothing of it is stored.
 */
export function isDatabaseUnavailable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (typeof code === "string" && /^(?:P1001|P1002|P1008|P1017|P2024|ECONNRESET|ECONNREFUSED|ETIMEDOUT|57P0[1-3])$/.test(code)) return true;
  return typeof message === "string" && /timeout exceeded when trying to connect|Connection terminated|Client has encountered a connection error|server closed the connection|Can't reach database server|Timed out fetching a new connection|Unable to start a transaction in the given time|terminating connection/i.test(message);
}

/** Automatic failures never retain arbitrary exception messages, request bodies
 * or serialized objects. Class/code and basename+line frames identify the fault. */
export function automaticDiagnostic(error: unknown): {message:string;stack:string|null} {
  const value=error instanceof Error ? error : null;
  const name=value && /^[A-Za-z][A-Za-z0-9]{0,39}(?:Error|Exception)$|^Error$/.test(value.name) ? value.name : "UnknownError";
  const rawCode=value && "code" in value ? String(value.code) : "";
  const code=/^(?:P\d{4}|E[A-Z]{2,25}|\d{1,6})$/.test(rawCode) ? ` code=${rawCode}` : "";
  const frames=(value?.stack??"").split("\n").slice(1).flatMap(line=>{
    const match=/([A-Za-z0-9_.-]+\.(?:[cm]?[jt]s)):(\d+):(\d+)\)?$/.exec(line.trim());
    return match ? [`${match[1]}:${match[2]}:${match[3]}`] : [];
  }).slice(0,12);
  const stack=frames.length ? redactDiagnosticText(frames.join("\n"),2000) : null;
  const fingerprint=createHash("sha256").update(`${name}${code}\n${stack??"no-frame"}`).digest("hex").slice(0,12);
  return {message:`${name}${code} [error:${fingerprint}]${discordRequestShape(error)}`,stack};
}

/** A member's /report bug screenshot: a Discord-hosted attachment link, or null. Never downloaded or inspected. */
export function discordAttachmentUrl(value: unknown): string | null {
  if(typeof value!=="string" || value.length>500) return null;
  try {
    const url=new URL(value);
    return url.protocol==="https:" && ["cdn.discordapp.com","media.discordapp.net"].includes(url.hostname)
      && /^\/(?:ephemeral-)?attachments\//.test(url.pathname) ? url.toString() : null;
  } catch { return null; }
}

export function approvedDiagnosticFields(value: unknown): Record<string,string|number> {
  if(!value || typeof value!=="object") return {};
  const input=value as Record<string,unknown>, result:Record<string,string|number>={};
  for(const name of ["addonVersion","companionVersion"] as const) if(typeof input[name]==="string" && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(input[name])) result[name]=input[name];
  for(const name of ["build","interface","routeId","encounterId"] as const) if(Number.isInteger(input[name]) && Number(input[name])>0 && Number(input[name])<10_000_000) result[name]=Number(input[name]);
  if(input["edition"]==="forever") result["edition"]="forever";
  if(["ENCOUNTER_START","ENCOUNTER_END","BOSS_KILL","PLAYER_ENTERING_WORLD","RELOAD_GAP","RESET_REQUESTED","RESET_OBSERVED","UNKNOWN"].includes(String(input["event"]))) result["event"]=String(input["event"]);
  if(["native","unavailable","restricted","unknown"].includes(String(input["capability"]))) result["capability"]=String(input["capability"]);
  if(["NATIVE_EVENT_UNAVAILABLE","PARTIAL_RUN","UNKNOWN_PRESENCE","RELOAD_GAP","ROLE_MIXED","UPLOAD_REJECTED","UNKNOWN"].includes(String(input["reason"]))) result["reason"]=String(input["reason"]);
  return result;
}

/** A text passed to console.error/warn: readable, on one line, with secrets and anything token-shaped removed. */
export function redactLogText(input: string, secrets?: readonly string[]): string {
  // Prisma errors echo the whole query, with member data, after "invocation": keep none of it.
  const query=input.replace(/(Invalid [^\r\n]{0,80}invocation)[\s\S]*/i,"$1 [payload removed]");
  return redactDiagnosticText(query,65536,secrets)
    .replace(/Expo(?:nent)?PushToken\[[^\]\r\n]*\]?/g,OMITTED)
    .replace(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g,"[email removed]")
    // Credentials, keys and hashes: 32 or more characters mixing letters and digits. Discord ids (digits only) stay.
    .replace(/(?<![A-Za-z0-9_-])(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}/g,OMITTED)
    .replace(/\s*[\r\n]+\s*/g," ")
    .slice(0,500);
}

export function installDiagnosticConsole(target:Pick<Console,"error"|"warn">=console): ()=>void {
  const original={error:target.error,warn:target.warn};
  for(const method of ["error","warn"] as const) target[method]=(...args:unknown[])=>original[method].call(target,...args.map(arg=>
    arg instanceof Error ? automaticDiagnostic(arg) : typeof arg==="string" ? redactLogText(arg) : typeof arg==="number" || typeof arg==="boolean" ? arg : "[value omitted]"));
  return ()=>{target.error=original.error;target.warn=original.warn;};
}
