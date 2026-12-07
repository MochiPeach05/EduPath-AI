// A stand-in for Ollama during the end-to-end run: the real AI worker (apps/api/dist/ai-worker/cli.js) talks to it exactly
// as it talks to Ollama on the PC, so every AI feature goes through the real server, queue, worker and checks, while the
// answers come from here in milliseconds and cost nothing (no Gemma, no Cloudflare neurons, no data leaves the PC).
// - /api/chat: streams NDJSON. With a JSON schema (`format`) it answers a value built from the schema (enums, lengths,
//   ranges, required keys); without one it answers a short Vietnamese text, citing every numbered source of the prompt
//   ("[n] …") as Trợ lý AI asks. Thinking is streamed when the job asks for it.
// - /api/embed: deterministic bag-of-words vectors (768 numbers, 1024 for bge-m3), so similar texts stay close.
// - /api/version, /api/tags, /api/show: what the worker reads at start.
// Every request is appended to logs/fake-model.jsonl (kind of call, schema keys, sizes; never the prompt text).
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { LOG_DIR } from "./environment.js";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Schema = Record<string, any>;

const CHAT_MODEL = "gemma4:e4b";
const LOG_FILE = join(LOG_DIR, "fake-model.jsonl");

/** Sentences of the synthetic answers: plausible advice, never "đã đủ, không cần học gì". */
const SENTENCES = [
  "Kết quả hiện tại cho thấy bạn đã có nền tảng tương đối vững ở nội dung này.",
  "Bạn nên tiếp tục củng cố kỹ năng qua các học phần tiếp theo và một dự án nhỏ mỗi học kỳ.",
  "Hãy ưu tiên các học phần còn thiếu trong chương trình đào tạo trước khi đăng ký học phần tự chọn.",
  "Việc luyện tập đều đặn và tham khảo tài liệu chính thống sẽ giúp bạn tiến bộ nhanh hơn.",
  "Bạn có thể trao đổi thêm với cố vấn học tập để chọn thứ tự học phù hợp với mục tiêu nghề nghiệp.",
];
const text = (index: number, min = 0, max = 600): string => {
  let value = SENTENCES[index % SENTENCES.length]!;
  let next = index + 1;
  while (value.length < min) value += ` ${SENTENCES[next++ % SENTENCES.length]}`;
  if (value.length > max) value = value.slice(0, Math.max(1, max)).trimEnd();
  return value;
};

function resolveRef(schema: Schema, root: Schema): Schema {
  let current = schema;
  for (let depth = 0; current && typeof current.$ref === "string" && depth < 20; depth += 1) {
    const path = current.$ref.replace(/^#\//, "").split("/");
    current = path.reduce<any>((node, key) => node?.[key], root);
  }
  return current ?? {};
}

function patternValue(pattern: string, index: number): string | null {
  if (/\\d|\[0-9\]/.test(pattern) && /^\^?\[?0-9/.test(pattern)) return String(index + 1);
  return null;
}

/** A value of the schema: the first enum values, every property, lengths and ranges respected. */
function sample(schema: Schema, root: Schema, index = 0, key = ""): Json {
  schema = resolveRef(schema, root);
  if (schema.const !== undefined) return schema.const as Json;
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[index % schema.enum.length] as Json;
  for (const combinator of ["anyOf", "oneOf"]) {
    if (Array.isArray(schema[combinator])) {
      const options = (schema[combinator] as Schema[]).map((option) => resolveRef(option, root));
      return sample(options.find((option) => option.type !== "null") ?? options[0] ?? {}, root, index, key);
    }
  }
  if (Array.isArray(schema.allOf)) return sample(Object.assign({}, ...schema.allOf.map((part: Schema) => resolveRef(part, root))), root, index, key);
  const type = Array.isArray(schema.type) ? schema.type.find((name: string) => name !== "null") : schema.type
    ?? (schema.properties ? "object" : schema.items ? "array" : "string");
  switch (type) {
    case "object": {
      const value: Record<string, Json> = {};
      for (const [name, property] of Object.entries((schema.properties ?? {}) as Record<string, Schema>)) value[name] = sample(property, root, index, name);
      return value;
    }
    case "array": {
      const items = resolveRef(schema.items ?? {}, root);
      const choices = enumOf(items, root);
      const min = schema.minItems ?? 1;
      const max = schema.maxItems ?? Math.max(min, choices ? choices : 3);
      const count = Math.max(min, Math.min(max, choices ?? 3));
      const values: Json[] = [];
      for (let position = 0; position < count; position += 1) values.push(sample(items, root, position, key));
      if (schema.uniqueItems) return [...new Map(values.map((item) => [JSON.stringify(item), item])).values()];
      return values;
    }
    case "integer":
    case "number": {
      const min = schema.minimum ?? (schema.exclusiveMinimum !== undefined ? schema.exclusiveMinimum + 1 : 0);
      const max = schema.maximum ?? (schema.exclusiveMaximum !== undefined ? schema.exclusiveMaximum - 1 : Math.max(min, 100));
      const value = min + (max - min) * (0.55 + 0.1 * (index % 3));
      return type === "integer" ? Math.round(value) : Math.round(value * 100) / 100;
    }
    case "boolean":
      return index % 2 === 0;
    default: {
      if (schema.format === "date") return "2026-12-07";
      if (schema.format === "date-time") return "2026-12-07T08:00:00.000Z";
      if (typeof schema.pattern === "string") {
        const value = patternValue(schema.pattern, index);
        if (value) return value;
      }
      const min = schema.minLength ?? 0;
      const max = schema.maxLength ?? (/(title|name|label|heading|tieu_de|ten)/i.test(key) ? 80 : 600);
      if (/(title|name|label|heading)/i.test(key)) return text(index, min, max).split(/[.;,]/)[0]!.slice(0, max);
      return text(index, min, max);
    }
  }
}

/** How many distinct values an array item can take when it is (or is keyed by) an enum. */
function enumOf(items: Schema, root: Schema): number | null {
  if (Array.isArray(items.enum)) return items.enum.length;
  for (const property of Object.values((items.properties ?? {}) as Record<string, Schema>)) {
    const resolved = resolveRef(property, root);
    if (Array.isArray(resolved.enum) && resolved.enum.length > 1) return resolved.enum.length;
  }
  return null;
}

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

/** Deterministic unit vector of the words and word pairs of the text. */
export function embedText(value: string, dimensions: number): number[] {
  const vector = new Float64Array(dimensions);
  const words = fold(value).split(/[^a-z0-9]+/).filter((word) => word.length > 1);
  const features = [...words, ...words.slice(1).map((word, index) => `${words[index]} ${word}`)];
  for (const feature of features) {
    const digest = createHash("md5").update(feature).digest();
    vector[digest.readUInt32LE(0) % dimensions]! += digest[4]! & 1 ? 1 : -1;
  }
  if (!features.length) vector[0] = 1;
  const norm = Math.sqrt(vector.reduce((sum, item) => sum + item * item, 0)) || 1;
  return Array.from(vector, (item) => Math.round((item / norm) * 1e6) / 1e6);
}

function readBody(request: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (error) { reject(error); }
    });
    request.on("error", reject);
  });
}

function send(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const digestOf = (name: string) => `sha256:${createHash("sha256").update(`e2e-${name}`).digest("hex")}`;
const MODELS = [CHAT_MODEL, "embeddinggemma:latest", "bge-m3:latest"].map((name) => ({
  name, model: name, digest: digestOf(name), size: 1, modified_at: "2026-12-01T00:00:00Z",
  details: { family: name.startsWith("gemma") ? "gemma3" : "bert", parameter_size: "e2e", quantization_level: "e2e" },
}));

export interface FakeModel {
  url: string;
  close(): Promise<void>;
  calls(): Record<string, number>;
}

/** The answer of one chat call: JSON for a schema, else text (a short answer for the assistant). */
function answer(body: any): string {
  if (body.format && typeof body.format === "object") return JSON.stringify(sample(body.format as Schema, body.format as Schema));
  if (body.format === "json") return JSON.stringify({ answer: text(0) });
  const last = [...(body.messages ?? [])].reverse().find((message: any) => message?.role === "user");
  const question = typeof last?.content === "string" ? last.content : "";
  // A one-line rewrite request gets a one-line question back; any other call a short paragraph.
  if (question.length < 400 && /viết lại|rewrite|standalone|độc lập/i.test(JSON.stringify(body.messages?.[0] ?? ""))) return question.split("\n").pop() ?? question;
  // Trợ lý AI numbers the student's data as "[n] title" lines: the answer cites every one, as Gemma is asked to, so the
  // tests can read which data the server chose for the question (the message's sources).
  const sources = [...question.matchAll(/^\[(\d+)\] /gm)].map((match) => `[${match[1]}]`);
  if (sources.length) return `${text(0)} ${sources.join("")}\n\n${text(1)} ${text(3)}`;
  return `${text(0)} ${text(1)} ${text(3)}`;
}

export async function startFakeModel(port: number): Promise<FakeModel> {
  const counts: Record<string, number> = {};
  const count = (name: string) => { counts[name] = (counts[name] ?? 0) + 1; };
  const server: Server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (request.method === "GET" && url.pathname === "/api/version") { count("version"); return send(response, 200, { version: "0.12.6-e2e" }); }
      if (request.method === "GET" && url.pathname === "/api/tags") { count("tags"); return send(response, 200, { models: MODELS }); }
      if (request.method === "GET" && url.pathname === "/api/ps") return send(response, 200, { models: [] });
      if (request.method === "POST" && url.pathname === "/api/show") {
        count("show");
        return send(response, 200, { details: MODELS[0]!.details, model_info: { "gemma3.context_length": 131072 }, capabilities: ["completion", "thinking"] });
      }
      if (request.method === "POST" && url.pathname === "/api/embed") {
        const body = await readBody(request);
        const inputs: string[] = Array.isArray(body.input) ? body.input : [String(body.input ?? "")];
        const dimensions = /bge/i.test(String(body.model)) ? 1024 : 768;
        count("embed");
        appendFileSync(LOG_FILE, `${JSON.stringify({ at: new Date().toISOString(), call: "embed", model: body.model, inputs: inputs.length, dimensions })}\n`);
        return send(response, 200, { model: body.model, embeddings: inputs.map((input) => embedText(input, dimensions)), total_duration: 1_000_000 });
      }
      if (request.method === "POST" && (url.pathname === "/api/chat" || url.pathname === "/api/generate")) {
        const body = await readBody(request);
        count(url.pathname === "/api/chat" ? "chat" : "generate");
        const content = url.pathname === "/api/chat" ? answer(body) : "ok";
        const schemaKeys = body.format && typeof body.format === "object" ? Object.keys(body.format.properties ?? {}).slice(0, 12) : [];
        appendFileSync(LOG_FILE, `${JSON.stringify({ at: new Date().toISOString(), call: url.pathname.slice(5), think: body.think ?? null,
          schemaKeys, messages: Array.isArray(body.messages) ? body.messages.length : 0, answerChars: content.length })}\n`);
        const done = { done: true, done_reason: "stop", total_duration: 50_000_000, load_duration: 1_000_000, prompt_eval_count: 1200,
          prompt_eval_duration: 10_000_000, eval_count: Math.ceil(content.length / 4), eval_duration: 30_000_000 };
        if (body.stream === false) {
          return send(response, 200, { model: body.model ?? CHAT_MODEL, created_at: new Date().toISOString(),
            message: { role: "assistant", content }, ...done });
        }
        response.writeHead(200, { "content-type": "application/x-ndjson" });
        const line = (message: Record<string, string>) => response.write(`${JSON.stringify({ model: body.model ?? CHAT_MODEL,
          created_at: new Date().toISOString(), message: { role: "assistant", content: "", ...message }, done: false })}\n`);
        if (body.think === true) line({ thinking: "Đang đối chiếu dữ liệu thử nghiệm với yêu cầu của câu hỏi." });
        const pieces = Math.min(6, Math.max(1, Math.ceil(content.length / 200)));
        const size = Math.ceil(content.length / pieces);
        for (let start = 0; start < content.length; start += size) {
          line({ content: content.slice(start, start + size) });
          await new Promise((resolve) => setTimeout(resolve, 15));
        }
        response.end(`${JSON.stringify({ model: body.model ?? CHAT_MODEL, created_at: new Date().toISOString(),
          message: { role: "assistant", content: "" }, ...done })}\n`);
        return;
      }
      send(response, 404, { error: "not found" });
    } catch (error) {
      send(response, 500, { error: String((error as Error)?.message ?? error) });
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });
  return {
    url: `http://127.0.0.1:${port}`,
    calls: () => ({ ...counts }),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
