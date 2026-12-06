export const MODEL = {
  CLAUDE_HAIKU_5_5: {
    id: "us.anthropic.claude-haiku-5-5",
  },
} as const;

export type BedrockModelID = (typeof MODEL)[keyof typeof MODEL]["id"];
