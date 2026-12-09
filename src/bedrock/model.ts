export const MODEL = {
  GPT_6_LUNA: {
    id: "us.openai.gpt-6-luna",
  },
} as const;

export type BedrockModelID = (typeof MODEL)[keyof typeof MODEL]["id"];
