// The one shape every text-to-speech vendor must fit. startMs = delay until the first sound.
export interface TextToSpeech {
  name: string;
  speak(text: string): Promise<{ startMs: number }>; // resolves when speaking finishes (or is stopped)
  stop(): void;
}
