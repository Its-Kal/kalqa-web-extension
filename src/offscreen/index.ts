import { saveRecording } from '../lib/storage';

let recorder: MediaRecorder | null = null;
let stream: MediaStream | null = null;
let chunks: BlobPart[] = [];
let recordingId = '';
let startedAt = 0;
let audioContext: AudioContext | null = null;

function pickMimeType(): string {
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate)) ?? '';
}

async function startRecording(streamId: string, nextRecordingId: string, includeAudio: boolean): Promise<void> {
  if (recorder && recorder.state !== 'inactive') throw new Error('Recorder is already running.');

  stream = await navigator.mediaDevices.getUserMedia({
    audio: includeAudio
      ? ({
          mandatory: {
            chromeMediaSource: 'tab',
            chromeMediaSourceId: streamId,
          },
        } as MediaTrackConstraints)
      : false,
    video: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: streamId,
      },
    } as MediaTrackConstraints,
  });

  if (includeAudio && stream.getAudioTracks().length) {
    audioContext = new AudioContext();
    const source = audioContext.createMediaStreamSource(stream);
    source.connect(audioContext.destination);
  }

  chunks = [];
  recordingId = nextRecordingId;
  startedAt = Date.now();
  const mimeType = pickMimeType();
  recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 5_000_000 } : undefined);
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  recorder.onerror = () => {
    chrome.runtime.sendMessage({ type: 'KALQA_RECORDING_ERROR', error: 'MediaRecorder reported an error.' });
  };
  recorder.start(1000);
}

async function stopRecording(): Promise<void> {
  if (!recorder || recorder.state === 'inactive') throw new Error('No active recorder found.');
  const activeRecorder = recorder;
  const activeStream = stream;
  const activeRecordingId = recordingId;
  const durationMs = Date.now() - startedAt;

  await new Promise<void>((resolve) => {
    activeRecorder.onstop = () => resolve();
    activeRecorder.stop();
  });

  const blob = new Blob(chunks, { type: activeRecorder.mimeType || 'video/webm' });
  const createdAt = new Date().toISOString();
  const fileName = `kalqa-${createdAt.replace(/[:.]/g, '-')}.webm`;
  await saveRecording({
    id: activeRecordingId,
    blob,
    fileName,
    createdAt,
    durationMs,
    size: blob.size,
  });

  activeStream?.getTracks().forEach((track) => track.stop());
  await audioContext?.close().catch(() => undefined);
  recorder = null;
  stream = null;
  chunks = [];
  audioContext = null;

  chrome.runtime.sendMessage({
    type: 'KALQA_RECORDING_SAVED',
    recording: { id: activeRecordingId, fileName, createdAt, durationMs, size: blob.size },
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  const type = (message as { type?: string }).type;

  if (type === 'KALQA_OFFSCREEN_START_RECORDING') {
    const { streamId, recordingId: nextRecordingId, includeAudio } = message as {
      streamId: string;
      recordingId: string;
      includeAudio?: boolean;
    };
    startRecording(streamId, nextRecordingId, Boolean(includeAudio))
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Start failed.' }));
    return true;
  }

  if (type === 'KALQA_OFFSCREEN_STOP_RECORDING') {
    stopRecording()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => {
        chrome.runtime.sendMessage({
          type: 'KALQA_RECORDING_ERROR',
          error: error instanceof Error ? error.message : 'Stop failed.',
        });
        sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Stop failed.' });
      });
    return true;
  }

  return false;
});
