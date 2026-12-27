(function () {
  'use strict';

  const STATE_KEY = 'autofill_pro_state_v2';
  const SESSION_KEY = 'autofill_pro_active_session';
  const TEMP_PASSPORT_KEY = 'autofill_pro_temp_passport_ref';
  const BANGLADESH_VISA_URL = 'https://indianvisa-bangladesh.nic.in/visa/Registration';

  let appState = {
    currentUser: {
      name: 'Owner Account',
      email: 'owner@autofillpro.local',
      provider: 'google'
    },
    savedAccounts: [],
    credits: 20,
    ownerFreeMode: true,
    geminiApiKey: '',
    exportedCount: 0,
    importedCount: 0,
    profiles: [],
    selectedId: null
  };

  let showHiddenProfiles = false;
  let selectedProvider = 'google';
  let pendingBgdFile = null;
  let pendingPassportFile = null;
  let pendingPassportPrepared = null;

  const loginView = document.getElementById('loginView');
  const appContent = document.getElementById('appContent');
  const userNameText = document.getElementById('userNameText');
  const providerBadge = document.getElementById('providerBadge');
  const btnBalancePill = document.getElementById('btnBalancePill');
  const btnExtractBgd = document.getElementById('btnExtractBgd');
  const btnExtractPassport = document.getElementById('btnExtractPassport');
  const btnToggleHidden = document.getElementById('btnToggleHidden');
  const profileListEl = document.getElementById('profileList');
  const searchInput = document.getElementById('searchInput');
  const statusBanner = document.getElementById('statusBanner');
  const btnAutofill = document.getElementById('btnAutofill');
  const transferStats = document.getElementById('transferStats');

  function loadState() {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get([STATE_KEY, 'indian_visa_profiles_v1'], (res) => {
          if (res[STATE_KEY]) appState = Object.assign(appState, res[STATE_KEY]);
          else if (Array.isArray(res.indian_visa_profiles_v1) && res.indian_visa_profiles_v1.length > 0) {
            appState.profiles = res.indian_visa_profiles_v1;
          }
          resolve();
        });
      } else {
        try {
          const raw = localStorage.getItem(STATE_KEY);
          if (raw) appState = Object.assign(appState, JSON.parse(raw));
        } catch (_) {}
        resolve();
      }
    });
  }

  function saveState() {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ [STATE_KEY]: appState }, resolve);
      } else {
        localStorage.setItem(STATE_KEY, JSON.stringify(appState));
        resolve();
      }
    });
  }

  function setAutoSession(profileId) {
    return new Promise((resolve) => {
      chrome.storage.local.set({
        [SESSION_KEY]: { enabled: true, profileId, startedAt: Date.now() }
      }, resolve);
    });
  }

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[STATE_KEY] && changes[STATE_KEY].newValue) {
        appState = Object.assign(appState, changes[STATE_KEY].newValue);
        renderAuthView();
      }
    });
  }

  function openFullEditorTab(profileId) {
    chrome.tabs.create({ url: chrome.runtime.getURL(`edit.html?id=${encodeURIComponent(profileId)}`) });
  }

  function showStatus(msg, type = 'info') {
    statusBanner.textContent = msg;
    statusBanner.className = `status-banner ${type}`;
    statusBanner.classList.remove('hidden');
  }

  function renderAuthView() {
    if (!appState.currentUser) {
      appContent.classList.add('hidden');
      loginView.classList.remove('hidden');
      renderSavedAccounts();
      return;
    }
    loginView.classList.add('hidden');
    appContent.classList.remove('hidden');

    userNameText.textContent = appState.currentUser.name || appState.currentUser.email;
    const prov = appState.currentUser.provider || 'google';
    providerBadge.className = 'provider-badge ' + (prov === 'facebook' ? 'fb' : prov === 'google' ? 'google' : 'email');
    providerBadge.textContent = prov === 'facebook' ? 'f' : prov === 'google' ? 'G' : '@';

    if (appState.ownerFreeMode) {
      btnBalancePill.textContent = '∞ Free';
      btnBalancePill.classList.add('unlimited');
      btnExtractBgd.textContent = appState.geminiApiKey ? 'Extract Data (AI • Free)' : 'Extract Data (Owner Free)';
      btnExtractPassport.textContent = appState.geminiApiKey ? 'Scan Passport (AI • Free)' : 'Scan Passport (Owner Free)';
    } else {
      btnBalancePill.textContent = `৳${appState.credits}`;
      btnBalancePill.classList.remove('unlimited');
      btnExtractBgd.textContent = 'Extract Data (2 Credits)';
      btnExtractPassport.textContent = 'Scan Passport (1 Credit • 50% OFF)';
    }

    transferStats.textContent = `Exported: ${appState.exportedCount || 0} • Imported: ${appState.importedCount || 0}`;
    renderProfiles();
  }

  function renderSavedAccounts() {
    const wrap = document.getElementById('savedAccountsWrap');
    const list = document.getElementById('savedAccountsList');
    const accs = appState.savedAccounts || [];
    if (accs.length === 0) { wrap.classList.add('hidden'); return; }
    wrap.classList.remove('hidden');
    list.innerHTML = '';
    for (const acc of accs) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'saved-acc-chip';
      chip.textContent = `${acc.name} (${acc.provider})`;
      chip.addEventListener('click', async () => {
        appState.currentUser = acc;
        await saveState();
        renderAuthView();
      });
      list.appendChild(chip);
    }
  }

  document.querySelectorAll('.provider-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.provider-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedProvider = btn.dataset.provider;
    });
  });

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('loginName').value.trim();
    const email = document.getElementById('loginEmail').value.trim().toLowerCase();
    if (!name || !email) return;
    const user = { name, email, provider: selectedProvider };
    appState.currentUser = user;
    if (!appState.savedAccounts.some((a) => a.email === email)) {
      appState.savedAccounts.unshift(user);
      if (appState.savedAccounts.length > 5) appState.savedAccounts.pop();
    }
    await saveState();
    renderAuthView();
  });

  document.getElementById('btnLogout').addEventListener('click', async () => {
    if (appState.currentUser && !appState.savedAccounts.some((a) => a.email === appState.currentUser.email)) {
      appState.savedAccounts.unshift(appState.currentUser);
    }
    appState.currentUser = null;
    await saveState();
    renderAuthView();
  });

  // Recharge Modal
  const rechargeModal = document.getElementById('rechargeModal');
  const chkOwnerFreeMode = document.getElementById('chkOwnerFreeMode');
  function openRechargeModal() {
    chkOwnerFreeMode.checked = Boolean(appState.ownerFreeMode);
    rechargeModal.classList.remove('hidden');
  }
  document.getElementById('btnAddCredit').addEventListener('click', openRechargeModal);
  btnBalancePill.addEventListener('click', openRechargeModal);
  document.getElementById('btnCloseRecharge').addEventListener('click', () => rechargeModal.classList.add('hidden'));

  chkOwnerFreeMode.addEventListener('change', async () => {
    appState.ownerFreeMode = chkOwnerFreeMode.checked;
    await saveState();
    renderAuthView();
  });

  document.querySelectorAll('.pkg-card').forEach((card) => {
    card.addEventListener('click', async () => {
      const amount = parseInt(card.dataset.amount, 10) || 0;
      appState.credits = (appState.credits || 0) + amount;
      appState.ownerFreeMode = false;
      chkOwnerFreeMode.checked = false;
      await saveState();
      rechargeModal.classList.add('hidden');
      renderAuthView();
      showStatus(`✅ Added ৳${amount}! Balance: ৳${appState.credits}`, 'success');
    });
  });

  function chargeCredits(cost) {
    if (appState.ownerFreeMode) return true;
    if ((appState.credits || 0) < cost) {
      showStatus(`Insufficient balance (need ৳${cost}). Click "+ Add ৳" or enable Owner Free Mode.`, 'error');
      openRechargeModal();
      return false;
    }
    appState.credits -= cost;
    return true;
  }

  // Mode Switcher
  document.querySelectorAll('.mode-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const mode = btn.dataset.mode;
      document.getElementById('panelBgd').classList.toggle('active', mode === 'bgd');
      document.getElementById('panelPassport').classList.toggle('active', mode === 'passport');
    });
  });

  // BGD PDF Extraction (Offline Coordinate Parser + Optional Gemini Native A-to-Z PDF AI!)
  const bgdFileInput = document.getElementById('bgdFileInput');
  const bgdFileName = document.getElementById('bgdFileName');
  const bgdDropzone = document.getElementById('bgdDropzone');
  const pasteWrap = document.getElementById('pasteWrap');
  const rawTextInput = document.getElementById('rawTextInput');

  document.getElementById('btnTogglePaste').addEventListener('click', () => pasteWrap.classList.toggle('hidden'));
  bgdFileInput.addEventListener('change', () => {
    pendingBgdFile = bgdFileInput.files[0] || null;
    bgdFileName.textContent = pendingBgdFile ? pendingBgdFile.name : 'No file chosen';
  });
  bgdDropzone.addEventListener('dragover', (e) => { e.preventDefault(); bgdDropzone.classList.add('dragover'); });
  bgdDropzone.addEventListener('dragleave', () => bgdDropzone.classList.remove('dragover'));
  bgdDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    bgdDropzone.classList.remove('dragover');
    const f = e.dataTransfer.files[0];
    if (f) { pendingBgdFile = f; bgdFileName.textContent = f.name; }
  });

  btnExtractBgd.addEventListener('click', async () => {
    const pasted = rawTextInput.value.trim();
    if (!pendingBgdFile && !pasted) return showStatus('Please choose a BGD Visa Application PDF first.', 'error');
    if (!chargeCredits(2)) return;

    const prevLabel = btnExtractBgd.textContent;
    btnExtractBgd.textContent = 'Wait...';
    btnExtractBgd.disabled = true;

    try {
      let text = pasted, photoDataUrl = '', base64Pdf = '';
      if (pendingBgdFile) {
        const extracted = await PDFExtractor.extractPDFData(await pendingBgdFile.arrayBuffer());
        text = extracted.text;
        photoDataUrl = extracted.photoDataUrl || '';
        base64Pdf = extracted.base64Pdf || '';
      }

      const parsed = VisaParser.parseVisaText(text);
      const profile = parsed.profile;
      let totalCount = parsed.extractedCount;
      let usedAi = false;

      // If user configured a free Gemini API Key, run Native PDF A-to-Z AI extraction for 100% field accuracy!
      if (appState.geminiApiKey && base64Pdf) {
        try {
          btnExtractBgd.textContent = 'AI Reading PDF...';
          const aiRes = await PassportTools.extractBgdPdfWithGemini(base64Pdf, appState.geminiApiKey);
          for (const [k, v] of Object.entries(aiRes.fields || {})) {
            if (v !== undefined && v !== null && String(v).trim() !== '') {
              profile[k] = String(v).trim();
            }
          }
          totalCount = Math.max(totalCount, aiRes.extractedCount);
          usedAi = true;
        } catch (aiErr) {
          showStatus('AI PDF notice: ' + aiErr.message + ' — used offline parser.', 'info');
        }
      }

      if (photoDataUrl) profile.photoDataUrl = photoDataUrl;
      if (pendingBgdFile) {
        const fn = pendingBgdFile.name.toUpperCase();
        if (!profile.sourceApplicationId) {
          const fnBgd = fn.match(/\b(BGD[A-Z0-9]{6,15})\b/);
          if (fnBgd) profile.sourceApplicationId = fnBgd[1];
        }
        const inferredFromId = VisaParser.inferMissionFromBgdId(profile.sourceApplicationId || fn);
        if (inferredFromId) profile.indianMission = inferredFromId;
        if (fn.includes('ATTENDANT')) profile.visaType = 'MEDICAL ATTENDANT VISA';
        else if (fn.includes('MEDICAL')) profile.visaType = 'MEDICAL VISA';
        else if (fn.includes('DOUBLE')) profile.visaType = 'DOUBLE ENTRY';
        else if (fn.includes('BUSINESS')) profile.visaType = 'BUSINESS VISA';
        else if (fn.includes('STUDENT')) profile.visaType = 'STUDENT VISA';
        else if (fn.includes('TOURIST')) profile.visaType = 'TOURIST VISA';
      }
      if (!profile.givenName && !profile.surname && pendingBgdFile) {
        const cleanFile = pendingBgdFile.name.replace(/\.pdf$/i, '').replace(/TOURIST|MEDICAL|BUSINESS|VISA/ig, '').trim();
        if (cleanFile) profile.givenName = cleanFile.toUpperCase();
      }

      appState.profiles.unshift(profile);
      appState.selectedId = profile.id;
      await saveState();
      renderAuthView();

      const displayName = VisaParser.getDisplayName(profile).toUpperCase();
      showStatus(
        `✅ Saved "${displayName}" (${totalCount} fields${photoDataUrl ? ' + Photo' : ''}${usedAi ? ' via AI' : ''}).`,
        'success'
      );
      if (confirm(`Saved. Edit "${displayName}"?`)) openFullEditorTab(profile.id);
    } catch (err) {
      showStatus('PDF Error: ' + err.message, 'error');
    } finally {
      btnExtractBgd.disabled = false;
      btnExtractBgd.textContent = prevLabel;
      renderAuthView();
    }
  });

  // Passport Scan
  const passportFileInput = document.getElementById('passportFileInput');
  const passportFileName = document.getElementById('passportFileName');
  const passportPreviewWrap = document.getElementById('passportPreviewWrap');
  const passportPreviewImg = document.getElementById('passportPreviewImg');

  passportFileInput.addEventListener('change', async () => {
    pendingPassportFile = passportFileInput.files[0] || null;
    pendingPassportPrepared = null;
    passportFileName.textContent = pendingPassportFile ? pendingPassportFile.name : 'No file chosen';
    if (pendingPassportFile && pendingPassportFile.type.startsWith('image/')) {
      try {
        pendingPassportPrepared = await PassportTools.preparePassportImage(pendingPassportFile);
        passportPreviewImg.src = pendingPassportPrepared.dataUrl;
        passportPreviewWrap.classList.remove('hidden');
      } catch (_) { passportPreviewWrap.classList.add('hidden'); }
    } else {
      passportPreviewWrap.classList.add('hidden');
    }
  });

  btnExtractPassport.addEventListener('click', async () => {
    if (!pendingPassportFile) return showStatus('Please choose a Passport photo or PDF first.', 'error');
    if (!chargeCredits(1)) return;

    const prevLabel = btnExtractPassport.textContent;
    btnExtractPassport.textContent = 'Wait...';
    btnExtractPassport.disabled = true;

    try {
      let profile = VisaParser.createEmptyProfile();
      if (pendingPassportFile.name.toLowerCase().endsWith('.pdf')) {
        const extracted = await PDFExtractor.extractPDFData(await pendingPassportFile.arrayBuffer());
        profile = VisaParser.parseVisaText(extracted.text).profile;
        if (extracted.photoDataUrl) profile.photoDataUrl = extracted.photoDataUrl;
        if (appState.geminiApiKey && extracted.base64Pdf) {
          try {
            btnExtractPassport.textContent = 'AI Reading Passport PDF...';
            const aiRes = await PassportTools.extractPassportWithGemini(extracted.base64Pdf, 'application/pdf', appState.geminiApiKey);
            for (const [k, v] of Object.entries(aiRes.fields || {})) {
              if (v && String(v).trim()) profile[k] = String(v).trim();
            }
          } catch (_) {}
        }
      } else {
        if (!pendingPassportPrepared) pendingPassportPrepared = await PassportTools.preparePassportImage(pendingPassportFile);
        if (appState.geminiApiKey) {
          try {
            const { fields } = await PassportTools.extractPassportWithGemini(
              pendingPassportPrepared.base64, pendingPassportPrepared.mimeType, appState.geminiApiKey
            );
            for (const [k, v] of Object.entries(fields || {})) {
              if (v && String(v).trim()) profile[k] = String(v).trim();
            }
          } catch (ocrErr) {
            showStatus('OCR notice: ' + ocrErr.message, 'info');
          }
        }
        await new Promise((resolve) =>
          chrome.storage.local.set({ [TEMP_PASSPORT_KEY]: { profileId: profile.id, dataUrl: pendingPassportPrepared.dataUrl } }, resolve)
        );
      }
      if (!profile.givenName && !profile.surname) {
        profile.givenName = pendingPassportFile.name.replace(/\.[^.]+$/, '').toUpperCase();
      }
      appState.profiles.unshift(profile);
      appState.selectedId = profile.id;
      await saveState();
      renderAuthView();

      const displayName = VisaParser.getDisplayName(profile).toUpperCase();
      if (confirm(`Saved. Edit "${displayName}"?`)) openFullEditorTab(profile.id);
    } catch (err) {
      showStatus('Passport scan error: ' + err.message, 'error');
    } finally {
      btnExtractPassport.disabled = false;
      btnExtractPassport.textContent = prevLabel;
      renderAuthView();
    }
  });

  // Profile List
  btnToggleHidden.addEventListener('click', () => {
    showHiddenProfiles = !showHiddenProfiles;
    btnToggleHidden.textContent = showHiddenProfiles ? 'Hide Archived Profiles' : 'Show Hidden Profiles';
    renderProfiles();
  });

  document.getElementById('btnNewManual').addEventListener('click', async () => {
    const fresh = VisaParser.createEmptyProfile();
    appState.profiles.unshift(fresh);
    appState.selectedId = fresh.id;
    await saveState();
    renderProfiles();
    openFullEditorTab(fresh.id);
  });

  function renderProfiles() {
    const q = (searchInput.value || '').trim().toLowerCase();
    const visible = appState.profiles.filter((p) => {
      if (!showHiddenProfiles && p.hidden) return false;
      const name = VisaParser.getDisplayName(p).toLowerCase();
      const pass = (p.passportNumber || '').toLowerCase();
      const appId = (p.sourceApplicationId || '').toLowerCase();
      return !q || name.includes(q) || pass.includes(q) || appId.includes(q);
    });

    profileListEl.innerHTML = '';
    if (visible.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = appState.profiles.length === 0
        ? 'No profiles saved yet. Upload a BGD PDF, scan a Passport, or click "+ New".'
        : 'No matching visible profile found.';
      profileListEl.appendChild(empty);
      btnAutofill.disabled = true;
      return;
    }

    if (!appState.selectedId || !visible.some((p) => p.id === appState.selectedId)) {
      appState.selectedId = visible[0].id;
    }
    btnAutofill.disabled = !appState.selectedId;

    visible.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'profile-item' + (p.id === appState.selectedId ? ' selected' : '') + (p.hidden ? ' is-hidden' : '');

      const left = document.createElement('div');
      left.className = 'profile-left';
      if (p.photoDataUrl) {
        const av = document.createElement('img');
        av.src = p.photoDataUrl;
        av.className = 'profile-avatar';
        left.appendChild(av);
      }

      const info = document.createElement('div');
      info.className = 'profile-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'profile-name';
      nameEl.textContent = VisaParser.getDisplayName(p);

      const metaEl = document.createElement('div');
      metaEl.className = 'profile-meta';
      const parts = [];
      if (p.passportNumber) parts.push(p.passportNumber);
      if (p.indianMission) parts.push(p.indianMission.replace('BANGLADESH-', ''));
      if (p.hidden) parts.push('Hidden');
      metaEl.textContent = parts.join(' • ') || 'Click Edit to complete';

      info.appendChild(nameEl);
      info.appendChild(metaEl);
      left.appendChild(info);

      const actions = document.createElement('div');
      actions.className = 'profile-actions';

      const btnEdit = document.createElement('button');
      btnEdit.className = 'btn-edit';
      btnEdit.textContent = 'Edit';
      btnEdit.addEventListener('click', (e) => { e.stopPropagation(); openFullEditorTab(p.id); });

      const btnHide = document.createElement('button');
      btnHide.className = 'btn-hide';
      btnHide.textContent = p.hidden ? 'Show' : 'Hide';
      btnHide.addEventListener('click', async (e) => {
        e.stopPropagation();
        p.hidden = !p.hidden;
        await saveState();
        renderProfiles();
      });

      const btnDel = document.createElement('button');
      btnDel.className = 'btn-del';
      btnDel.textContent = 'Del';
      btnDel.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (confirm(`Delete "${VisaParser.getDisplayName(p)}"?`)) {
          appState.profiles = appState.profiles.filter((x) => x.id !== p.id);
          if (appState.selectedId === p.id) appState.selectedId = null;
          await saveState();
          renderProfiles();
          showStatus('Profile deleted.', 'info');
        }
      });

      actions.appendChild(btnEdit);
      actions.appendChild(btnHide);
      actions.appendChild(btnDel);

      row.appendChild(left);
      row.appendChild(actions);
      row.addEventListener('click', async () => {
        appState.selectedId = p.id;
        await saveState();
        renderProfiles();
      });
      profileListEl.appendChild(row);
    });
  }

  searchInput.addEventListener('input', renderProfiles);

  document.getElementById('btnOpenPortal').addEventListener('click', async () => {
    if (appState.selectedId) await setAutoSession(appState.selectedId);
    chrome.runtime.sendMessage({ type: 'OPEN_VISA_PORTAL', url: BANGLADESH_VISA_URL });
  });

  btnAutofill.addEventListener('click', async () => {
    const profile = appState.profiles.find((p) => p.id === appState.selectedId);
    if (!profile) return showStatus('Please select a profile first.', 'error');

    await setAutoSession(profile.id);

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const url = (tab && tab.url) ? tab.url.toLowerCase() : '';
      const isSupportedPage =
        url.includes('indianvisa') ||
        url.includes('ivacbd') ||
        url.includes('localhost') ||
        url.includes('127.0.0.1') ||
        url.startsWith('file:');

      if (!tab || !tab.id || !isSupportedPage) {
        showStatus('Opening Indian Visa Registration & starting Auto-Fill...', 'info');
        chrome.runtime.sendMessage({ type: 'OPEN_VISA_PORTAL', url: BANGLADESH_VISA_URL });
        return;
      }

      showStatus('Autofilling current page (Auto-Next Pages ON)...', 'info');
      const sendFill = () =>
        new Promise((resolve, reject) => {
          chrome.tabs.sendMessage(tab.id, { type: 'AUTOFILL_VISA_FORM', profile, autoNextPages: true }, (resp) => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else resolve(resp);
          });
        });

      let response;
      try {
        response = await sendFill();
      } catch (_) {
        await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content.js'] });
        response = await sendFill();
      }

      if (response && response.ok && response.filledCount > 0) {
        showStatus(`✅ Filled ${response.filledCount} field(s) on ${response.detectedPage}! Next steps will auto-fill automatically.`, 'success');
      } else {
        showStatus('No fields matched yet. Click ⚙ Settings → Scan Active Tab to inspect.', 'error');
      }
    } catch (err) {
      showStatus('Cannot access tab: ' + err.message, 'error');
    }
  });

  // Export / Import / Side Panel
  document.getElementById('btnExport').addEventListener('click', async () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), profiles: appState.profiles }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `autofill-pro-profiles-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    appState.exportedCount = (appState.exportedCount || 0) + appState.profiles.length;
    await saveState();
    renderAuthView();
    showStatus(`✅ Exported ${appState.profiles.length} profile(s).`, 'success');
  });

  const importFileInput = document.getElementById('importFileInput');
  document.getElementById('btnImport').addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', async () => {
    const file = importFileInput.files[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.profiles) ? parsed.profiles : []);
      let added = 0;
      for (const item of list) {
        const merged = Object.assign(VisaParser.createEmptyProfile(), item);
        if (!appState.profiles.some((p) => p.id === merged.id)) {
          appState.profiles.push(merged);
          added++;
        }
      }
      appState.importedCount = (appState.importedCount || 0) + added;
      await saveState();
      renderAuthView();
      showStatus(`✅ Imported ${added} new profile(s).`, 'success');
    } catch (err) {
      showStatus('Invalid JSON file: ' + err.message, 'error');
    }
    importFileInput.value = '';
  });

  document.getElementById('btnSidePanel').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_SIDE_PANEL' }, (resp) => {
      if (resp && resp.ok) window.close();
      else showStatus('Side Panel unavailable in this browser.', 'error');
    });
  });

  // Settings & Inspector
  const settingsModal = document.getElementById('settingsModal');
  const geminiApiKeyInput = document.getElementById('geminiApiKeyInput');
  const inspectorOutput = document.getElementById('inspectorOutput');
  function openSettingsModal() {
    geminiApiKeyInput.value = appState.geminiApiKey || '';
    settingsModal.classList.remove('hidden');
  }
  document.getElementById('btnOpenSettings').addEventListener('click', openSettingsModal);
  document.getElementById('btnOpenSettingsKey').addEventListener('click', openSettingsModal);
  document.getElementById('btnUserPill').addEventListener('click', openSettingsModal);
  document.getElementById('btnCloseSettings').addEventListener('click', () => settingsModal.classList.add('hidden'));

  document.getElementById('btnSaveSettings').addEventListener('click', async () => {
    appState.geminiApiKey = geminiApiKeyInput.value.trim();
    await saveState();
    settingsModal.classList.add('hidden');
    renderAuthView();
    showStatus('✅ Settings saved! BGD PDF & Passport will now use AI A-to-Z extraction.', 'success');
  });

  document.getElementById('btnScanPage').addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) return;
      const sendInspect = () =>
        new Promise((resolve, reject) => {
          chrome.tabs.sendMessage(tab.id, { type: 'INSPECT_PAGE_FIELDS' }, (resp) => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else resolve(resp);
          });
        });
      let resp;
      try {
        resp = await sendInspect();
      } catch (_) {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
        resp = await sendInspect();
      }
      if (resp && resp.fields) {
        inspectorOutput.textContent = resp.fields.length
          ? resp.fields.map((f, i) => `${i + 1}. <${f.tag} type="${f.type}"> id="${f.id}" name="${f.name}" | "${f.label}"`).join('\n')
          : 'No visible form inputs found on this page.';
      }
    } catch (err) {
      inspectorOutput.textContent = 'Error: ' + err.message;
    }
  });

  loadState().then(renderAuthView);
})();
