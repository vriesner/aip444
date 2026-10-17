// test-tool.ts
// AIP444 - Lab 05
// Test the readGitHubFiles function from tools.ts.

import { readGitHubFiles } from "./tools.js";

async function main(): Promise<void> {
  const result = await readGitHubFiles({
    files: [
      {
        owner: "octocat",
        repo: "Hello-World",
        path: "README",
        ref: "master",
        start_line: 1,
        max_lines: 10,
      },
    ],
  });

  console.log("GitHub file-reading result:");
  console.log(result);
}

main().catch((error: unknown) => {
  console.error("GitHub file-reading test failed:", error);
  process.exitCode = 1;
});
