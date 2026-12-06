// summarize-rss エントリーポイント
//
// 処理の本体は Mastra の Workflow（src/mastra/workflows/summarize-rss-workflow.ts）にある。
// ここでは Workflow の実行（Run）を作って開始し、結果を確認するだけ。

import { setupLogger, createLogger } from "./logger.js";
import { mastra } from "./mastra/index.js";

const logger = createLogger("main");

async function main(): Promise<void> {
  await setupLogger();

  logger.info("Starting summarize-rss...");

  const workflow = mastra.getWorkflow("summarizeRssWorkflow");
  const run = await workflow.createRun();
  const result = await run.start({ inputData: {} });

  if (result.status !== "success") {
    const detail = result.status === "failed" ? result.error : result.status;
    throw new Error(`Workflow did not succeed: ${String(detail)}`);
  }

  for (const r of result.result.results) {
    logger.info`[${r.status}] ${r.category} (${r.articleCount} articles)${r.skipReason ? ` - ${r.skipReason}` : ""}`;
  }
}

main().catch((error) => {
  logger.error`Error: ${error}`;
  process.exit(1);
});
