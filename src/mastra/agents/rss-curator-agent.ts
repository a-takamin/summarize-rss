// RSS 記事を選定・カテゴライズして HTML にまとめる Agent
//
// Mastra の Agent は「instructions（システムプロンプト）」と「model」を持つ LLM の実行単位。
// ここではどちらも静的な値ではなく、RequestContext を受け取る関数にしている。
// こうすると、呼び出し側（Workflow のステップ）が RSS カテゴリごとに
// 使うモデルを切り替えられる（= 動的な Agent 設定）。

import { Agent } from "@mastra/core/agent";
import { z } from "zod";
import { MODEL } from "../../bedrock/model.js";
import { bedrock } from "../models.js";

const bedrockModelIds = Object.values(MODEL).map((m) => m.id) as [
  string,
  ...string[],
];

// generate() 呼び出し時に渡す RequestContext の型。
// requestContextSchema を指定すると、generate() の開始時にバリデーションされる。
export const rssCuratorRequestContextSchema = z.object({
  modelId: z.enum(bedrockModelIds),
});

export type RssCuratorRequestContext = z.infer<
  typeof rssCuratorRequestContextSchema
>;

export const rssCuratorAgent = new Agent({
  id: "rss-curator-agent",
  name: "RSS Curator Agent",
  description:
    "RSS の記事リストから読む価値の高い記事を選定・カテゴライズし、メール本文用の HTML を生成する",
  instructions: `あなたはカテゴライズのプロです。ユーザーからの指示に従い、提供された記事リストを適切にカテゴライズし、HTML フォーマットで返答してください。Markdown は使用せず、HTML のみを使用してください。`,
  requestContextSchema: rssCuratorRequestContextSchema,
  // RequestContext から使うモデル ID を取り出して Bedrock のモデルを返す
  model: ({ requestContext }) => {
    const modelId = requestContext.get("modelId") as
      | RssCuratorRequestContext["modelId"]
      | undefined;
    if (!modelId) {
      throw new Error("modelId is required in requestContext");
    }
    return bedrock(modelId);
  },
});
