/**
 * Rough token count for when a provider reports no usage: about four
 * characters per token for English. Always shown as an estimate.
 */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);
