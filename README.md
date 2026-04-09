# gitlab-mr-automation

Automate GitLab issue implementation using GitHub Copilot SDK. This tool reads GitLab issues and uses Copilot to automatically generate code implementations, then creates merge requests with the generated code.

## Features

- **Automatic Implementation**: Leverage GitHub Copilot SDK to implement GitLab issues automatically
- **MR Creation**: Automatically create merge requests with implemented code
- **Flexible Configuration**: Support for custom GitLab instances and Copilot models
- **Docker Ready**: Complete Docker support for containerized execution

## Prerequisites

- **GitLab Account**: With a personal access token having `api`, `read_repository`, and `write_repository` scopes
- **GitHub Account**: With Copilot SDK access for API token generation
- **Node.js**: v24 or later (or use the provided Docker image)

## Installation

### Using Docker (Recommended)

```bash
docker build -t gitlab-mr-automation .
```

### Local Setup

```bash
npm ci
```

## Configuration

The tool requires environment variables to be set. Create a `.env` file or export them:

### Required Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `GITLAB_TOKEN` | GitLab personal access token | `glpat-xxxxxxxxxxxx` |
| `GITLAB_PROJECT_ID` | GitLab project ID or path | `123` or `mygroup/myproject` |
| `ISSUE_IID` | Issue IID to implement | `42` |

### Optional Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `GITLAB_HOST` | `gitlab.com` | GitLab instance URL |
| `WORKSPACE_DIR` | `/workspace` | Directory for cloning repositories |
| `GITHUB_TOKEN` | - | GitHub token for Copilot SDK authentication |
| `COPILOT_MODEL` | `claude-sonnet-4-5` | Copilot model to use |
| `IMPLEMENTATION_TIMEOUT_MS` | `1800000` (30 min) | Timeout for code generation |
| `TARGET_BRANCH` | `null` | Target branch for merge request |

## Usage

### Using Docker

```bash
docker run -e GITLAB_TOKEN=your_token \
  -e GITLAB_PROJECT_ID=yourproject \
  -e ISSUE_IID=42 \
  -e GITHUB_TOKEN=your_github_token \
  gitlab-mr-automation
```

### Using npm

```bash
export GITLAB_TOKEN=your_token
export GITLAB_PROJECT_ID=yourproject
export ISSUE_IID=42
export GITHUB_TOKEN=your_github_token

npm start
```

## How It Works

1. **Fetch Issue**: The tool fetches the specified GitLab issue using the GitLab API
2. **Generate Implementation**: GitHub Copilot analyzes the issue and generates code
3. **Create Branch**: A new branch is created from the project's default branch
4. **Commit Changes**: Generated code is committed to the new branch
5. **Create MR**: A merge request is automatically created linking to the original issue

## Development

### Project Structure

```
├── src/
│   └── index.ts           # Main application logic
├── Dockerfile             # Docker configuration
├── package.json           # Dependencies and scripts
├── LICENSE                # MIT License
└── README.md              # This file
```

### Dependencies

- **@github/copilot-sdk**: GitHub Copilot SDK
- **typescript**: Type-safe development
- **tsx**: TypeScript execution

### Running Locally

```bash
npm start
```

## Error Handling

The tool validates required environment variables on startup and provides clear error messages if anything is missing:

```
ERROR: GITLAB_TOKEN environment variable is required
ERROR: GITLAB_PROJECT_ID environment variable is required
ERROR: ISSUE_IID environment variable is required
```

Ensure all required variables are set before running the tool.

## Limitations

- Requires an active GitHub Copilot subscription
- GitLab Personal Access Token must have appropriate permissions
- Generated code quality depends on issue description clarity

## License

MIT License - See [LICENSE](LICENSE) file for details

## Support

For issues or questions, please open an issue in the repository.
