FROM node:24-slim

# Install git (required for cloning and committing)
RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Workspace directory where repositories will be cloned
RUN mkdir -p /workspace

WORKDIR /app

COPY package*.json .npmrc ./
RUN npm ci
COPY ./src ./src

# Required environment variables:
#   GITLAB_TOKEN       - GitLab personal access token (api + read_repository + write_repository)
#   GITLAB_PROJECT_ID  - Project ID or URL-encoded path (e.g. "mygroup/myrepo")
#   ISSUE_IID          - Issue IID to implement
#
# Optional environment variables:
#   GITLAB_HOST             - GitLab host (default: gitlab.com)
#   WORKSPACE_DIR           - Directory to clone repos into (default: /workspace)
#   GITHUB_TOKEN            - GitHub token for Copilot authentication
#   COPILOT_MODEL           - Model to use (default: claude-sonnet-4-5)
#   IMPLEMENTATION_TIMEOUT_MS - Copilot agent timeout in ms (default: 600000)

CMD ["npm", "start"]