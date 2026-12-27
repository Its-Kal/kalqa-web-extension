interface KalqaRecordingState {
  recording: boolean;
  tabId?: number;
  recordingId?: string;
  startedAt?: string;
}

let recordingState: KalqaRecordingState = { recording: false };

async function saveState(): Promise<void> {
  await chrome.storage.session.set({ kalqaKalqaRecordingState: recordingState });
}

async function loadState(): Promise<KalqaRecordingState> {
  const stored = await chrome.storage.session.get('kalqaKalqaRecordingState');
  if (stored.kalqaKalqaRecordingState) recordingState = stored.kalqaKalqaRecordingState as KalqaRecordingState;
  return recordingState;
}

async function ensureOffscreenDocument(): Promise<void> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  if (contexts.length > 0) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: 'Record the active tab for KalQA test evidence after the user presses Record.',
  });
}

async function sendToOffscreen(message: unknown): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Offscreen recorder did not respond.');
}

async function startRecording(tabId: number, includeAudio: boolean): Promise<KalqaRecordingState> {
  await loadState();
  if (recordingState.recording) throw new Error('A KalQA recording is already running.');
  await ensureOffscreenDocument();
  let streamId: string;
  try {
    streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/activeTab|invoked|permission|cannot be captured/i.test(message)) {
      throw new Error('Recording needs active-tab access. Click the KalQA toolbar icon on this tab, then press Record again.');
    }
    throw error;
  }
  const recordingId = `recording-${Date.now()}`;
  const response = (await sendToOffscreen({
    type: 'KALQA_OFFSCREEN_START_RECORDING',
    streamId,
    recordingId,
    includeAudio,
  })) as { ok?: boolean; error?: string } | undefined;
  if (!response?.ok) throw new Error(response?.error || 'Could not start tab recording.');

  recordingState = {
    recording: true,
    tabId,
    recordingId,
    startedAt: new Date().toISOString(),
  };
  await saveState();
  return recordingState;
}

async function stopRecording(): Promise<KalqaRecordingState> {
  await loadState();
  if (!recordingState.recording) return recordingState;
  const response = (await sendToOffscreen({ type: 'KALQA_OFFSCREEN_STOP_RECORDING' })) as
    | { ok?: boolean; error?: string }
    | undefined;
  if (!response?.ok) throw new Error(response?.error || 'Could not stop tab recording.');
  recordingState = { recording: false };
  await saveState();
  return recordingState;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
});

chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
});

chrome.action.onClicked.addListener(async (tab) => {
  if (tab.windowId !== undefined) {
    await chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  const type = (message as { type?: string }).type;

  if (type === 'KALQA_RECORDING_SAVED' || type === 'KALQA_RECORDING_ERROR') {
    recordingState = { recording: false };
    saveState().catch(() => undefined);
    return false;
  }

  if (type === 'KALQA_START_RECORDING') {
    const tabId = (message as { tabId?: number }).tabId;
    const includeAudio = Boolean((message as { includeAudio?: boolean }).includeAudio);
    if (!tabId) {
      sendResponse({ ok: false, error: 'No active tab selected for recording.' });
      return false;
    }
    startRecording(tabId, includeAudio)
      .then((state) => sendResponse({ ok: true, data: state }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Recording failed.' }));
    return true;
  }

  if (type === 'KALQA_STOP_RECORDING') {
    stopRecording()
      .then((state) => sendResponse({ ok: true, data: state }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Stop recording failed.' }));
    return true;
  }

  if (type === 'KALQA_RECORDING_STATUS') {
    loadState()
      .then((state) => sendResponse({ ok: true, data: state }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Status failed.' }));
    return true;
  }

  return false;
});
