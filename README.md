# summarize-rss

RSS フィードから未読記事を取得し、AI で分析・要約してメール配信してくれるツール。

## 機能

- **FreshRSS 連携**: FreshRSS から未読記事を取得し、処理後に既読化
  - ※ 一応 FreshRSS 以外でも GReader API に対応していれば動く
- **AI 記事分析**: Amazon Bedrock を使って有益そうな記事を選定・分類
- **メール配信**: Amazon SES で要約メールを送信

## 処理フロー

```
FreshRSS (未読記事取得)
    ↓
Amazon Bedrock (AI分析・カテゴリ分類・HTML生成)
    ↓
Amazon SES (メール送信)
    ↓
FreshRSS (記事を既読化)
```

## 構成（Mastra）

[Mastra](https://mastra.ai/) の Workflow と Agent で処理を組み立てています。

```
src/mastra/
├── index.ts                              … Mastra インスタンス（Agent / Workflow の登録）
├── models.ts                             … Bedrock プロバイダー（IAM 認証）
├── agents/rss-curator-agent.ts           … 記事の選定・カテゴライズ・HTML 生成を行う Agent
└── workflows/summarize-rss-workflow.ts   … 全体の処理フロー
```

- 手順が決まっている処理（取得 → 要約 → 送信 → 既読化）は **Workflow** で定義
- 記事の選定・カテゴライズは **Agent**（Claude Haiku 5.5 on Bedrock）に任せる
- カテゴリごとのプロンプト・モデルは `src/summarization/summarization.ts` で設定し、モデルは `RequestContext` 経由で Agent に渡す

`pnpm dev` で Mastra Studio を起動すると、Agent や Workflow をブラウザから試せます。

## ロードマップ

やりたいことは Project に書きます。

## Contribute について

public にしていますが自分用のアプリケーションなため、基本的に受け付けていません。
