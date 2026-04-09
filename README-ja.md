# gitlab-mr-automation

GitHub Copilot SDK を使用して GitLab の Issue を自動実装します。このツールは GitLab Issue を読み込み、Copilot で自動的にコード実装を生成し、生成されたコードを含むマージリクエストを作成します。

## 機能

- **自動実装**: GitHub Copilot SDK を活用して GitLab Issue を自動実装
- **MR 作成**: 実装されたコードを含むマージリクエストを自動作成
- **柔軟な設定**: カスタム GitLab インスタンスと Copilot モデルに対応
- **Docker 対応**: コンテナ化されたデプロイメントに完全対応

## 必要な環境

- **GitLab アカウント**: `api`、`read_repository`、`write_repository` スコープを持つ個人用アクセストークン
- **GitHub アカウント**: Copilot SDK API トークン生成用の Copilot へのアクセス権
- **Node.js**: v24 以上（または提供の Docker イメージを使用）

## インストール

### Docker（推奨）

```bash
docker build -t gitlab-mr-automation .
```

### ローカル環境

```bash
npm ci
```

## 設定

環境変数を設定して動作させます。`.env` ファイルを作成するか、直接エクスポートします：

### 必須環境変数

| 変数 | 説明 | 例 |
|------|------|-----|
| `GITLAB_TOKEN` | GitLab 個人用アクセストークン | `glpat-xxxxxxxxxxxx` |
| `GITLAB_PROJECT_ID` | GitLab プロジェクト ID またはパス | `123` または `mygroup/myproject` |
| `ISSUE_IID` | 実装する Issue の IID | `42` |

### オプション環境変数

| 変数 | デフォルト | 説明 |
|------|-----------|------|
| `GITLAB_HOST` | `gitlab.com` | GitLab インスタンス URL |
| `WORKSPACE_DIR` | `/workspace` | リポジトリをクローンするディレクトリ |
| `GITHUB_TOKEN` | - | Copilot SDK 認証用 GitHub トークン |
| `COPILOT_MODEL` | `claude-sonnet-4-5` | 使用する Copilot モデル |
| `IMPLEMENTATION_TIMEOUT_MS` | `1800000`（30 分） | コード生成のタイムアウト時間（ミリ秒） |
| `TARGET_BRANCH` | `null` | マージリクエストの対象ブランチ |

## 使用方法

### Docker での実行

```bash
docker run -e GITLAB_TOKEN=your_token \
  -e GITLAB_PROJECT_ID=yourproject \
  -e ISSUE_IID=42 \
  -e GITHUB_TOKEN=your_github_token \
  gitlab-mr-automation
```

### npm での実行

```bash
export GITLAB_TOKEN=your_token
export GITLAB_PROJECT_ID=yourproject
export ISSUE_IID=42
export GITHUB_TOKEN=your_github_token

npm start
```

## 動作フロー

1. **Issue 取得**: GitLab API 経由で指定された Issue を取得
2. **実装生成**: GitHub Copilot が Issue を分析してコードを生成
3. **ブランチ作成**: プロジェクトのデフォルトブランチから新規ブランチを作成
4. **コミット**: 生成されたコードを新規ブランチへコミット
5. **MR 作成**: 元の Issue にリンクするマージリクエストを自動作成

## 開発

### プロジェクト構成

```
├── src/
│   └── index.ts           # メインアプリケーションロジック
├── Dockerfile             # Docker 設定
├── package.json           # 依存パッケージとスクリプト
├── LICENSE                # MIT ライセンス
├── README.md              # 英語版ドキュメント
└── README-ja.md           # 日本語版ドキュメント
```

### 依存パッケージ

- **@github/copilot-sdk**: GitHub Copilot SDK
- **typescript**: 型安全な開発
- **tsx**: TypeScript 実行環境

### ローカルでの実行

```bash
npm start
```

## エラーハンドリング

ツールはスタートアップ時に必須環境変数をバリデーションし、不足している場合には明確なエラーメッセージを表示します：

```
ERROR: GITLAB_TOKEN environment variable is required
ERROR: GITLAB_PROJECT_ID environment variable is required
ERROR: ISSUE_IID environment variable is required
```

ツール実行前に、すべての必須変数が設定されていることを確認してください。

## 制限事項

- GitHub Copilot サブスクリプションが必要
- GitLab 個人用アクセストークンはリポジトリの読み込み、書き込み権限が必要
- 生成されたコードの品質は Issue の説明の明確さに依存

## ライセンス

MIT ライセンス - 詳細は [LICENSE](LICENSE) ファイルを参照してください

## サポート

問題や質問がある場合は、リポジトリで Issue を作成してください。
