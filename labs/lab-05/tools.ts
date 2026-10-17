// tools.ts
// AIP444 - Lab 05
// Fetch selected lines from files in a GitHub repository.

export interface GitHubFileRequest {
  owner: string;
  repo: string;
  path: string;
  ref: string;
  start_line: number | null;
  max_lines: number | null;
}

// Fetches one or more GitHub files and returns numbered source lines.
export async function readGitHubFiles({
  files,
}: {
  files: GitHubFileRequest[];
}): Promise<string> {
  if (!Array.isArray(files) || files.length === 0) {
    return "Error: files must be a non-empty array.";
  }

  const results = await Promise.all(
    files.map(async (file) => {
      const {
        owner,
        repo,
        path,
        ref,
        start_line,
        max_lines,
      } = file;

      if (!owner || !repo || !path || !ref) {
        return `Error: owner, repo, path, and ref are required.`;
      }

      const startLine = start_line ?? 1;
      const maxLines = max_lines ?? 500;

      if (!Number.isInteger(startLine) || startLine < 1) {
        return `Error reading ${path}: start_line must be a positive integer.`;
      }

      if (
        !Number.isInteger(maxLines) ||
        maxLines < 1 ||
        maxLines > 5000
      ) {
        return `Error reading ${path}: max_lines must be between 1 and 5000.`;
      }

      const encodedPath = path
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/");

      const url =
        `https://raw.githubusercontent.com/` +
        `${owner}/${repo}/${ref}/${encodedPath}`;

      try {
        const response = await fetch(url);

        if (!response.ok) {
          if (response.status === 404) {
            return (
              `Error reading ${owner}/${repo}/${path}: ` +
              `file or revision not found (HTTP 404).`
            );
          }

          return (
            `Error reading ${owner}/${repo}/${path}: ` +
            `GitHub returned HTTP ${response.status} ${response.statusText}.`
          );
        }

        const content = await response.text();
        const lines = content.split(/\r?\n/);

        // Convert the 1-based starting line to a 0-based array index.
        const selectedLines = lines.slice(
          startLine - 1,
          startLine - 1 + maxLines,
        );

        if (selectedLines.length === 0) {
          return (
            `File ${owner}/${repo}/${path} has ${lines.length} lines. ` +
            `Requested start line ${startLine} is outside the file.`
          );
        }

        const actualStart = startLine;
        const actualEnd = actualStart + selectedLines.length - 1;

        const numberedLines = selectedLines
          .map((line, index) => `${actualStart + index}: ${line}`)
          .join("\n");

        return [
          `<file repo="${owner}/${repo}" ref="${ref}"`,
          ` path="${path}" lines="${actualStart}-${actualEnd}"`,
          ` total-lines="${lines.length}">`,
          numberedLines,
          `</file>`,
        ].join("\n");
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);

        return (
          `Error fetching ${owner}/${repo}/${path}: ${message}`
        );
      }
    }),
  );

  return results.join("\n\n");
}
