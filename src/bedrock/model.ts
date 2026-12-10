export const MODEL = {
  GPT_6_LUNA: {
    id: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
  },
} as const;

export type BedrockModelID = (typeof MODEL)[keyof typeof MODEL]["id"];
