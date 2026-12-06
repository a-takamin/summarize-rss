import type { BedrockModelID } from "../bedrock/model.js";
import { MODEL } from "../bedrock/model.js";

export type SummarizationConfigID =
  | "aws"
  | "tech-event"
  | "tech-company-blog"
  | "tech-trend"
  | "official-blog";

export type SummarizationConfig = {
  prompt: string;
  modelId: BedrockModelID;
};

export interface SummarizationConfigRepository {
  get(id: SummarizationConfigID): SummarizationConfig;
}

export class DefaultSummarizationConfigRepository implements SummarizationConfigRepository {
  get(id: SummarizationConfigID): SummarizationConfig {
    const config = SummarizationConfigMap[id];
    if (!config) {
      throw new Error(`Unknown SummarizationConfigID: ${id}`);
    }
    return config;
  }
}

// ---------------------------------------------------------------------------
// 読者（このメールを読むエンジニア）のプロフィール
//
// 記事を選ぶ基準の土台になる。担当業務が変わったらここを更新する。
// ※ このリポジトリは public なので、社内固有の名称や情報は書かないこと。
// ---------------------------------------------------------------------------

const READER_PROFILE = [
  "マルチテナント SaaS の生成 AI 機能（AI エージェント）を開発・運用しているチームのエンジニア",
  "AI エージェントを TypeScript（Mastra）や Python で開発し、Amazon Bedrock 上の Claude などの LLM を使っている",
  "AI 機能を支える AWS 基盤（Amazon EKS、AWS CDK、SQS、ElastiCache for Valkey、DynamoDB、RDS など）を構築・運用している",
  "LLM の利用量・コストの管理（クォータ、レート制限、テナント間の公平性）や、LLM のトレース・評価、顧客データの保護に取り組んでいる",
  "Claude Code などの AI コーディングエージェントを活用して開発プロセスを改善している",
] as const;

// ---------------------------------------------------------------------------
// プロンプトの組み立て
//
// 出力形式・HTML 構造などはすべての設定で共通。
// 設定ごとに変わるのは「何を読む価値が高いとみなすか」と「対象領域」だけなので、
// それらを PromptParams として渡し、共通テンプレートに埋め込む。
// ---------------------------------------------------------------------------

type PromptParams = {
  // 読む価値が高い記事の定義（箇条書き）
  valueCriteria: readonly string[];
  // 対象とする技術領域（箇条書き）
  scope: readonly string[];
  // 作成するカテゴリ数の範囲。省略時は「数個」
  categoryRange?: readonly [min: number, max: number];
};

const bullets = (items: readonly string[]): string =>
  items.map((item) => `- ${item}`).join("\n");

function buildPrompt({
  valueCriteria,
  scope,
  categoryRange,
}: PromptParams): string {
  const categoryCount = categoryRange
    ? ` ${categoryRange[0]}〜${categoryRange[1]} 個`
    : "数個";

  return `【タスク】
RSS 記事リストを読み取り、以下の読者にとって「読む価値が高い記事」のみを厳選して紹介してください。

【読者】
${bullets(READER_PROFILE)}

【読む価値が高い記事の定義】
次のいずれかに明確に該当するもののみを対象とします。

${bullets(valueCriteria)}

【対象とする技術領域】
${bullets(scope)}

【記事のグルーピング】
- 記事内容に基づき、自然で意味のあるカテゴリを${categoryCount}作成する
- 各カテゴリには最低 1 記事以上含める
- 上記定義に合致しない記事はおすすめ記事に含めない
- 非推奨化・提供終了（EOL）・破壊的変更など、読者の対応が必要になりうる記事は先頭のカテゴリにまとめる

【非選定記事の扱い】
- 有益と判断しなかった記事も削除せず、本文の最後に一覧として掲載する
- 非選定記事には理由や分類は不要
- おすすめ記事とは明確に区別する

【出力形式】
- 出力はメール本文として使用できる HTML のみとする
- Markdown 記法は使用しない

【HTML 構造ルール】
- タイトルは h1 タグ
- カテゴリ名は h2 タグ
- おすすめ理由は p タグ
- 記事一覧は ul / li / a タグを使用

【出力構成】
1. h1 タグで「本日のおすすめ記事」
2. 各カテゴリごとに以下を出力
   - h2：カテゴリ名
   - p：このカテゴリをおすすめする具体的な理由
   - ul：記事リンク一覧
3. h2 タグで「今回選定しなかった記事」
   - ul：非選定記事のリンク一覧
4. 最後に以下の文言を p タグで記載

このメールは summarize-rss（https://github.com/a-takamin/summarize-rss）によって作られました。

【注意事項】
- おすすめ理由は技術的観点で具体的に書き、読者の業務（上記【読者】）にどう関係するかを含める
- 曖昧な表現（参考になる、役立つ 等）は使わない
- 記事のタイトルから内容を判断できない場合は、推測で過大評価しない
- 有益な記事が 1 件もない場合は「本日のおすすめ記事はありません。」と表示した上で、非選定記事一覧は必ず出力する
`;
}

// ---------------------------------------------------------------------------
// 設定ごとのパラメータ
// ---------------------------------------------------------------------------

// AWS 以外のカテゴリで使う、一般的な定義と領域
const GENERAL_VALUE_CRITERIA = [
  "読者が使っている技術・サービスの新機能、仕様変更、非推奨化、提供終了など、対応や判断が必要になりうる情報が得られる",
  "AI エージェント / LLM アプリケーションを本番運用するための設計・評価・オブザーバビリティ・セキュリティの実践知見が得られる",
  "マルチテナント SaaS 基盤のスケーラビリティ、信頼性、コスト最適化について、具体的な設計や運用の事例が学べる",
  "AI コーディングエージェントを使った開発生産性向上の、具体的な実践例が学べる",
] as const;

const GENERAL_SCOPE = [
  "AI エージェントフレームワーク（Mastra、Vercel AI SDK など）、MCP、エージェントのツール設計",
  "LLM（Claude など）のモデル更新、API の変更、プロンプト設計、コンテキスト管理",
  "LLM アプリケーションの評価（Evals）とオブザーバビリティ（Langfuse、OpenTelemetry など）",
  "AI エージェントのセキュリティ（プロンプトインジェクション、サンドボックスでのコード実行、ログ等からのデータ漏えい対策）",
  "LLM の利用量制御（レート制限、クォータ、マルチテナントでの公平性）とコスト最適化",
  "Kubernetes / Amazon EKS とその周辺ツール（Helm、cdk8s、Karpenter など）",
  "AWS / クラウド全般、Infrastructure as Code（AWS CDK など）",
  "監視・オブザーバビリティ（Grafana、Prometheus、Loki、CloudWatch など）、SRE",
  "依存関係の管理とソフトウェアサプライチェーンのセキュリティ（Renovate など）、CI/CD（GitHub Actions など）",
  "AI コーディングエージェント（Claude Code など）を使った開発プロセス",
] as const;

const PROMPT_PARAMS: Record<SummarizationConfigID, PromptParams> = {
  // AWS カテゴリは AWS のサービスに絞った定義・領域を使う
  aws: {
    valueCriteria: [
      "読者が使っている AWS サービスの新機能、仕様変更、料金改定、提供終了が把握できる（特に Amazon Bedrock のモデル追加・提供終了）",
      "Amazon Bedrock や Amazon Bedrock AgentCore など生成 AI サービスの新機能と、AI エージェントでの活用方法が学べる",
      "EKS・メッセージング・データストアなど、AI 機能を支える基盤の具体的な設計・運用の事例が学べる",
    ],
    scope: [
      "Amazon Bedrock（Claude などのモデル、ガードレール、プロンプトキャッシュ、推論プロファイル）",
      "Amazon Bedrock AgentCore（Runtime、Gateway、Identity など）",
      "Amazon EKS（バージョンアップ、Karpenter、アドオン）",
      "SQS / Lambda などのメッセージング・非同期処理",
      "ElastiCache for Valkey、DynamoDB、RDS / Aurora などのデータストア",
      "ALB、IAM、セキュリティ・ガバナンス（Security Hub、GuardDuty など）",
      "AWS CDK、CloudWatch / X-Ray などのオブザーバビリティ",
    ],
  },
  "tech-event": {
    valueCriteria: GENERAL_VALUE_CRITERIA,
    scope: GENERAL_SCOPE,
  },
  "tech-company-blog": {
    valueCriteria: GENERAL_VALUE_CRITERIA,
    scope: GENERAL_SCOPE,
  },
  "tech-trend": {
    valueCriteria: GENERAL_VALUE_CRITERIA,
    scope: GENERAL_SCOPE,
    categoryRange: [2, 5],
  },
  "official-blog": {
    valueCriteria: GENERAL_VALUE_CRITERIA,
    scope: GENERAL_SCOPE,
    categoryRange: [2, 5],
  },
};

const SummarizationConfigMap = Object.fromEntries(
  Object.entries(PROMPT_PARAMS).map(([id, params]) => [
    id,
    { prompt: buildPrompt(params), modelId: MODEL.CLAUDE_HAIKU_5_5.id },
  ])
) as Record<SummarizationConfigID, SummarizationConfig>;
