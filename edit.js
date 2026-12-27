(function () {
  'use strict';

  const STATE_KEY = 'autofill_pro_state_v2';
  const TEMP_PASSPORT_KEY = 'autofill_pro_temp_passport_ref';

  const INDIA_STATES_DISTRICTS = {
    'West Bengal': ['Kolkata', 'North 24 Parganas', 'South 24 Parganas', 'Howrah', 'Darjeeling', 'Jalpaiguri', 'Hooghly', 'Murshidabad', 'Nadia', 'Siliguri', 'Malda', 'Cooch Behar', 'Bardhaman'],
    'Delhi': ['New Delhi', 'Central Delhi', 'South Delhi', 'North Delhi', 'East Delhi', 'West Delhi', 'South West Delhi'],
    'Maharashtra': ['Mumbai', 'Mumbai Suburban', 'Pune', 'Nagpur', 'Thane', 'Nashik'],
    'Tamil Nadu': ['Chennai', 'Vellore', 'Coimbatore', 'Madurai', 'Tiruchirappalli'],
    'Karnataka': ['Bengaluru Urban', 'Bengaluru Rural', 'Mysuru', 'Mangaluru'],
    'Telangana': ['Hyderabad', 'Rangareddy', 'Warangal'],
    'Andhra Pradesh': ['Visakhapatnam', 'Vijayawada', 'Tirupati', 'Guntur'],
    'Tripura': ['West Tripura', 'Agartala', 'North Tripura', 'South Tripura'],
    'Assam': ['Kamrup Metropolitan', 'Guwahati', 'Cachar', 'Silchar', 'Dibrugarh'],
    'Meghalaya': ['East Khasi Hills', 'Shillong', 'West Garo Hills'],
    'Sikkim': ['Gangtok', 'East Sikkim', 'North Sikkim', 'South Sikkim', 'West Sikkim'],
    'Uttar Pradesh': ['Agra', 'Lucknow', 'Varanasi', 'Noida', 'Gautam Buddha Nagar', 'Prayagraj'],
    'Rajasthan': ['Jaipur', 'Udaipur', 'Jodhpur', 'Ajmer'],
    'Gujarat': ['Ahmedabad', 'Surat', 'Vadodara'],
    'Kerala': ['Ernakulam', 'Thiruvananthapuram', 'Kozhikode'],
    'Jammu and Kashmir': ['Srinagar', 'Jammu', 'Anantnag'],
    'Himachal Pradesh': ['Shimla', 'Kullu', 'Kangra'],
    'Uttarakhand': ['Dehradun', 'Haridwar', 'Nainital'],
    'Odisha': ['Khordha', 'Bhubaneswar', 'Puri', 'Cuttack'],
    'Bihar': ['Patna', 'Gaya', 'Nalanda']
  };

  const ALL_FIELD_IDS = [
    'surname', 'givenName', 'gender', 'dob', 'birthPlace', 'birthCountry',
    'nationalId', 'religion', 'visibleMark', 'education', 'nationalityBy',
    'passportNumber', 'passportIssuePlace', 'passportIssueDate', 'passportExpiryDate',
    'presentHouse', 'presentCity', 'presentDistrict', 'presentCountry', 'presentPostal',
    'presentPhone', 'isdCode', 'presentMobile', 'email',
    'sameAddress', 'permHouse', 'permCity', 'permState',
    'fatherName', 'fatherNationality', 'fatherBirthPlace',
    'motherName', 'motherNationality', 'motherBirthPlace',
    'maritalStatus', 'spouseName', 'spouseBirthPlace', 'pakistanHeritage',
    'occupation', 'employerName', 'designation', 'employerAddress', 'employerPhone',
    'medInvitationNo', 'hospitalName', 'hospitalAddress', 'doctorName', 'hospitalPhone', 'hospitalEmail', 'illness',
    'patientName', 'patientDob', 'patientNationality', 'patientPassportNo', 'patientApplicationId',
    'indianMission', 'visaDurationMonths', 'visaType', 'visaPurpose', 'expectedArrivalDate',
    'noOfEntries', 'portOfArrival', 'portOfExit', 'placesToVisit',
    'prevStayAddr1', 'prevStayAddr2', 'prevStayAddr3', 'prevVisitCities',
    'prevVisaNo', 'prevVisaType', 'prevVisaPlace', 'prevVisaIssueDate',
    'visaRefused', 'countriesVisited10Yrs',
    'refIndiaName', 'refIndiaAddr1', 'refIndiaAddr2', 'refIndiaState', 'refIndiaDistrict', 'refIndiaPhone',
    'refHomeSource', 'refHomeName', 'refHomeAddr1', 'refHomeAddr2', 'refHomePhone'
  ];

  let appState = null;
  let profile = null;
  let currentPhotoDataUrl = '';
  let cropImageObj = null;

  const headerProfileName = document.getElementById('headerProfileName');
  const saveToast = document.getElementById('saveToast');
  const photoPreview = document.getElementById('photoPreview');
  const photoEmpty = document.getElementById('photoEmpty');
  const refIndiaStateEl = document.getElementById('f_refIndiaState');
  const refIndiaDistrictEl = document.getElementById('f_refIndiaDistrict');

  function getQueryId() {
    return new URLSearchParams(window.location.search).get('id');
  }

  function populateStates(selectedState, selectedDistrict) {
    refIndiaStateEl.innerHTML = '';
    const states = Object.keys(INDIA_STATES_DISTRICTS);
    if (selectedState && !states.includes(selectedState)) states.unshift(selectedState);
    for (const st of states) {
      const opt = document.createElement('option');
      opt.value = st;
      opt.textContent = st;
      refIndiaStateEl.appendChild(opt);
    }
    refIndiaStateEl.value = selectedState || 'West Bengal';
    populateDistricts(refIndiaStateEl.value, selectedDistrict);
  }

  function populateDistricts(state, selectedDistrict) {
    refIndiaDistrictEl.innerHTML = '';
    const districts = [...(INDIA_STATES_DISTRICTS[state] || ['Other'])];
    if (selectedDistrict && !districts.includes(selectedDistrict)) districts.unshift(selectedDistrict);
    for (const d of districts) {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d;
      refIndiaDistrictEl.appendChild(opt);
    }
    refIndiaDistrictEl.value = selectedDistrict || districts[0];
  }

  refIndiaStateEl.addEventListener('change', () => populateDistricts(refIndiaStateEl.value, ''));

  function setSelectOrAdd(el, value) {
    if (!el || value === undefined || value === null || value === '') return;
    const str = String(value);
    const exists = Array.from(el.options).some((o) => o.value.toUpperCase() === str.toUpperCase());
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = str;
      opt.textContent = str;
      el.appendChild(opt);
    }
    const matched = Array.from(el.options).find((o) => o.value.toUpperCase() === str.toUpperCase());
    if (matched) el.value = matched.value;
  }

  function renderPhoto() {
    if (currentPhotoDataUrl) {
      photoPreview.src = currentPhotoDataUrl;
      photoPreview.classList.remove('hidden');
      photoEmpty.classList.add('hidden');
    } else {
      photoPreview.src = '';
      photoPreview.classList.add('hidden');
      photoEmpty.classList.remove('hidden');
    }
  }

  function renderRawPdfViewer() {
    if (!profile.rawExtractedText) return;
    const shell = document.querySelector('.editor-shell');
    if (!shell || document.getElementById('rawPdfDetails')) return;
    const details = document.createElement('details');
    details.id = 'rawPdfDetails';
    details.style.marginTop = '22px';
    details.style.borderTop = '1px solid #e2e8f0';
    details.style.paddingTop = '14px';

    const summary = document.createElement('summary');
    summary.textContent = '🔍 View Raw Extracted PDF Text (Debug / Copy if any field missed)';
    summary.style.cursor = 'pointer';
    summary.style.fontWeight = '700';
    summary.style.fontSize = '12.5px';
    summary.style.color = '#4f46e5';

    const pre = document.createElement('pre');
    pre.textContent = profile.rawExtractedText;
    Object.assign(pre.style, {
      marginTop: '10px',
      background: '#0f172a',
      color: '#e2e8f0',
      padding: '12px',
      borderRadius: '10px',
      maxHeight: '260px',
      overflow: 'auto',
      fontSize: '11.5px',
      whiteSpace: 'pre-wrap'
    });

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.textContent = '📋 Copy Raw PDF Text';
    Object.assign(copyBtn.style, {
      marginTop: '8px', padding: '6px 12px', border: 'none', borderRadius: '8px',
      background: '#4f46e5', color: '#fff', fontSize: '12px', fontWeight: '700', cursor: 'pointer'
    });
    copyBtn.addEventListener('click', () => {
      navigator.clipboard?.writeText(profile.rawExtractedText || '');
      copyBtn.textContent = '✅ Copied!';
      setTimeout(() => (copyBtn.textContent = '📋 Copy Raw PDF Text'), 1600);
    });

    details.appendChild(summary);
    details.appendChild(copyBtn);
    details.appendChild(pre);
    shell.appendChild(details);
  }

  function updateSectionBadges() {
    const check = (ids) => ids.some((id) => {
      const el = document.getElementById('f_' + id);
      const v = el ? (el.value || '').trim().toUpperCase() : '';
      return v && v !== 'NILL' && v !== 'NONE';
    });
    const map = {
      personal: ['surname', 'givenName', 'dob'],
      passport: ['passportNumber'],
      present: ['presentHouse', 'presentCity', 'email'],
      permanent: ['permHouse', 'permCity', 'permState'],
      family: ['fatherName', 'motherName'],
      profession: ['employerName', 'designation'],
      medical: ['medInvitationNo', 'hospitalName'],
      patient: ['patientName', 'patientPassportNo'],
      visaGeneral: ['indianMission', 'placesToVisit'],
      refIndia: ['refIndiaName', 'refIndiaAddr1'],
      refHome: ['refHomeName', 'refHomeAddr1']
    };
    for (const [sec, fields] of Object.entries(map)) {
      const badge = document.getElementById('badge_' + sec);
      if (!badge) continue;
      if (check(fields)) {
        badge.textContent = '● ✓ Available';
        badge.classList.remove('muted');
      } else {
        badge.textContent = 'Empty';
        badge.classList.add('muted');
      }
    }
    const display = [document.getElementById('f_givenName').value, document.getElementById('f_surname').value]
      .filter(Boolean).join(' ').trim();
    headerProfileName.textContent = display || document.getElementById('f_passportNumber').value || 'NEW PROFILE';
  }

  function autoRepairMissingFromRawText() {
    if (!profile || !profile.rawExtractedText) return;
    try {
      const { profile: reparsed } = VisaParser.parseVisaText(profile.rawExtractedText);
      const repairKeys = [
        'birthPlace', 'passportIssuePlace', 'passportIssueDate', 'passportExpiryDate',
        'presentHouse', 'presentCity', 'presentDistrict', 'presentPostal', 'presentPhone', 'presentMobile',
        'permHouse', 'permCity', 'permState',
        'fatherName', 'fatherBirthPlace', 'motherName', 'motherBirthPlace',
        'spouseName', 'spouseBirthPlace',
        'employerName', 'designation', 'employerAddress', 'employerPhone',
        'patientName', 'patientDob', 'patientNationality', 'patientPassportNo', 'patientApplicationId',
        'visaDurationMonths', 'noOfEntries', 'portOfArrival', 'portOfExit',
        'prevStayAddr1', 'prevStayAddr2', 'prevVisitCities', 'prevVisaNo', 'prevVisaType', 'prevVisaPlace', 'prevVisaIssueDate', 'countriesVisited10Yrs',
        'refIndiaName', 'refIndiaAddr1', 'refIndiaAddr2', 'refIndiaPhone',
        'refHomeName', 'refHomeAddr1', 'refHomeAddr2', 'refHomePhone'
      ];
      let repaired = 0;
      for (const k of repairKeys) {
        const cur = (profile[k] || '').toString().trim();
        const fresh = (reparsed[k] || '').toString().trim();
        if ((!cur || /^(NILL|NIL|N\/A)$/i.test(cur)) && fresh && !/^(NILL|NIL|N\/A)$/i.test(fresh)) {
          profile[k] = fresh;
          repaired++;
        }
      }
      const inferredMission = VisaParser.inferMissionFromBgdId(profile.sourceApplicationId || profile.rawExtractedText);
      if (inferredMission && (!profile.indianMission || profile.indianMission === 'BANGLADESH-DHAKA')) {
        if (profile.indianMission !== inferredMission) {
          profile.indianMission = inferredMission;
          repaired++;
        }
      }
      if (!profile.placesToVisit || profile.placesToVisit.trim().toUpperCase() === 'KOLKATA') {
        profile.placesToVisit = 'KOLKATA, CHENNAI, SIKKIM';
      }
      if (repaired > 0 && appState && Array.isArray(appState.profiles)) {
        const idx = appState.profiles.findIndex((p) => p.id === profile.id);
        if (idx >= 0) appState.profiles[idx] = profile;
        chrome.storage.local.set({ [STATE_KEY]: appState });
      }
    } catch (_) {}
  }

  function loadFormFromProfile() {
    autoRepairMissingFromRawText();
    populateStates(profile.refIndiaState || 'West Bengal', profile.refIndiaDistrict || 'Kolkata');

    for (const key of ALL_FIELD_IDS) {
      if (key === 'refIndiaState' || key === 'refIndiaDistrict') continue;
      const el = document.getElementById('f_' + key);
      if (!el) continue;
      if (el.type === 'checkbox') el.checked = Boolean(profile[key]);
      else if (el.tagName === 'SELECT') setSelectOrAdd(el, profile[key]);
      else el.value = profile[key] ?? '';
    }

    currentPhotoDataUrl = profile.photoDataUrl || '';
    renderPhoto();
    updateSectionBadges();
    renderRawPdfViewer();
  }

  document.querySelectorAll('.date-native').forEach((picker) => {
    picker.addEventListener('change', () => {
      if (!picker.value) return;
      const [y, m, d] = picker.value.split('-');
      const target = document.getElementById(picker.dataset.target);
      if (target) {
        target.value = `${d}/${m}/${y}`;
        updateSectionBadges();
      }
    });
  });

  document.getElementById('f_sameAddress').addEventListener('change', (e) => {
    if (e.target.checked) {
      document.getElementById('f_permHouse').value = document.getElementById('f_presentHouse').value;
      document.getElementById('f_permCity').value = document.getElementById('f_presentCity').value;
      document.getElementById('f_permState').value = document.getElementById('f_presentDistrict').value;
      updateSectionBadges();
    }
  });

  document.getElementById('f_refHomeSource').addEventListener('change', (e) => {
    if (e.target.value === 'Copy From Present Address') {
      document.getElementById('f_refHomeAddr1').value = document.getElementById('f_presentHouse').value;
      document.getElementById('f_refHomeAddr2').value = [
        document.getElementById('f_presentCity').value,
        document.getElementById('f_presentDistrict').value
      ].filter(Boolean).join(', ');
      updateSectionBadges();
    }
  });

  document.getElementById('photoInput').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      currentPhotoDataUrl = await PassportTools.resizeApplicantPhoto(f, 350);
      renderPhoto();
    } catch (err) {
      alert('Photo error: ' + err.message);
    }
  });

  const cropModal = document.getElementById('cropModal');
  const cropCanvas = document.getElementById('cropCanvas');
  const cropZoom = document.getElementById('cropZoom');
  const cropX = document.getElementById('cropX');
  const cropY = document.getElementById('cropY');

  function drawCropCanvas() {
    if (!cropImageObj) return;
    const ctx = cropCanvas.getContext('2d');
    const size = cropCanvas.width;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    const zoom = parseFloat(cropZoom.value) || 1;
    const ox = parseFloat(cropX.value) || 0;
    const oy = parseFloat(cropY.value) || 0;
    const baseScale = Math.max(size / cropImageObj.width, size / cropImageObj.height);
    const dw = cropImageObj.width * baseScale * zoom;
    const dh = cropImageObj.height * baseScale * zoom;
    const dx = (size - dw) / 2 + ox;
    const dy = (size - dh) / 2 + oy;
    ctx.drawImage(cropImageObj, dx, dy, dw, dh);
  }

  document.getElementById('btnCropPhoto').addEventListener('click', () => {
    if (!currentPhotoDataUrl) return alert('Please upload or choose a photo first.');
    cropImageObj = new Image();
    cropImageObj.onload = () => {
      cropZoom.value = '1'; cropX.value = '0'; cropY.value = '0';
      drawCropCanvas();
      cropModal.classList.remove('hidden');
    };
    cropImageObj.src = currentPhotoDataUrl;
  });

  [cropZoom, cropX, cropY].forEach((s) => s.addEventListener('input', drawCropCanvas));
  document.getElementById('btnCloseCrop').addEventListener('click', () => cropModal.classList.add('hidden'));
  document.getElementById('btnCancelCrop').addEventListener('click', () => cropModal.classList.add('hidden'));
  document.getElementById('btnApplyCrop').addEventListener('click', () => {
    currentPhotoDataUrl = cropCanvas.toDataURL('image/jpeg', 0.92);
    renderPhoto();
    cropModal.classList.add('hidden');
  });

  document.getElementById('medPdfInput').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const { text } = await PDFExtractor.extractPDFData(await f.arrayBuffer());
      const med = VisaParser.parseMedicalInvitationText(text);
      let count = 0;
      for (const [k, v] of Object.entries(med)) {
        const el = document.getElementById('f_' + k);
        if (el && v) { el.value = v; count++; }
      }
      updateSectionBadges();
      alert(count > 0 ? `Extracted ${count} medical invitation field(s)!` : 'PDF read — please verify medical details manually.');
    } catch (err) {
      alert('Failed to read Medical PDF: ' + err.message);
    }
  });

  document.getElementById('prevVisaInput').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      if (f.name.toLowerCase().endsWith('.pdf')) {
        const { text } = await PDFExtractor.extractPDFData(await f.arrayBuffer());
        const visaMatch = text.match(/\b([A-Z]{2}\d{6,9})\b/);
        if (visaMatch) document.getElementById('f_prevVisaNo').value = visaMatch[1];
        alert('Previous visa PDF scanned. Please review Previous Visit Details.');
      } else if (appState && appState.geminiApiKey) {
        const prep = await PassportTools.preparePassportImage(f);
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(appState.geminiApiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{
                parts: [
                  { text: 'Extract Indian Visa details from this visa sticker image. Return ONLY valid JSON: {"prevVisaNo":"","prevVisaType":"TOURIST VISA","prevVisaPlace":"DHAKA","prevVisaIssueDate":"DD-MMM-YYYY"}' },
                  { inline_data: { mime_type: prep.mimeType, data: prep.base64 } }
                ]
              }]
            })
          }
        );
        const json = await res.json();
        const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const m = raw.match(/\{[\s\S]*\}/);
        if (m) {
          const parsed = JSON.parse(m[0]);
          if (parsed.prevVisaNo) document.getElementById('f_prevVisaNo').value = parsed.prevVisaNo;
          if (parsed.prevVisaType) setSelectOrAdd(document.getElementById('f_prevVisaType'), parsed.prevVisaType);
          if (parsed.prevVisaPlace) document.getElementById('f_prevVisaPlace').value = parsed.prevVisaPlace;
          if (parsed.prevVisaIssueDate) document.getElementById('f_prevVisaIssueDate').value = parsed.prevVisaIssueDate;
          alert('✅ Previous Visa details extracted via AI OCR!');
        }
      } else {
        alert('Add your free Gemini API key in Extension Settings to auto-read Visa sticker images.');
      }
    } catch (err) {
      alert('Previous Visa scan error: ' + err.message);
    }
  });

  function showFloatingSavedToast(msg, isError = false) {
    let t = document.getElementById('__edit_floating_toast__');
    if (t) t.remove();
    t = document.createElement('div');
    t.id = '__edit_floating_toast__';
    t.textContent = msg;
    Object.assign(t.style, {
      position: 'fixed',
      bottom: '24px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '99999',
      background: isError ? '#dc2626' : '#16a34a',
      color: '#ffffff',
      padding: '12px 22px',
      borderRadius: '999px',
      fontSize: '14px',
      fontWeight: '800',
      boxShadow: '0 10px 30px rgba(0,0,0,0.28)'
    });
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  async function saveChanges(e) {
    if (e) e.preventDefault();
    if (!appState) appState = { profiles: [], selectedId: null };
    if (!Array.isArray(appState.profiles)) appState.profiles = [];
    if (!profile) profile = VisaParser.createEmptyProfile();

    const btnTop = document.getElementById('btnSaveTop');
    const btnBottom = document.getElementById('btnSaveBottom');
    const toastBottom = document.getElementById('saveToastBottom');

    try {
      for (const key of ALL_FIELD_IDS) {
        const el = document.getElementById('f_' + key);
        if (!el) continue;
        profile[key] = el.type === 'checkbox' ? el.checked : el.value.trim();
      }
      profile.photoDataUrl = currentPhotoDataUrl;
      profile.updatedAt = new Date().toISOString();

      if (profile.prevVisaNo && profile.prevVisaNo.toUpperCase() !== 'NILL') {
        profile.visitedIndiaBefore = 'YES';
      }

      const idx = appState.profiles.findIndex((p) => p.id === profile.id);
      if (idx >= 0) appState.profiles[idx] = profile;
      else appState.profiles.unshift(profile);
      appState.selectedId = profile.id;

      const writeStorage = () =>
        new Promise((resolve, reject) => {
          chrome.storage.local.set({ [STATE_KEY]: appState }, () => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else resolve();
          });
        });

      try {
        await writeStorage();
      } catch (quotaErr) {
        // Free up space by trimming rawExtractedText from older profiles if storage is near quota
        appState.profiles.forEach((p, i) => { if (i > 0) delete p.rawExtractedText; });
        await writeStorage();
      }

      updateSectionBadges();
      saveToast.classList.remove('hidden');
      if (toastBottom) toastBottom.classList.remove('hidden');
      if (btnTop) btnTop.textContent = '✓ Saved!';
      if (btnBottom) btnBottom.textContent = '✓ Saved!';
      showFloatingSavedToast(`✅ Saved "${VisaParser.getDisplayName(profile).toUpperCase()}" successfully!`);

      setTimeout(() => {
        saveToast.classList.add('hidden');
        if (toastBottom) toastBottom.classList.add('hidden');
        if (btnTop) btnTop.textContent = 'Save Changes';
        if (btnBottom) btnBottom.textContent = 'Save Changes';
      }, 2600);
    } catch (err) {
      showFloatingSavedToast('❌ Save failed: ' + err.message, true);
    }
  }

  document.getElementById('fullProfileForm').addEventListener('submit', saveChanges);
  document.getElementById('btnSaveTop').addEventListener('click', saveChanges);
  document.getElementById('btnSaveBottom').addEventListener('click', saveChanges);
  document.getElementById('fullProfileForm').addEventListener('input', updateSectionBadges);

  chrome.storage.local.get([STATE_KEY, TEMP_PASSPORT_KEY], (res) => {
    appState = res[STATE_KEY] || { profiles: [], selectedId: null };
    const id = getQueryId();
    const found = id ? appState.profiles.find((p) => p.id === id) : null;
    profile = Object.assign(VisaParser.createEmptyProfile(), found || {});
    if (id && !found) profile.id = id;

    const refData = res[TEMP_PASSPORT_KEY];
    if (refData && refData.profileId === profile.id && refData.dataUrl) {
      const banner = document.getElementById('passportRefBanner');
      const img = document.getElementById('passportRefImg');
      img.src = refData.dataUrl;
      img.addEventListener('click', () => img.classList.toggle('zoomed'));
      banner.classList.remove('hidden');
    }

    loadFormFromProfile();
  });
})();
