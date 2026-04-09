import { CopilotClient, approveAll } from "@github/copilot-sdk";
import { execSync } from "child_process";
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";

// ─── Environment variables ────────────────────────────────────────────────────

const GITLAB_TOKEN = process.env.GITLAB_TOKEN;
const GITLAB_HOST = process.env.GITLAB_HOST ?? "gitlab.com";
const GITLAB_PROJECT_ID = process.env.GITLAB_PROJECT_ID;
const ISSUE_IID = process.env.ISSUE_IID;
const WORKSPACE_DIR = process.env.WORKSPACE_DIR ?? "/workspace";
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const COPILOT_MODEL = process.env.COPILOT_MODEL ?? "claude-sonnet-4-6";
const IMPLEMENTATION_TIMEOUT_MS = Number(process.env.IMPLEMENTATION_TIMEOUT_MS ?? 60 * 1000 * 30);
const TARGET_BRANCH = process.env.TARGET_BRANCH ?? null;

// ─── Validation ───────────────────────────────────────────────────────────────

if (!GITLAB_TOKEN) {
    console.error("ERROR: GITLAB_TOKEN environment variable is required");
    process.exit(1);
}
if (!GITLAB_PROJECT_ID) {
    console.error("ERROR: GITLAB_PROJECT_ID environment variable is required");
    process.exit(1);
}
if (!ISSUE_IID) {
    console.error("ERROR: ISSUE_IID environment variable is required");
    process.exit(1);
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface GitLabIssue {
    iid: number;
    title: string;
    description: string | null;
    web_url: string;
    state: string;
}

interface GitLabProject {
    id: number;
    name: string;
    path: string;
    path_with_namespace: string;
    http_url_to_repo: string;
    default_branch: string;
}

interface GitLabMergeRequest {
    iid: number;
    web_url: string;
    title: string;
}

// ─── GitLab API helpers ───────────────────────────────────────────────────────

const GITLAB_API_BASE = `${GITLAB_HOST}/api/v4`;
console.log(`GitLab API base URL: ${GITLAB_API_BASE}`);

async function gitlabGet<T>(path: string): Promise<T> {
    const res = await fetch(`${GITLAB_API_BASE}${path}`, {
        headers: {
            "PRIVATE-TOKEN": GITLAB_TOKEN!,
            "Content-Type": "application/json",
        },
    });
    if (!res.ok) {
        const body = await res.text();
        throw new Error(`GitLab API GET ${path} failed (${res.status}): ${body}`);
    }
    return res.json() as Promise<T>;
}

async function gitlabPost<T>(path: string, body: Record<string, unknown>): Promise<T> {
    const res = await fetch(`${GITLAB_API_BASE}${path}`, {
        method: "POST",
        headers: {
            "PRIVATE-TOKEN": GITLAB_TOKEN!,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        const responseBody = await res.text();
        throw new Error(`GitLab API POST ${path} failed (${res.status}): ${responseBody}`);
    }
    return res.json() as Promise<T>;
}

// ─── Git helpers ──────────────────────────────────────────────────────────────

/**
 * Returns a list of commit SHAs in the current HEAD history.
 */
function getCommitSHAs(repoDir: string): string[] {
    try {
        const output = execSync("git log --format=%H", {
            cwd: repoDir,
            encoding: "utf8",
            stdio: ["pipe", "pipe", "pipe"],
        });
        return output.trim().split("\n").filter(Boolean);
    } catch {
        return [];
    }
}

/**
 * Returns true when there are staged or unstaged changes (including untracked files).
 */
function hasUncommittedChanges(repoDir: string): boolean {
    try {
        const status = execSync("git status --porcelain", {
            cwd: repoDir,
            encoding: "utf8",
            stdio: ["pipe", "pipe", "pipe"],
        });
        return status.trim().length > 0;
    } catch {
        return false;
    }
}

/**
 * Injects the GitLab token into an HTTP(S) clone URL so git can authenticate
 * without storing credentials in the process environment.
 */
function injectTokenIntoUrl(url: string, token: string): string {
    return url.replace(/^(https?:\/\/)/, `$1oauth2:${token}@`);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
    console.log(`=== GitLab MR Automation ===`);
    console.log(`Project: ${GITLAB_PROJECT_ID}  Issue IID: ${ISSUE_IID}`);

    // 1. Fetch issue ──────────────────────────────────────────────────────────
    console.log("\n[1/7] Fetching issue from GitLab...");
    const encodedProjectId = encodeURIComponent(GITLAB_PROJECT_ID!);
    const issue = await gitlabGet<GitLabIssue>(
        `/projects/${encodedProjectId}/issues/${ISSUE_IID}`
    );
    if (issue.state === "closed") {
        console.warn(`WARNING: Issue #${issue.iid} is already closed.`);
    }
    console.log(`  #${issue.iid} ${issue.title}`);
    console.log(`  ${issue.web_url}`);

    // 2. Fetch project ────────────────────────────────────────────────────────
    console.log("\n[2/7] Fetching project details...");
    const project = await gitlabGet<GitLabProject>(`/projects/${encodedProjectId}`);
    console.log(`  ${project.path_with_namespace} (default branch: ${project.default_branch})`);

    // 3. Clone / update repo ──────────────────────────────────────────────────
    console.log("\n[3/7] Preparing workspace...");
    mkdirSync(WORKSPACE_DIR, { recursive: true });
    const repoDir = join(WORKSPACE_DIR, project.path);
    const authenticatedCloneUrl = injectTokenIntoUrl(project.http_url_to_repo, GITLAB_TOKEN!);

    if (!existsSync(join(repoDir, ".git"))) {
        console.log(`  Cloning into ${repoDir}...`);
        execSync(`git clone "${authenticatedCloneUrl}" "${repoDir}"`, {
            stdio: ["pipe", "inherit", "inherit"],
        });
    } else {
        console.log(`  Repository already exists, fetching latest...`);
        execSync("git fetch --all --prune", { cwd: repoDir, stdio: "inherit" });
        execSync(`git checkout "${project.default_branch}"`, { cwd: repoDir, stdio: "inherit" });
        execSync(`git pull origin "${project.default_branch}"`, { cwd: repoDir, stdio: "inherit" });
    }

    // 4. Create feature branch ────────────────────────────────────────────────
    console.log("\n[4/7] Creating feature branch...");
    const timestamp = Date.now();
    const branchName = `copilot/mr-${issue.iid}-${timestamp}`;
    execSync(`git checkout -b "${branchName}"`, { cwd: repoDir, stdio: "inherit" });
    console.log(`  Branch: ${branchName}`);

    // Configure git identity for commits
    try {
        execSync('git config user.name "Copilot Automation"', { cwd: repoDir });
        execSync('git config user.email "copilot-automation@noreply.local"', { cwd: repoDir });
    } catch {
        // Ignore if already configured globally
    }

    // 5. Record pre-implementation state ──────────────────────────────────────
    const commitMessageFile = "/tmp/commit-message.txt";
    const fallbackCommitMessage = [
        `feat: implement ${issue.title}`,
        "",
        `Closes #${issue.iid}`,
        "",
        `Issue: ${issue.web_url}`,
    ].join("\n");

    writeFileSync(commitMessageFile, fallbackCommitMessage, "utf8");

    const preSHAs = getCommitSHAs(repoDir);
    console.log(`\n  Pre-implementation commit count: ${preSHAs.length}`);
    if (preSHAs.length > 0) {
        console.log(`  HEAD: ${preSHAs[0]}`);
    }

    // 6. Run Copilot agent ────────────────────────────────────────────────────
    console.log("\n[5/7] Running Copilot agent...");

    const clientOptions: ConstructorParameters<typeof CopilotClient>[0] = {};
    if (GITHUB_TOKEN) {
        clientOptions.githubToken = GITHUB_TOKEN;
    }

    const client = new CopilotClient(clientOptions);
    await client.start();

    try {
        const session = await client.createSession({
            model: COPILOT_MODEL,
            onPermissionRequest: approveAll,
            streaming: true,
            systemMessage: {
                content: [
                    "You are an autonomous software engineer implementing a GitLab issue.",
                    `You are working in the git repository at: ${repoDir}`,
                    "After completing the implementation:",
                    `  1. Write a clear commit message to ${commitMessageFile}`,
                    "     - First line: conventional commit format (max 72 chars)",
                    "     - Blank line",
                    "     - Detailed description",
                    "  2. DO NOT run git commit, git push, or modify any git config.",
                    "     The host process handles committing and pushing.",
                ].join("\n"),
            },
        });

        // Stream output to stdout
        session.on("assistant.message_delta", (event) => {
            process.stdout.write(event.data.deltaContent);
        });
        session.on("tool.execution_start", (event) => {
            const name = (event.data as { toolName?: string }).toolName ?? "unknown";
            console.log(`\n  [tool] ${name}`);
        });

        const issueBody = issue.description?.trim()
            ? issue.description
            : "No description provided.";

        const actualTargetBranch = TARGET_BRANCH ?? project.default_branch;
        const prompt = [
            `Please implement the following GitLab issue in the repository at ${repoDir}.`,
            "",
            `## Issue #${issue.iid}: ${issue.title}`,
            "",
            issueBody,
            "",
            "## Instructions",
            `1. First, explore the repository structure at ${repoDir} to understand the codebase.`,
            "2. Implement all changes required to resolve the issue.",
            "3. Ensure the code follows the existing style and conventions.",
            `4. Write a clear commit message to ${commitMessageFile}.`,
            "   - First line must be conventional commit format (e.g., \"feat: add login validation\")",
            "   - Followed by a blank line and a detailed description.",
            "5. Do NOT run git commit/push/add commands.",
            "",
            `Current branch: ${branchName}`,
            `Target branch for MR: ${actualTargetBranch}`,
        ].join("\n");

        await session.sendAndWait({ prompt }, IMPLEMENTATION_TIMEOUT_MS);
        await session.disconnect();
    } finally {
        await client.stop();
    }

    // Print newline after streaming
    process.stdout.write("\n");

    // 7. Commit changes ───────────────────────────────────────────────────────
    console.log("\n[6/7] Committing changes...");

    const postSHAs = getCommitSHAs(repoDir);
    const agentCommittedNewChanges = postSHAs.length > preSHAs.length;
    const pendingChanges = hasUncommittedChanges(repoDir);

    console.log(`  Post-implementation commit count: ${postSHAs.length}`);

    if (agentCommittedNewChanges) {
        console.log(`  Agent committed ${postSHAs.length - preSHAs.length} new commit(s). Skipping manual commit.`);
        const newCommits = postSHAs.slice(0, postSHAs.length - preSHAs.length);
        for (const sha of newCommits) {
            const msg = execSync(`git log --format="%s" -1 ${sha}`, {
                cwd: repoDir,
                encoding: "utf8",
            }).trim();
            console.log(`    ${sha.substring(0, 8)} ${msg}`);
        }
    } else if (pendingChanges) {
        console.log("  Agent did not commit. Committing uncommitted changes...");

        // Read commit message; fall back if empty or unchanged
        let commitMessage = fallbackCommitMessage;
        if (existsSync(commitMessageFile)) {
            const saved = readFileSync(commitMessageFile, "utf8").trim();
            if (saved && saved !== fallbackCommitMessage) {
                commitMessage = saved;
            } else {
                console.log("  Commit message file not updated by agent, using fallback.");
            }
        }

        // Write to a temp file to avoid shell-escaping issues
        const gitCommitMsgFile = "/tmp/git-commit-msg.txt";
        writeFileSync(gitCommitMsgFile, commitMessage, "utf8");

        execSync("git add -A", { cwd: repoDir, stdio: "inherit" });
        execSync(`git commit -F "${gitCommitMsgFile}"`, { cwd: repoDir, stdio: "inherit" });
        console.log("  Committed successfully.");
    } else {
        throw new Error(
            "Agent made no changes and no uncommitted files were found. " +
            "The implementation may have failed."
        );
    }

    // Push branch ─────────────────────────────────────────────────────────────
    console.log("\n  Pushing branch to GitLab...");
    const pushUrl = injectTokenIntoUrl(project.http_url_to_repo, GITLAB_TOKEN!);
    execSync(`git push "${pushUrl}" "${branchName}"`, {
        cwd: repoDir,
        stdio: ["pipe", "inherit", "inherit"],
    });
    console.log("  Push complete.");

    // 8. Create Merge Request ─────────────────────────────────────────────────
    console.log("\n[7/7] Creating Merge Request...");

    let mrDescription: string;
    if (existsSync(commitMessageFile)) {
        const saved = readFileSync(commitMessageFile, "utf8").trim();
        if (saved) {
            mrDescription = `${saved}\n\n---\n\nCloses #${issue.iid}`;
        } else {
            mrDescription = `Closes #${issue.iid}\n\n${issue.web_url}`;
        }
    } else {
        mrDescription = `Closes #${issue.iid}\n\n${issue.web_url}`;
    }

    const actualTargetBranch = TARGET_BRANCH ?? project.default_branch;
    const mr = await gitlabPost<GitLabMergeRequest>(
        `/projects/${encodedProjectId}/merge_requests`,
        {
            source_branch: branchName,
            target_branch: actualTargetBranch,
            title: `feat: ${issue.title}`,
            description: mrDescription,
            remove_source_branch: true,
        }
    );

    console.log(`\n=== Done! ===`);
    console.log(`Merge Request #${mr.iid}: ${mr.title}`);
    console.log(`URL: ${mr.web_url}`);
}

main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`\nFATAL ERROR: ${message}`);
    if (err instanceof Error && err.stack) {
        console.error(err.stack);
    }
    process.exit(1);
});