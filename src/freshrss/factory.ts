// 設定に応じて本物 / モックの FreshRSS クライアントを返す

import type { IFreshRSSClient } from "./client.js";
import { FreshRSSClient } from "./freshrss.js";
import { MockFreshRSSClient } from "./mock.js";
import { config } from "../config.js";
import { createLogger } from "../logger.js";

const logger = createLogger("freshrss-factory");

export function createFreshRSSClient(): IFreshRSSClient {
  if (config.freshrss.useMock) {
    logger.info("Using mock FreshRSS client");
    return new MockFreshRSSClient();
  }
  return new FreshRSSClient();
}
