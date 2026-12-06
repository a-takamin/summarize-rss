// RSS 要約メール配信の Workflow
//
// Mastra では「手順が決まっている処理」は Workflow、「LLM に考えさせる処理」は Agent に任せる。
// このアプリの流れは決まっているので Workflow で組み立て、要約部分だけ Agent を呼び出す。
//
//   summarize-rss-workflow
//     fetch-categories                       … FreshRSS のフォルダ（カテゴリ）一覧を取得
//     foreach(process-category-workflow)     … カテゴリごとに入れ子の Workflow を実行
//       fetch-unread-articles                … 未読記事とカテゴリ設定を取得
//       summarize-articles                   … rss-curator-agent で HTML を生成
//       send-email                           … SES でメール送信
//       mark-as-read                         … 記事を既読化
//     summarize-results                      … 実行結果をまとめる

import { createStep, createWorkflow } from "@mastra/core/workflows";
import { RequestContext } from "@mastra/core/request-context";
import { z } from "zod";
import { createFreshRSSClient } from "../../freshrss/factory.js";
import { getCategoryConfig } from "../../freshrss/freshRSSCategoryConfig.js";
import { sendEmail } from "../../ses/client.js";
import { createLogger } from "../../logger.js";
import { DefaultSummarizationConfigRepository } from "../../summarization/summarization.js";
import type { RssCuratorRequestContext } from "../agents/rss-curator-agent.js";

const logger = createLogger("workflow");
const freshrss = createFreshRSSClient();
const summarizationConfigRepository =
  new DefaultSummarizationConfigRepository();

// ---------------------------------------------------------------------------
// スキーマ定義（ステップ間で受け渡すデータの形）
// ---------------------------------------------------------------------------

const articleSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  feedTitle: z.string(),
});

// カテゴリ単位の処理で各ステップが引き継いでいく状態。
// 処理不要と判断したら skipReason を入れ、後続ステップは何もせずに素通しする。
const categoryStateSchema = z.object({
  category: z.string(),
  articles: z.array(articleSchema),
  skipReason: z.string().nullable(),
});

const summarizedStateSchema = categoryStateSchema.extend({
  html: z.string().nullable(),
});

const categoryResultSchema = z.object({
  category: z.string(),
  status: z.enum(["sent", "skipped"]),
  articleCount: z.number(),
  skipReason: z.string().nullable(),
});

// ---------------------------------------------------------------------------
// カテゴリ単位のステップ
// ---------------------------------------------------------------------------

const fetchUnreadArticlesStep = createStep({
  id: "fetch-unread-articles",
  description: "FreshRSS からカテゴリの未読記事を取得する",
  inputSchema: z.object({ category: z.string() }),
  outputSchema: categoryStateSchema,
  execute: async ({ inputData }) => {
    const { category } = inputData;
    logger.info`Found folder: ${category}`;

    const articles = await freshrss.getUnreadArticles(category);
    if (articles.length === 0) {
      logger.info`No unread articles in ${category}. Skipping.`;
      return { category, articles, skipReason: "no unread articles" };
    }

    if (!getCategoryConfig(category)) {
      logger.warn`Category config not found for "${category}", skipping...`;
      return { category, articles, skipReason: "category config not found" };
    }

    return { category, articles, skipReason: null };
  },
});

const summarizeArticlesStep = createStep({
  id: "summarize-articles",
  description: "Agent に記事リストを渡し、メール本文の HTML を生成させる",
  inputSchema: categoryStateSchema,
  outputSchema: summarizedStateSchema,
  // execute の引数から mastra インスタンスを受け取り、登録済みの Agent を取り出せる
  execute: async ({ inputData, mastra }) => {
    if (inputData.skipReason) {
      return { ...inputData, html: null };
    }

    const { category, articles } = inputData;
    const categoryConfig = getCategoryConfig(category);
    if (!categoryConfig) {
      throw new Error(`Category config not found: ${category}`);
    }
    const summarizeConfig = summarizationConfigRepository.get(
      categoryConfig.summarizeConfigID
    );
    logger.info`Using summarization config: ${categoryConfig.summarizeConfigID}`;

    const articleList = articles
      .map(
        (article, index) =>
          `${index + 1}. [${article.feedTitle}] ${article.title}\n   URL: ${article.url}`
      )
      .join("\n\n");

    const prompt = `${summarizeConfig.prompt}

【記事リスト】
${articleList}`;

    // Agent に渡す RequestContext。Agent 側の model 関数がこの modelId を使う。
    const requestContext = new RequestContext<RssCuratorRequestContext>();
    requestContext.set("modelId", summarizeConfig.modelId);

    logger.info`Summarizing ${articles.length} articles with agent (${summarizeConfig.modelId})...`;
    const agent = mastra.getAgentById("rss-curator-agent");
    const response = await agent.generate(prompt, { requestContext });
    logger.info`Summarization complete. (${response.text.length} chars)`;

    return { ...inputData, html: response.text };
  },
});

const sendEmailStep = createStep({
  id: "send-email",
  description: "生成した HTML を SES でメール送信する",
  inputSchema: summarizedStateSchema,
  outputSchema: summarizedStateSchema,
  execute: async ({ inputData }) => {
    if (inputData.skipReason || inputData.html === null) {
      return inputData;
    }

    const { category, articles, html } = inputData;
    logger.info("Sending email via SES...");
    const title = `【${category}】本日のおすすめ記事！ (${articles.length}件)`;
    await sendEmail(title, html);
    logger.info("Email sent successfully");

    return inputData;
  },
});

const markAsReadStep = createStep({
  id: "mark-as-read",
  description: "メール送信済みの記事を FreshRSS で既読にする",
  inputSchema: summarizedStateSchema,
  outputSchema: categoryResultSchema,
  execute: async ({ inputData }) => {
    const { category, articles, skipReason } = inputData;
    if (skipReason) {
      return {
        category,
        status: "skipped" as const,
        articleCount: articles.length,
        skipReason,
      };
    }

    logger.info("Marking all articles as read...");
    await freshrss.markAsRead(articles.map((a) => a.id));
    logger.info("All articles marked as read");

    return {
      category,
      status: "sent" as const,
      articleCount: articles.length,
      skipReason: null,
    };
  },
});

// Workflow は Step として別の Workflow に組み込める（入れ子の Workflow）
const processCategoryWorkflow = createWorkflow({
  id: "process-category-workflow",
  description: "1 カテゴリ分の未読記事を要約してメール送信し、既読化する",
  inputSchema: z.object({ category: z.string() }),
  outputSchema: categoryResultSchema,
})
  .then(fetchUnreadArticlesStep)
  .then(summarizeArticlesStep)
  .then(sendEmailStep)
  .then(markAsReadStep)
  .commit();

// ---------------------------------------------------------------------------
// 全体の Workflow
// ---------------------------------------------------------------------------

const fetchCategoriesStep = createStep({
  id: "fetch-categories",
  description: "FreshRSS から自分のフォルダ（カテゴリ）一覧を取得する",
  inputSchema: z.object({}),
  // 後続の foreach に渡すため配列を返す
  outputSchema: z.array(z.object({ category: z.string() })),
  execute: async () => {
    logger.info("Fetching unread articles from FreshRSS...");
    const categories = await freshrss.getMyCategories();
    return categories.map((category) => ({ category }));
  },
});

const summarizeResultsStep = createStep({
  id: "summarize-results",
  description: "カテゴリごとの処理結果をまとめる",
  inputSchema: z.array(categoryResultSchema),
  outputSchema: z.object({
    results: z.array(categoryResultSchema),
    sentCount: z.number(),
  }),
  execute: async ({ inputData }) => {
    const sentCount = inputData.filter((r) => r.status === "sent").length;
    logger.info`Done! Sent ${sentCount} email(s).`;
    return { results: inputData, sentCount };
  },
});

export const summarizeRssWorkflow = createWorkflow({
  id: "summarize-rss-workflow",
  description:
    "FreshRSS の未読記事をカテゴリごとに AI で選定・要約してメール配信する",
  inputSchema: z.object({}),
  outputSchema: z.object({
    results: z.array(categoryResultSchema),
    sentCount: z.number(),
  }),
})
  .then(fetchCategoriesStep)
  // 元の実装と同じく 1 カテゴリずつ順番に処理する（concurrency のデフォルトは 1）
  .foreach(processCategoryWorkflow)
  .then(summarizeResultsStep)
  .commit();
