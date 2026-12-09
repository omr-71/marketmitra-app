import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

import type { Lang } from "./crops";
import {
  buildProsodyOptions,
  conditionTextForSpeech,
  escapeSsmlText,
  type SpeechMood,
} from "./tts-speech-text";
import { findVoice, resolveEdgeVoice } from "./voices";

export type EdgeTtsRequest = {
  text: string;
  lang: Lang;
  voiceId?: string;
  mood?: SpeechMood;
  speed?: number;
};

export type EdgeTtsResult = {
  audio: Buffer;
  mime: "audio/mpeg";
  voiceName: string;
  voiceId: string;
};

/**
 * Synthesizes warm, human-like Indian neural speech using Microsoft Edge Neural TTS
 * (msedge-tts) at 24kHz 48kbps mono MP3 with zero API key or quota limits.
 */
export async function synthesizeEdgeSpeech(input: EdgeTtsRequest): Promise<EdgeTtsResult> {
  const conditioned = conditionTextForSpeech(input.text, input.lang);
  if (!conditioned) {
    throw new Error("No speakable text provided.");
  }

  const voice = findVoice(input.voiceId);
  const voiceName = resolveEdgeVoice(input.lang, voice.id);
  const prosody = buildProsodyOptions({
    ...(input.speed !== undefined ? { speed: input.speed } : {}),
    ...(input.mood !== undefined ? { mood: input.mood } : {}),
    rateOffset: voice.rateOffset,
    pitchOffsetHz: voice.pitchOffsetHz,
  });

  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10_000,
    synthesisTimeoutMs: 25_000,
  });

  try {
    await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeSsmlText(conditioned), prosody);

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: unknown) => {
        if (Buffer.isBuffer(chunk)) {
          chunks.push(chunk);
        } else if (chunk instanceof Uint8Array) {
          chunks.push(Buffer.from(chunk));
        }
      });
      audioStream.once("error", reject);
      audioStream.once("end", () => resolve());
    });

    const audio = Buffer.concat(chunks);
    if (audio.byteLength === 0) {
      throw new Error("Edge TTS returned empty audio.");
    }

    return {
      audio,
      mime: "audio/mpeg",
      voiceName,
      voiceId: voice.id,
    };
  } finally {
    tts.close();
  }
}
