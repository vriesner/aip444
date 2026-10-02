const { exec } = require("child_process");
const util = require("util");
const execAsync = util.promisify(exec);

require("dotenv").config({
  path: require("path").resolve(__dirname, "../../.env"),
});

console.log("AIP444 Fall 2026 - Lab 03");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

// ---------------------------------------------
// Model configurations
// ---------------------------------------------
const MODEL_ONE = "openai/gpt-6-luna";

// ---------------------------------------------
// API Key Validation
// ---------------------------------------------
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

if (!OPENROUTER_API_KEY) {
  console.log("❌ Error: OPENROUTER_API_KEY not found");
  process.exit(1);
}

// ---------------------------------------------
// OpenRouter SDK Initialization
// ---------------------------------------------
const OpenAI = require("openai");

const openai = new OpenAI({
  // Override the baseURL so that we use OpenRouter's API vs. OpenAI
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY,
});

// ---------------------------------------------
// URL Parsing
// ---------------------------------------------
function parseGitHubPRUrl(urlString: string) {
  try {
    const url = new URL(urlString);

    if (url.origin !== "https://github.com") {
      throw new Error("URL must be from https://github.com");
    }

    const parts = url.pathname.split("/").filter(Boolean);

    if (parts.length !== 4 || parts[2] !== "pull" || !/^\d+$/.test(parts[3])) {
      throw new Error("URL is not a valid GitHub Pull Request URL");
    }

    return {
      owner: parts[0],
      repo: parts[1],
      pullRequestNumber: Number(parts[3]),
    };
  } catch (error) {
    console.error(
      `❌ Error: ${error instanceof Error ? error.message : "Invalid GitHub PR URL"}`,
    );
    process.exit(1);
  }
}

// ---------------------------------------------
// Fetching the Code (The Diff)
// ---------------------------------------------
async function fetchDiff(prUrl: string): Promise<string> {
  const diffUrl = `${prUrl}.diff`;

  const response = await fetch(diffUrl);

  if (!response.ok) {
    throw new Error(`Failed to fetch diff: ${response.status}`);
  }

  let diff = await response.text();

  console.log(`Original diff length: ${diff.length} characters`);

  if (diff.length > 95000) {
    console.warn(
      "⚠️ Warning: Diff exceeds 95,000 characters and will be truncated.",
    );

    diff = diff.substring(0, 95000) + "\n\n...[Diff Truncated]...\n\n";
  }

  return diff;
}

// ---------------------------------------------
// Fetching the Context
// ---------------------------------------------

interface PullRequestInfo {
  title: string;
  body: string;
  author: string;
  createdAt: string;
  url: string;
}

interface Comment {
  username: string;
  body: string;
  date: string;
}

const githubHeaders = {
  "User-Agent": "AIP444-Lab-03",
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2026-03-10",
};

async function fetchPullRequest(
  owner: string,
  repo: string,
  issueNum: number,
): Promise<PullRequestInfo> {
  const url = `https://api.github.com/repos/${owner}/${repo}/pulls/${issueNum}`;

  const response = await fetch(url, {
    headers: githubHeaders,
  });

  if (!response.ok) {
    throw new Error(`GitHub API Error: ${response.status}`);
  }

  const data = await response.json();

  return {
    title: data.title,
    body: data.body ?? "[No description provided]",
    author: data.user.login,
    createdAt: data.created_at,
    url: data.html_url,
  };
}

async function fetchComments(
  owner: string,
  repo: string,
  issueNum: number,
): Promise<Comment[]> {
  const url = `https://api.github.com/repos/${owner}/${repo}/issues/${issueNum}/comments?per_page=100`;

  const response = await fetch(url, {
    headers: githubHeaders,
  });

  if (!response.ok) {
    throw new Error(`GitHub API Error: ${response.status}`);
  }

  const data = await response.json();

  return data.map((item: any) => ({
    username: item.user.login,
    body: item.body ?? "[No message content]",
    date: item.created_at,
  }));
}

async function main() {
  const prUrl = process.argv[2];

  if (!prUrl) {
    console.error("❌ Error: Please provide a GitHub PR URL");
    process.exit(1);
  }

  const { owner, repo, pullRequestNumber } = parseGitHubPRUrl(prUrl);

  console.log(`Owner: ${owner}`);
  console.log(`Repo: ${repo}`);
  console.log(`Pull Request Number: ${pullRequestNumber}`);

  const diff = await fetchDiff(prUrl);

  console.log(`Diff length: ${diff.length} characters`);
}

main().catch((error) => {
  console.error(`❌ Error: ${error.message}`);
  process.exit(1);
});
