import fs from "node:fs";
import path from "node:path";

const dir = "traces";
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  const { trace } = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const calls = trace.filter((t: any) => t.kind === "tool_call");
  const results = trace.filter((t: any) => t.kind === "tool_result");
  const by: Record<string, number> = {};
  for (const c of calls) by[c.name] = (by[c.name] ?? 0) + 1;
  const str = (r: any) => (typeof r.content === "string" ? r.content : "");
  console.log(f, {
    traceEntries: trace.length,
    toolCalls: calls.length,
    byTool: by,
    errors: results.filter((r: any) => str(r).startsWith("ERROR")).length,
    notFoundPages: results.filter((r: any) => str(r).includes("Title: Not Found")).length,
  });
}