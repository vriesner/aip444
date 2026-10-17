// AIP444 - Lab 05
// Fetch selected source lines from a GitHub repository.
// The tool returns numbered lines and revision metadata so the LLM
// can refer to specific code evidence in its analysis.

export interface GitHubFileRequest {
  owner: string;
  repo: string;
  path: string;
  ref: string;
  start_line: number | null;
  max_lines: number | null;
}

/**
 * Fetches one or more GitHub files and returns numbered source lines.
 *
 * Design decisions:
 * - `ref` identifies the exact commit or revision to inspect. The main
 *   application supplies the PR's head commit SHA so the model reads the
 *   version associated with that PR, rather than a potentially newer branch.
 * - Line numbers are 1-based because that is how developers normally refer
 *   to source code in editors, GitHub reviews, and error messages.
 * - Each request has a line limit to reduce the amount of source returned
 *   to the LLM and help keep its context focused on relevant code.
 */
export async function readGitHubFiles({
  files,
}: {
  files: GitHubFileRequest[];
}): Promise<string> {
  // Reject empty or invalid file lists before attempting network requests.
  if (!Array.isArray(files) || files.length === 0) {
    return "Error: files must be a non-empty array.";
  }

  // Fetch requested files concurrently rather than waiting for each request
  // to finish one at a time. Each result retains its own error information.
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

      // Validate the repository identity and file revision before building
      // the URL. The revision is supplied by the main PR-fetching function.
      if (!owner || !repo || !path || !ref) {
        return `Error: owner, repo, path, and ref are required.`;
      }

      // Default to the beginning of the file and at most 500 lines when
      // the caller supplies null. These defaults help avoid oversized output.
      const startLine = start_line ?? 1;
      const maxLines = max_lines ?? 500;

      // Line numbers must be positive whole numbers. A 1-based start line
      // of 1 means the first line of the file.
      if (!Number.isInteger(startLine) || startLine < 1) {
        return `Error reading ${path}: start_line must be a positive integer.`;
      }

      // Enforce an upper bound of 5,000 lines per file request. This prevents
      // a single tool call from returning an unnecessarily large source range.
      if (
        !Number.isInteger(maxLines) ||
        maxLines < 1 ||
        maxLines > 5000
      ) {
        return `Error reading ${path}: max_lines must be between 1 and 5000.`;
      }

      // Encode each path segment so filenames containing spaces or other
      // special characters can be represented safely in the URL.
      const encodedPath = path
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/");

      // Use raw.githubusercontent.com to retrieve plain file contents rather
      // than an HTML page. The ref can be a commit SHA, branch, or tag.
      const url =
        `https://raw.githubusercontent.com/` +
        `${owner}/${repo}/${ref}/${encodedPath}`;

      try {
        // Network failures are caught below. HTTP errors are handled by
        // checking response.ok because fetch does not reject for HTTP 404,
        // 429, or other non-success status codes.
        const response = await fetch(url);

        if (!response.ok) {
          // A 404 can mean the file or requested revision does not exist
          // at this repository and ref.
          if (response.status === 404) {
            return (
              `Error reading ${owner}/${repo}/${path}: ` +
              `file or revision not found (HTTP 404).`
            );
          }

          // Other HTTP failures receive a status-specific message. This
          // includes rate limiting (such as HTTP 429) and server errors.
          // The function reports these errors; it does not retry automatically.
          return (
            `Error reading ${owner}/${repo}/${path}: ` +
            `GitHub returned HTTP ${response.status} ${response.statusText}.`
          );
        }

        // Read the source text and split it into individual lines.
        // Note: the complete file is downloaded before selecting a range.
        // The line limit restricts returned output, not download size.
        const content = await response.text();
        const lines = content.split(/\r?\n/);

        // Convert the 1-based line number to a 0-based array index.
        // For example, startLine 1 becomes index 0.

        // slice() ends before its second index, so subtracting 1 from the
        // starting line and adding maxLines selects at most the requested
        // number of lines.
        const selectedLines = lines.slice(
          startLine - 1,
          startLine - 1 + maxLines,
        );

        // If the requested starting line is beyond the end of the file,
        // return a helpful message instead of an empty source block.
        if (selectedLines.length === 0) {
          return (
            `File ${owner}/${repo}/${path} has ${lines.length} lines. ` +
            `Requested start line ${startLine} is outside the file.`
          );
        }

        // Calculate the actual line range returned. The final line can be
        // earlier than startLine + maxLines - 1 if the file ends first.
        const actualStart = startLine;
        const actualEnd = actualStart + selectedLines.length - 1;

        // Prefix every source line with its original 1-based line number.
        // This lets the LLM cite concrete locations in its final report.
        const numberedLines = selectedLines
          .map((line, index) => `${actualStart + index}: ${line}`)
          .join("\n");

        // Include repository, revision, path, and returned line range so the
        // model can identify the evidence it used.
        return [
          `<file repo="${owner}/${repo}" ref="${ref}"`,
          ` path="${path}" lines="${actualStart}-${actualEnd}"`,
          ` total-lines="${lines.length}">`,
          numberedLines,
          `</file>`,
        ].join("\n");
      } catch (error) {
        // Catch network errors and other exceptions raised while fetching
        // or reading the response. Return the message to the model so it
        // can acknowledge missing evidence instead of inventing file contents.
        const message =
          error instanceof Error ? error.message : String(error);

        return (
          `Error fetching ${owner}/${repo}/${path}: ${message}`
        );
      }
    }),
  );

  // Return every requested file's content or error, separated for readability.
  // Promise.all preserves the order of results relative to the input list.
  return results.join("\n\n");
}