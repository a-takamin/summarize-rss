// Mastra インスタンス
//
// Agent や Workflow はここに登録して使う。
// 登録しておくと、Workflow のステップから mastra.getAgentById() で Agent を取り出せるほか、
// `pnpm dev`（mastra dev）で起動する Mastra Studio からも Agent / Workflow を試せる。

import { Mastra } from "@mastra/core";
import { rssCuratorAgent } from "./agents/rss-curator-agent.js";
import { summarizeRssWorkflow } from "./workflows/summarize-rss-workflow.js";

export const mastra = new Mastra({
  agents: { rssCuratorAgent },
  workflows: { summarizeRssWorkflow },
});
