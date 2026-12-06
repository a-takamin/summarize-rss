// Mastra の Agent に渡す LLM（Amazon Bedrock）の定義
//
// Mastra は "anthropic/claude-..." のような文字列（モデルルーター形式）でもモデルを指定できるが、
// その場合は API キー（環境変数）で認証する。
// このアプリは AWS の IAM 認証情報（環境変数・プロファイル・ロールなど）で Bedrock を呼びたいので、
// AI SDK の Bedrock プロバイダーに AWS SDK の認証チェーンを渡したインスタンスを使う。

import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { config } from "../config.js";

export const bedrock = createAmazonBedrock({
  region: config.bedrock.region,
  credentialProvider: fromNodeProviderChain(),
});
