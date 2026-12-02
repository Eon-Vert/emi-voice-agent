// The one shape every speech-to-text vendor must fit.
export interface SpeechToText {
  name: string;
  transcribe(audio: Blob, language?: string): Promise<string>;
}
