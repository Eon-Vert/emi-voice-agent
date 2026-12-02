// The one shape every LLM vendor must fit. The rest of the app only ever talks to this.
export type ChatMessage = { role: "user" | "assistant"; text: string };

export interface LLM {
  name: string;
  reply(systemPrompt: string, history: ChatMessage[]): Promise<string>;
}
