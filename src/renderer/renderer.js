(function () {
  const api = window.clearMeta;
  if (!api) return;

  const state = {
    lang: localStorage.getItem('cm_lang') || 'ru',
    accent: localStorage.getItem('cm_accent') || 'blue',
    presets: null,
    translations: null,
    options: null,
    queue: [], // { id, path, name, size, kind, ext, status, outputPath, error }
    isProcessing: false,
    lastOutputDir: null,
  };

  // Elements
  const body = document.body;
  const dropZone = document.getElementById('dropZone');
  const queueList = document.getElementById('queueList');
  const queueCount = document.getElementById('queueCount');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const encoderBadge = document.getElementById('encoderBadge');
  const startBtn = document.getElementById('startBtn');
  const startBtnText = document.getElementById('startBtnText');
  const openOutputFolderBtn = document.getElementById('openOutputFolderBtn');

  const deviceProfileSelect = document.getElementById('deviceProfileSelect');
  const datePresetSelect = document.getElementById('datePresetSelect');
  const customDateWrap = document.getElementById('customDateWrap');
  const customDateInput = document.getElementById('customDateInput');

  const optDeepClean = document.getElementById('optDeepClean');
  const optReencodeVideo = document.getElementById('optReencodeVideo');
  const optFakeHash = document.getElementById('optFakeHash');
  const optAntiAi = document.getElementById('optAntiAi');
  const optPngToJpg = document.getElementById('optPngToJpg');

  const langToggleBtn = document.getElementById('langToggleBtn');
  const langLabel = document.getElementById('langLabel');

  const logsDrawer = document.getElementById('logsDrawer');
  const logsContent = document.getElementById('logsContent');
  const toggleLogsBtn = document.getElementById('toggleLogsBtn');
  const clearLogsBtn = document.getElementById('clearLogsBtn');
  const closeLogsBtn = document.getElementById('closeLogsBtn');

  const settingsModal = document.getElementById('settingsModal');
  const openSettingsBtn = document.getElementById('openSettingsBtn');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  const renameModeSelect = document.getElementById('renameModeSelect');
  const videoEncoderSelect = document.getElementById('videoEncoderSelect');
  const jpgQualityInput = document.getElementById('jpgQualityInput');
  const jpgQualityValue = document.getElementById('jpgQualityValue');
  const outputModeSelect = document.getElementById('outputModeSelect');
  const customOutputWrap = document.getElementById('customOutputWrap');
  const customOutputInput = document.getElementById('customOutputInput');
  const chooseOutputDirBtn = document.getElementById('chooseOutputDirBtn');
  const optSyncTimestamps = document.getElementById('optSyncTimestamps');

  const metaModal = document.getElementById('metaModal');
  const metaContent = document.getElementById('metaContent');
  const closeMetaBtn = document.getElementById('closeMetaBtn');
  const closeMetaFooterBtn = document.getElementById('closeMetaFooterBtn');

  function t() {
    return state.translations[state.lang] || state.translations.ru;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / 1024 ** exp).toFixed(exp === 0 ? 0 : 1)} ${units[exp]}`;
  }

  function appendLog(line) {
    const now = new Date().toTimeString().slice(0, 8);
    logsContent.textContent += `[${now}] ${line}\n`;
    logsContent.scrollTop = logsContent.scrollHeight;
  }

  function applyAccent(accent) {
    state.accent = accent;
    body.setAttribute('data-accent', accent);
    localStorage.setItem('cm_accent', accent);
    document.querySelectorAll('[data-accent-pick]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.accentPick === accent);
    });
  }

  function populateSelects() {
    const dict = t();
    const prevDevice = state.options.deviceProfile;
    deviceProfileSelect.innerHTML = '';
    Object.values(state.presets.deviceProfiles).forEach((prof) => {
      const opt = document.createElement('option');
      opt.value = prof.id;
      opt.textContent = prof.label[state.lang] || prof.label.en;
      deviceProfileSelect.appendChild(opt);
    });
    deviceProfileSelect.value = prevDevice;

    const prevDate = state.options.datePreset;
    datePresetSelect.innerHTML = '';
    Object.entries(dict.dateOptions).forEach(([key, label]) => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = label;
      datePresetSelect.appendChild(opt);
    });
    datePresetSelect.value = prevDate;
    customDateWrap.classList.toggle('hidden', prevDate !== 'custom');

    const prevRename = state.options.renameMode;
    renameModeSelect.innerHTML = '';
    Object.entries(dict.renameModes).forEach(([key, label]) => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = label;
      renameModeSelect.appendChild(opt);
    });
    renameModeSelect.value = prevRename;

    const prevEncoder = state.options.videoEncoder;
    videoEncoderSelect.innerHTML = '';
    Object.entries(dict.videoEncoders).forEach(([key, label]) => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = label;
      videoEncoderSelect.appendChild(opt);
    });
    videoEncoderSelect.value = prevEncoder;

    const prevOut = state.options.outputMode;
    outputModeSelect.innerHTML = '';
    Object.entries(dict.outputModes).forEach(([key, label]) => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = label;
      outputModeSelect.appendChild(opt);
    });
    outputModeSelect.value = prevOut;
    customOutputWrap.classList.toggle('hidden', prevOut !== 'custom');
  }

  function applyLanguage() {
    const dict = t();
    langLabel.textContent = state.lang.toUpperCase();
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) {
        el.textContent = dict[key];
      }
    });
    populateSelects();
    renderQueue();
    updateStatusBar();
  }

  function saveOptions() {
    localStorage.setItem('cm_options', JSON.stringify(state.options));
  }

  function syncOptionsFromUI() {
    state.options.deviceProfile = deviceProfileSelect.value;
    state.options.datePreset = datePresetSelect.value;
    state.options.customDate = customDateInput.value;
    state.options.deepClean = optDeepClean.checked;
    state.options.reencodeVideo = optReencodeVideo.checked;
    state.options.fakeHash = optFakeHash.checked;
    state.options.antiAi = optAntiAi.checked;
    state.options.pngToJpg = optPngToJpg.checked;
    state.options.renameMode = renameModeSelect.value;
    state.options.videoEncoder = videoEncoderSelect.value;
    state.options.jpgQuality = Number(jpgQualityInput.value);
    state.options.outputMode = outputModeSelect.value;
    state.options.customOutputDir = customOutputInput.value;
    state.options.syncFileTimestamps = optSyncTimestamps.checked;
    customDateWrap.classList.toggle('hidden', state.options.datePreset !== 'custom');
    customOutputWrap.classList.toggle('hidden', state.options.outputMode !== 'custom');
    jpgQualityValue.textContent = String(state.options.jpgQuality);
    saveOptions();
  }

  function hydrateUIWithOptions() {
    optDeepClean.checked = Boolean(state.options.deepClean);
    optReencodeVideo.checked = Boolean(state.options.reencodeVideo);
    optFakeHash.checked = Boolean(state.options.fakeHash);
    optAntiAi.checked = Boolean(state.options.antiAi);
    optPngToJpg.checked = Boolean(state.options.pngToJpg);
    customDateInput.value = state.options.customDate || '';
    jpgQualityInput.value = String(state.options.jpgQuality || 95);
    jpgQualityValue.textContent = String(state.options.jpgQuality || 95);
    customOutputInput.value = state.options.customOutputDir || '';
    optSyncTimestamps.checked = Boolean(state.options.syncFileTimestamps);
  }

  function updateStatusBar() {
    const dict = t();
    queueCount.textContent = String(state.queue.length);
    statusDot.classList.toggle('busy', state.isProcessing);
    statusText.textContent = state.isProcessing ? dict.statusWorking : dict.statusReady;
    startBtn.disabled = state.isProcessing || state.queue.length === 0;
    startBtnText.textContent = state.isProcessing ? dict.processingBtn : dict.startBtn;
    openOutputFolderBtn.disabled = !state.lastOutputDir;
  }

  function renderQueue() {
    const dict = t();
    queueList.innerHTML = '';
    if (state.queue.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'queue-empty';
      empty.textContent = dict.emptyQueue;
      queueList.appendChild(empty);
      updateStatusBar();
      return;
    }

    state.queue.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'queue-item';

      const left = document.createElement('div');
      left.className = 'queue-item-left';

      const badge = document.createElement('div');
      badge.className = 'item-type-badge';
      badge.textContent = item.kind === 'video' ? 'VID' : 'IMG';

      const meta = document.createElement('div');
      meta.className = 'item-meta';

      const nameEl = document.createElement('div');
      nameEl.className = 'item-name';
      nameEl.textContent = item.outputName || item.name;
      nameEl.title = item.outputPath || item.path;

      const subEl = document.createElement('div');
      subEl.className = 'item-sub';
      subEl.textContent = item.error
        ? `${formatBytes(item.size)} · ${item.error}`
        : `${formatBytes(item.size)} · ${item.path}`;

      meta.appendChild(nameEl);
      meta.appendChild(subEl);
      left.appendChild(badge);
      left.appendChild(meta);

      const right = document.createElement('div');
      right.className = 'queue-item-right';

      const pill = document.createElement('span');
      pill.className = `status-pill ${item.status}`;
      const statusMap = {
        pending: dict.statusPending,
        processing: dict.statusProcessing,
        done: dict.statusDone,
        error: dict.statusError,
      };
      pill.textContent = statusMap[item.status] || item.status;
      right.appendChild(pill);

      if (item.status === 'done' && item.outputPath) {
        const inspectBtn = document.createElement('button');
        inspectBtn.className = 'icon-action-btn';
        inspectBtn.type = 'button';
        inspectBtn.title = dict.inspectMeta;
        inspectBtn.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/></svg>';
        inspectBtn.addEventListener('click', () => inspectOutputFile(item.outputPath));

        const revealBtn = document.createElement('button');
        revealBtn.className = 'icon-action-btn';
        revealBtn.type = 'button';
        revealBtn.title = dict.revealInFinder;
        revealBtn.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
        revealBtn.addEventListener('click', () => api.revealInFolder(item.outputPath));

        right.appendChild(inspectBtn);
        right.appendChild(revealBtn);
      } else if (!state.isProcessing) {
        const removeBtn = document.createElement('button');
        removeBtn.className = 'icon-action-btn';
        removeBtn.type = 'button';
        removeBtn.innerHTML = '&times;';
        removeBtn.addEventListener('click', () => {
          state.queue = state.queue.filter((q) => q.id !== item.id);
          renderQueue();
        });
        right.appendChild(removeBtn);
      }

      row.appendChild(left);
      row.appendChild(right);
      queueList.appendChild(row);
    });

    updateStatusBar();
  }

  async function addInputPaths(rawPaths) {
    if (!rawPaths || rawPaths.length === 0) return;
    const discovered = await api.scanMediaPaths(rawPaths);
    let added = 0;
    const existing = new Set(state.queue.map((q) => q.path));
    for (const fileInfo of discovered) {
      if (existing.has(fileInfo.path)) continue;
      existing.add(fileInfo.path);
      state.queue.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        path: fileInfo.path,
        name: fileInfo.name,
        size: fileInfo.size,
        kind: fileInfo.kind,
        status: 'pending',
        outputPath: null,
        outputName: null,
        error: null,
      });
      added += 1;
    }
    if (added > 0) {
      appendLog(`Added ${added} media file(s) to queue`);
    }
    renderQueue();
  }

  async function inspectOutputFile(filePath) {
    metaContent.textContent = 'Loading...';
    metaModal.classList.remove('hidden');
    try {
      const data = await api.inspectMetadata(filePath);
      metaContent.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      metaContent.textContent = String(err.message || err);
    }
  }

  async function runQueue() {
    if (state.isProcessing || state.queue.length === 0) return;
    syncOptionsFromUI();
    state.isProcessing = true;
    updateStatusBar();

    for (const item of state.queue) {
      if (item.status === 'done') continue;
      item.status = 'processing';
      item.error = null;
      renderQueue();
      appendLog(`Processing: ${item.name}`);

      try {
        const result = await api.processFile(item.path, state.options);
        item.status = 'done';
        item.outputPath = result.outputPath;
        item.outputName = result.outputName;
        item.size = result.outputSize || item.size;
        state.lastOutputDir = result.outputDir;
        appendLog(
          `Done: ${result.outputName} (SHA-256: ${result.sha256.slice(0, 12)}..., encoder: ${result.encoderUsed || 'exiftool'})`
        );
      } catch (err) {
        item.status = 'error';
        item.error = err && err.message ? err.message : String(err);
        appendLog(`Error [${item.name}]: ${item.error}`);
      }
      renderQueue();
    }

    state.isProcessing = false;
    updateStatusBar();
  }

  // Event bindings
  document.querySelectorAll('[data-accent-pick]').forEach((btn) => {
    btn.addEventListener('click', () => applyAccent(btn.dataset.accentPick));
  });

  langToggleBtn.addEventListener('click', () => {
    state.lang = state.lang === 'ru' ? 'en' : 'ru';
    localStorage.setItem('cm_lang', state.lang);
    applyLanguage();
  });

  document.getElementById('pickFilesBtn').addEventListener('click', async () => {
    const paths = await api.pickFiles();
    await addInputPaths(paths);
  });

  document.getElementById('pickFolderBtn').addEventListener('click', async () => {
    const paths = await api.pickFolder();
    await addInputPaths(paths);
  });

  document.getElementById('clearQueueBtn').addEventListener('click', () => {
    if (state.isProcessing) return;
    state.queue = [];
    renderQueue();
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
  });

  dropZone.addEventListener('drop', async (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer?.files || []);
    const paths = files.map((f) => api.getPathForFile(f)).filter(Boolean);
    await addInputPaths(paths);
  });

  [
    deviceProfileSelect,
    datePresetSelect,
    customDateInput,
    optDeepClean,
    optReencodeVideo,
    optFakeHash,
    optAntiAi,
    optPngToJpg,
    renameModeSelect,
    videoEncoderSelect,
    jpgQualityInput,
    outputModeSelect,
    optSyncTimestamps,
  ].forEach((el) => {
    el.addEventListener('change', syncOptionsFromUI);
  });

  jpgQualityInput.addEventListener('input', () => {
    jpgQualityValue.textContent = jpgQualityInput.value;
  });

  startBtn.addEventListener('click', runQueue);

  openOutputFolderBtn.addEventListener('click', () => {
    if (state.lastOutputDir) api.openFolder(state.lastOutputDir);
  });

  toggleLogsBtn.addEventListener('click', () => {
    logsDrawer.classList.toggle('hidden');
  });
  closeLogsBtn.addEventListener('click', () => {
    logsDrawer.classList.add('hidden');
  });
  clearLogsBtn.addEventListener('click', () => {
    logsContent.textContent = '';
  });

  openSettingsBtn.addEventListener('click', () => settingsModal.classList.remove('hidden'));
  closeSettingsBtn.addEventListener('click', () => settingsModal.classList.add('hidden'));
  saveSettingsBtn.addEventListener('click', () => {
    syncOptionsFromUI();
    settingsModal.classList.add('hidden');
  });

  chooseOutputDirBtn.addEventListener('click', async () => {
    const dirs = await api.pickFolder();
    if (dirs && dirs.length > 0) {
      customOutputInput.value = dirs[0];
      syncOptionsFromUI();
    }
  });

  closeMetaBtn.addEventListener('click', () => metaModal.classList.add('hidden'));
  closeMetaFooterBtn.addEventListener('click', () => metaModal.classList.add('hidden'));

  async function init() {
    const bootstrap = await api.getBootstrap();
    state.presets = bootstrap.presets;
    state.translations = bootstrap.translations;
    let savedOptions = {};
    try {
      savedOptions = JSON.parse(localStorage.getItem('cm_options') || '{}');
    } catch {
      savedOptions = {};
    }
    state.options = { ...bootstrap.defaultOptions, ...savedOptions };
    encoderBadge.textContent = bootstrap.capabilitiesLabel;
    applyAccent(state.accent);
    hydrateUIWithOptions();
    applyLanguage();
    appendLog(`Initialized (${bootstrap.capabilitiesLabel})`);
  }

  init();
})();
