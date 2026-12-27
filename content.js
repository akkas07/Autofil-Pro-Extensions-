/**
 * Autofill Pro — Indian Visa Content Script (v4.0)
 * Complete professional suite for https://indianvisa-bangladesh.nic.in/visa/* & indianvisaonline.gov.in/visa/*
 *
 * v4.0 Features:
 * - Tricolor Floating Widget (Indian Flag gradient, draggable) with:
 *   • Auto-detected Temporary Application ID + 1-Click COPY button
 *   • BGD / PASS profile tabs + Profile dropdown
 *   • "Fill Form" (green) & "Next Page >" (purple) buttons
 *   • Quick utility links (Status Check, Print Form, Partial Form, Edit Profile)
 * - "Start Application" Modal on Registration page (verify Mission + Email + 1-click Visa Type: Tourist / Double Entry / Medical Patient / Medical Attendant / Others)
 * - Auto-fills "Visiting India for*" dropdown on Registration!
 * - Auto-fills Steps 1, 2, 3, 4 (including Parents Previous Nationality, Previous Visit normalized dates, India & BD References, Stay Details) & Step 5 (Additional Questions + Declaration checkbox)
 * - Interactive "Applicant Photo" Modal on Upload Photograph page (Preview, Change Photo, Auto-Crop 350x350, Completely Upload Photo!)
 * - Strictly skips all CAPTCHA fields (focuses CAPTCHA box for manual entry).
 */
(function () {
  'use strict';

  if (window.__AUTOFILL_PRO_V437_LOADED__) return;
  window.__AUTOFILL_PRO_V437_LOADED__ = true;

  const STATE_KEY = 'autofill_pro_state_v2';
  const SESSION_KEY = 'autofill_pro_active_session';
  const HOTELS_KEY = 'autofill_pro_saved_hotels_v1';

  const DEFAULT_HOTELS = [
    { id: 'h1', name: 'THE OBEROI GRAND, KOLKATA', addr1: '15, JAWAHARLAL NEHRU RD DHARMATALA', addr2: '700013', state: 'West Bengal', district: 'Kolkata', phone: '913322492323' },
    { id: 'h2', name: 'VISHAL HOTEL, NEW DELHI', addr1: '1596, MAIN BAZAR, PAHARGANJ', addr2: '110055', state: 'Delhi', district: 'Central Delhi', phone: '911123584444' },
    { id: 'h3', name: 'HOTEL FALCON VIEW, DARJEELING', addr1: 'GANDHI ROAD, DARJEELING', addr2: '734101', state: 'West Bengal', district: 'Darjeeling', phone: '913542254444' },
    { id: 'h4', name: 'THE PARK CHENNAI, CHENNAI', addr1: '601, ANNA SALAI, CHENNAI', addr2: '600006', state: 'Tamil Nadu', district: 'Chennai', phone: '914442676000' },
    { id: 'h5', name: 'APOLLO HOSPITALS, CHENNAI', addr1: '21, GREAMS LANE, OFF GREAMS ROAD', addr2: '600006', state: 'Tamil Nadu', district: 'Chennai', phone: '914428293333' },
    { id: 'h6', name: 'CMC HOSPITAL, VELLORE', addr1: 'IDA SCUDDER ROAD, VELLORE', addr2: '632004', state: 'Tamil Nadu', district: 'Vellore', phone: '914162281000' }
  ];

  // ==================== HELPERS ====================
  function normalize(str) {
    return (str || '').toString().toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  }

  function cleanLabelText(str) {
    return (str || '')
      .replace(/\*+/g, ' ')
      .replace(/\(DD\/MM\/YYYY\)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isRealValue(v) {
    if (v === undefined || v === null) return false;
    const s = String(v).trim().toUpperCase();
    return (
      s !== '' && s !== 'NILL' && s !== 'NIL' && s !== 'N/A' && s !== 'NA' &&
      s !== '/RANK' && s !== 'RANK' && s !== 'NUMBER' && s !== '( DD/MM/YYYY )'
    );
  }

  function normalizeDateDDMMYYYY(str) {
    if (!str) return '';
    const m = String(str).match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/);
    if (m) {
      let y = m[3];
      if (y.length === 2) y = (parseInt(y, 10) > 35 ? '19' : '20') + y;
      return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${y}`;
    }
    const months = {
      JAN: '01', JANUARY: '01', FEB: '02', FEBRUARY: '02', MAR: '03', MARCH: '03',
      APR: '04', APRIL: '04', MAY: '05', JUN: '06', JUNE: '06',
      JUL: '07', JULY: '07', AUG: '08', AUGUST: '08', SEP: '09', SEPT: '09', SEPTEMBER: '09',
      OCT: '10', OCTOBER: '10', NOV: '11', NOVEMBER: '11', DEC: '12', DECEMBER: '12'
    };
    const m2 = String(str).toUpperCase().match(/(\d{1,2})[\-\s\/\.]*([A-Z]{3,9})[\-\s\/\.]*(\d{4})/);
    if (m2 && months[m2[2]]) {
      return `${m2[1].padStart(2, '0')}/${months[m2[2]]}/${m2[3]}`;
    }
    return String(str).trim();
  }

  function isBlankOrDatePlaceholder(val) {
    const s = (val || '').trim();
    return !s || /^\(\s*dd\s*\/\s*mm\s*\/\s*yyyy\s*\)$/i.test(s);
  }

  function getElementRightHint(el) {
    if (!el) return '';
    const td = el.closest('td');
    if (td && td.nextElementSibling) {
      return cleanLabelText(td.nextElementSibling.textContent);
    }
    let node = el;
    for (let depth = 0; depth < 3 && node && node !== document.body; depth++) {
      let next = node.nextElementSibling;
      while (next) {
        if (!next.querySelector('input, select, textarea')) {
          const txt = cleanLabelText(next.textContent);
          if (txt && txt.length >= 2 && txt.length < 200) return txt;
        }
        next = next.nextElementSibling;
      }
      node = node.parentElement;
    }
    return '';
  }

  function getMobileFallback(p) {
    if (isRealValue(p.presentMobile)) return String(p.presentMobile).trim().replace(/^\+?880/, '').replace(/^0/, '');
    if (isRealValue(p.presentPhone)) {
      const d = String(p.presentPhone).replace(/\D/g, '');
      if (/^(?:880)?0?1[3-9]\d{8}$/.test(d)) return d.replace(/^(?:880)?0?/, '');
    }
    return '';
  }

  function getDisplayName(p) {
    return [p.givenName, p.surname].filter(Boolean).join(' ').trim() || p.passportNumber || 'Unnamed Applicant';
  }

  function getBirthPlaceFallback(p) {
    for (const cand of [p.birthPlace, p.permState, p.permCity, p.presentDistrict, p.presentCity]) {
      if (isRealValue(cand)) return String(cand).trim();
    }
    return '';
  }

  function inferMissionFromProfile(profile) {
    // 1. Check BGD code (SB/SY/SV/S=Sylhet, CH/CV/C=Chittagong, DW/DH/DB/D=Dhaka, KH/K=Khulna, RA/R=Rajshahi)
    const idCandidates = [profile.sourceApplicationId, profile.rawExtractedText || ''].join(' ');
    const bgdMatch = idCandidates.match(/\bBGD([A-Z]{2})[A-Z0-9]{4,12}\b/i) || idCandidates.match(/\bBGD([SDCKR])[A-Z0-9]{5,12}\b/i);
    if (bgdMatch) {
      const code = bgdMatch[1].toUpperCase();
      const twoMap = {
        SB: 'BANGLADESH-SYLHET', SY: 'BANGLADESH-SYLHET', SV: 'BANGLADESH-SYLHET',
        CG: 'BANGLADESH-CHITTAGONG', CH: 'BANGLADESH-CHITTAGONG', CV: 'BANGLADESH-CHITTAGONG', CB: 'BANGLADESH-CHITTAGONG',
        DW: 'BANGLADESH-DHAKA', DH: 'BANGLADESH-DHAKA', DB: 'BANGLADESH-DHAKA', DV: 'BANGLADESH-DHAKA',
        KH: 'BANGLADESH-KHULNA', KV: 'BANGLADESH-KHULNA', KB: 'BANGLADESH-KHULNA',
        RA: 'BANGLADESH-RAJSHAHI', RV: 'BANGLADESH-RAJSHAHI', RB: 'BANGLADESH-RAJSHAHI'
      };
      const oneMap = {
        S: 'BANGLADESH-SYLHET', D: 'BANGLADESH-DHAKA', C: 'BANGLADESH-CHITTAGONG',
        K: 'BANGLADESH-KHULNA', R: 'BANGLADESH-RAJSHAHI'
      };
      const inferred = twoMap[code] || oneMap[code[0]];
      if (inferred && (!profile.indianMission || profile.indianMission === 'BANGLADESH-DHAKA')) {
        return inferred;
      }
    }
    return profile.indianMission || 'BANGLADESH-DHAKA';
  }

  function getTodayDDMMYYYY() {
    const today = new Date();
    return `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
  }

  function getSafeArrivalDate(raw) {
    // On Registration, always default cleanly to today's date (DD/MM/YYYY) if missing or past
    if (window.location.href.toLowerCase().includes('registration')) {
      return getTodayDDMMYYYY();
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (raw) {
      const norm = normalizeDateDDMMYYYY(raw);
      const m = norm.match(/(\d{2})\/(\d{2})\/(\d{4})/);
      if (m) {
        const dt = new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
        if (!isNaN(dt.getTime()) && dt >= today) return norm;
      }
    }
    return getTodayDDMMYYYY();
  }

  function extractTempApplicationId() {
    const txt = document.body?.innerText || '';
    const m = txt.match(/Temporary\s*Application\s*ID\s*[:\-]?\s*([A-Z0-9]{10,20})/i);
    return m ? m[1].toUpperCase() : '';
  }

  function getElementLabel(el) {
    if (!el) return '';
    if (el.id) {
      const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl && lbl.textContent.trim()) return cleanLabelText(lbl.textContent);
    }
    const parentLabel = el.closest('label');
    if (parentLabel) {
      const txt = cleanLabelText(parentLabel.textContent);
      if (txt) return txt;
    }
    const td = el.closest('td');
    if (td && td.previousElementSibling) {
      const prevText = cleanLabelText(td.previousElementSibling.textContent);
      if (prevText && prevText.length < 160) return prevText;
    }
    let node = el;
    for (let depth = 0; depth < 3 && node && node !== document.body; depth++) {
      let prev = node.previousElementSibling;
      while (prev) {
        if (!prev.querySelector('input, select, textarea')) {
          const txt = cleanLabelText(prev.textContent);
          if (txt && txt.length >= 2 && txt.length < 180) return txt;
        }
        prev = prev.previousElementSibling;
      }
      node = node.parentElement;
    }
    const rowBox = el.closest('tr, .row, .form-group, .form_row');
    if (rowBox) {
      const firstCell = rowBox.querySelector('td:first-child, .col-1, .col-md-4, .col-sm-4, .label');
      if (firstCell && !firstCell.contains(el)) {
        const txt = cleanLabelText(firstCell.textContent);
        if (txt && txt.length >= 2 && txt.length < 200) return txt;
      }
      if (el.type === 'radio' || el.type === 'checkbox') {
        const rowTxt = cleanLabelText(rowBox.textContent);
        if (rowTxt && rowTxt.length < 260) return rowTxt;
      }
    }
    if (el.tagName === 'SELECT' && el.options && el.options.length > 0) {
      const firstOpt = cleanLabelText(el.options[0].text);
      if (firstOpt) return firstOpt;
    }
    return cleanLabelText(el.getAttribute('aria-label') || el.placeholder || el.title || '');
  }

  function isCaptchaElement(el) {
    const sig = `${el.id || ''} ${el.name || ''} ${el.placeholder || ''} ${getElementLabel(el)}`.toLowerCase();
    return /captcha|access\s*code|security\s*code|verify\s*code|captchacode|enter\s*above\s*text|above\s*text/.test(sig);
  }

  function isElementVisible(el) {
    if (!el || el.disabled || el.type === 'hidden') return false;
    if (el.closest('#__autofill_pro_bar__, #__afp_start_modal__, #__afp_photo_modal__, #__afp_ref_modal__, #__afp_doc_modal__')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function dispatchFieldEvents(el, skipFocus = false) {
    if (!skipFocus) el.dispatchEvent(new Event('focus', { bubbles: true }));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('keyup', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  function highlightElement(el) {
    const prevOutline = el.style.outline;
    const prevBg = el.style.backgroundColor;
    el.style.outline = '2px solid #16a34a';
    el.style.backgroundColor = '#f0fdf4';
    setTimeout(() => {
      el.style.outline = prevOutline;
      el.style.backgroundColor = prevBg;
    }, 2000);
  }

  function setSelectValue(selectEl, targetValue) {
    if (!targetValue || !selectEl || selectEl.tagName !== 'SELECT') return false;
    const normTarget = normalize(targetValue);
    if (!normTarget) return false;
    const options = Array.from(selectEl.options).filter(
      (o) => o.value !== '' && o.value !== '-1' && !/^select\b/i.test(o.text.trim())
    );
    if (options.length === 0) return false;

    const aliases = {
      MALE: ['M', 'MALE'],
      FEMALE: ['F', 'FEMALE'],
      TRANSGENDER: ['X', 'T', 'TRANSGENDER'],
      '1': ['1', 'S', 'SINGLE', 'UNMARRIED'],
      SINGLE: ['1', 'S', 'SINGLE', 'UNMARRIED'],
      '0': ['0', 'M', 'MARRIED'],
      MARRIED: ['0', 'M', 'MARRIED'],
      DOUBLE: ['D', 'DOUBLE'],
      MULTIPLE: ['M', 'MULTIPLE'],
      BANGLADESH: ['BGD', 'BANGLADESH', 'BANGLADESHI'],
      BANGLADESHI: ['BGD', 'BANGLADESH', 'BANGLADESHI'],
      'BY BIRTH': ['BIRTH', 'BY BIRTH'],
      NATURALIZATION: ['NATURALIZATION', 'NATURALISATION'],
      YES: ['Y', 'YES'],
      NO: ['N', 'NO'],
      'BUSINESS PERSON': ['BUSINESS', 'BUSINESS PERSON', 'BUSINESSMAN'],
      'TOURIST VISA': ['TOURIST VISA T1', 'TOURIST VISA', 'TOURIST'],
      'DOUBLE ENTRY': ['DOUBLE ENTRY', 'TRANSIT', 'DOUBLE'],
      'MEDICAL VISA': ['MEDICAL VISA', 'MEDICAL PATIENT', 'MEDICAL'],
      'MEDICAL ATTENDANT VISA': ['MEDICAL ATTENDANT', 'MEDICAL ATTENDANT VISA']
    };
    const candidates = aliases[normTarget] || [normTarget];

    for (const cand of candidates) {
      const exact = options.find((o) => normalize(o.value) === cand || normalize(o.text) === cand);
      if (exact) {
        if (selectEl.value !== exact.value) {
          selectEl.value = exact.value;
          dispatchFieldEvents(selectEl, true);
        }
        highlightElement(selectEl);
        return true;
      }
    }

    // Prefer prefix / contains match
    for (const cand of candidates) {
      const starts = options.find((o) => normalize(o.text).startsWith(cand) || normalize(o.text).includes(cand));
      if (starts) {
        if (selectEl.value !== starts.value) {
          selectEl.value = starts.value;
          dispatchFieldEvents(selectEl, true);
        }
        highlightElement(selectEl);
        return true;
      }
    }

    const tokens = normTarget.split(' ').filter((t) => t.length >= 3);
    let bestOpt = null, bestScore = 0;
    for (const opt of options) {
      const normOpt = normalize(opt.text);
      const normVal = normalize(opt.value);
      if (normOpt.includes(normTarget) || normTarget.includes(normOpt) || normVal === normTarget) {
        bestOpt = opt; bestScore = 100; break;
      }
      let score = 0;
      for (const tok of tokens) if (normOpt.includes(tok)) score += tok.length;
      if (score > bestScore && score >= 4) { bestScore = score; bestOpt = opt; }
    }

    if (bestOpt) {
      if (selectEl.value !== bestOpt.value) {
        selectEl.value = bestOpt.value;
        dispatchFieldEvents(selectEl, true);
      }
      highlightElement(selectEl);
      return true;
    }
    return false;
  }

  function setInputValue(el, value) {
    if (value === undefined || value === null || value === '') return false;
    if (isCaptchaElement(el)) return false;

    const tag = el.tagName.toUpperCase();
    const type = (el.type || '').toLowerCase();

    if (tag === 'SELECT') return setSelectValue(el, value);

    if (type === 'checkbox') {
      const want = Boolean(value) && value !== 'NO' && value !== 'No' && value !== 'false';
      if (el.checked !== want) {
        el.click();
        if (el.checked !== want) {
          el.checked = want;
          dispatchFieldEvents(el, true);
        }
      }
      highlightElement(el);
      return true;
    }

    if (type === 'radio') {
      const normVal = normalize(value);
      const wantYes = normVal === 'YES' || normVal === 'Y' || normVal === 'TRUE';
      const wantNo = normVal === 'NO' || normVal === 'N' || normVal === 'FALSE' || normVal === 'NILL';
      const group = el.name
        ? Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(el.name)}"]`))
        : [el];

      const getRadioChoiceText = (r) => {
        const parts = [];
        if (r.id) {
          const forLbl = document.querySelector(`label[for="${CSS.escape(r.id)}"]`);
          if (forLbl) parts.push(forLbl.textContent);
        }
        if (r.nextSibling && r.nextSibling.nodeType === 3) parts.push(r.nextSibling.textContent);
        if (r.nextElementSibling && !r.nextElementSibling.querySelector('input')) parts.push(r.nextElementSibling.textContent);
        const parentLbl = r.closest('label');
        if (parentLbl) parts.push(parentLbl.textContent);
        return normalize(parts.join(' '));
      };

      for (const r of group) {
        const rv = normalize(r.value);
        const rid = (r.id || '').toLowerCase();
        const choiceTxt = getRadioChoiceText(r);
        const isYes = rv === 'Y' || rv === 'YES' || rv === '1' || rv === 'TRUE' || choiceTxt === 'YES' || /\byes\b/i.test(choiceTxt);
        const isNo = rv === 'N' || rv === 'NO' || rv === '0' || rv === '2' || rv === 'FALSE' || choiceTxt === 'NO' || /\bno\b/i.test(choiceTxt) || /(?:_|-)no$|_2$/i.test(rid);
        if ((wantYes && isYes) || (wantNo && isNo) || rv === normVal || choiceTxt === normVal) {
          if (!r.checked) {
            r.click();
            if (!r.checked) r.checked = true;
            dispatchFieldEvents(r, true);
          }
          highlightElement(r);
          return true;
        }
      }
      // Fallback for 2-radio Yes/No group where option 1 is Yes and option 2 is No
      if (group.length === 2) {
        const targetRadio = wantNo ? group[1] : (wantYes ? group[0] : null);
        if (targetRadio) {
          if (!targetRadio.checked) {
            targetRadio.click();
            if (!targetRadio.checked) targetRadio.checked = true;
            dispatchFieldEvents(targetRadio, true);
          }
          highlightElement(targetRadio);
          return true;
        }
      }
      return false;
    }

    const wasReadOnly = el.readOnly;
    if (wasReadOnly) el.readOnly = false;
    let strVal = String(value);
    if (el.maxLength && el.maxLength > 0 && strVal.length > el.maxLength) {
      strVal = strVal.slice(0, el.maxLength).trim();
    }
    const nativeSetter = Object.getOwnPropertyDescriptor(
      tag === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype,
      'value'
    )?.set;
    if (nativeSetter) nativeSetter.call(el, strVal);
    else el.value = strVal;
    dispatchFieldEvents(el, true);
    if (wasReadOnly) el.readOnly = true;
    const dp = document.getElementById('ui-datepicker-div');
    if (dp) dp.style.display = 'none';
    highlightElement(el);
    return true;
  }

  function resizeImageFileToSquare(file, size = 350) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image'));
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, size, size);
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = Math.max(0, (img.height - minSide) * 0.2);
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.92));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function attachApplicantPhoto(photoDataUrl, clickUploadBtn = false) {
    if (!photoDataUrl || !photoDataUrl.startsWith('data:image/')) return false;
    const pageText = (document.body?.innerText || '').toLowerCase();
    const url = window.location.href.toLowerCase();
    if (pageText.includes('document upload') || pageText.includes('format pdf') || url.includes('uploaddoc')) {
      return false;
    }
    const fileInputs = Array.from(document.querySelectorAll('input[type="file"]')).filter(isElementVisible);
    const target = fileInputs.find((inp) => {
      const sig = `${inp.id || ''} ${inp.name || ''} ${inp.accept || ''} ${getElementLabel(inp)}`.toLowerCase();
      if (/pdf/.test(sig) && !/image|jpg|jpeg|photo/.test(sig)) return false;
      return /photo|image|pic|upload/.test(sig) || fileInputs.length === 1;
    });
    if (!target) return false;
    try {
      const arr = photoDataUrl.split(',');
      const mime = (arr[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
      const bstr = atob(arr[1]);
      let n = bstr.length;
      const u8 = new Uint8Array(n);
      while (n--) u8[n] = bstr.charCodeAt(n);
      const file = new File([u8], 'applicant-photo.jpg', { type: mime });
      const dt = new DataTransfer();
      dt.items.add(file);
      target.files = dt.files;
      dispatchFieldEvents(target, true);
      highlightElement(target);

      if (clickUploadBtn) {
        setTimeout(() => {
          const btns = Array.from(document.querySelectorAll('input[type="submit"], button, input[type="button"]'))
            .filter(isElementVisible);
          const upBtn = btns.find((b) => /upload\s*photo|save\s*and\s*continue|upload/i.test((b.value || b.textContent || '').trim()));
          if (upBtn) upBtn.click();
        }, 350);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  // ==================== FIELD MAPPING RULES ====================
  const FIELD_RULES = [
    // Step 1: Registration (exact live DOM IDs verified on indianvisa-bangladesh.nic.in/visa/Registration)
    { get: (p) => p.countryApplyingFrom || 'BANGLADESH', wave: 1, selectors: ['#countryname_id', '#country_id', '#countrycode', '#country', '[name="appl.countryname"]', '[name="countrycode"]', '[name="country_id"]', '[name="country"]', '[name="appl.country"]'], labelPatterns: [/applying\s*visa\s*from/i, /select\s*country/i] },
    { get: (p) => inferMissionFromProfile(p), wave: 2, selectors: ['#missioncode_id', '#missioncode', '#mission_id', '#mission', '[name="appl.missioncode"]', '[name="missioncode"]', '[name="missioncode_id"]', '[name="mission"]'], labelPatterns: [/indian\s*mission/i, /select\s*mission/i] },
    { get: (p) => p.nationality || 'BANGLADESH', wave: 2, selectors: ['#nationality_id', '#nationality', '[name="appl.nationality"]', '[name="nationality"]', '[name="nationality_id"]'], labelPatterns: [/nationality\s*\/\s*region/i, /select\s*nationality/i, /^nationality$/i] },
    { get: (p) => p.dob, wave: 1, selectors: ['#dob_id', '#dob', '[name="appl.birthdate"]', '[name="dob"]', '[name="dob_id"]', '#birthdate'], labelPatterns: [/date\s*of\s*birth/i] },
    // Fill Email ID FIRST, then Re-enter Email ID SECOND so NIC's "Email ids do not match" check always passes!
    { get: (p) => p.email, wave: 1, selectors: ['#email_id', '#email', '[name="appl.email"]', '[name="email"]'], labelPatterns: [/^email\s*id$/i, /^email\s*address$/i, /^email$/i] },
    { get: (p) => p.email, wave: 1, selectors: ['#email_re_id', '#reemail_id', '#reemail', '[name="appl.email_re"]', '[name="reemail"]', '[name="re_email"]', '[name="confirm_email"]'], labelPatterns: [/re-?enter\s*email/i, /confirm\s*email/i] },
    { get: (p) => getSafeArrivalDate(p.expectedArrivalDate), wave: 1, selectors: ['#jouryney_id', '#journeydate', '#journeydate_id', '#expected_arrival_date', '#expecteddate', '#arrival_date', '#arrival_date_id', '#doj', '[name="appl.journeydate"]', '[name="journeydate"]', '[name="expected_arrival_date"]'], labelPatterns: [/expected\s*date\s*of\s*(?:arrival|journey)/i, /date\s*of\s*arrival/i] },
    { get: (p) => p.visaType || 'TOURIST VISA', wave: 3, selectors: ['#visa_type_id', '#visa_type', '#visa_service', '#visaservice_id', '[name="visa_type"]', '[name="visa_service"]', '[name="appl.visa_type"]'], labelPatterns: [/visiting\s*india\s*for/i, /visa\s*type/i, /type\s*of\s*visa/i, /visa\s*service/i] },
    { get: (p) => p.visaPurpose || 'TOURISM', wave: 3, selectors: ['#purpose_id', '#purpose', '[name="purpose"]', '[name="appl.purpose"]', '#visa_subtype'], labelPatterns: [/^purpose/i, /visa\s*sub\s*type/i] },

    // Step 2: Personal & Passport
    { get: (p) => p.surname, wave: 1, selectors: ['#surname', '[name="appl.surname"]', '[name="surname"]'], labelPatterns: [/surname/i, /last\s*name/i] },
    { get: (p) => p.givenName, wave: 1, selectors: ['#given_name', '#applname', '[name="appl.applname"]', '[name="given_name"]'], labelPatterns: [/given\s*name/i, /first\s*name/i] },
    { get: (p) => p.gender, wave: 1, selectors: ['#gender', '#sex', '[name="appl.sex"]', '[name="sex"]'], labelPatterns: [/^gender/i, /^sex$/i] },
    { get: (p) => getBirthPlaceFallback(p), wave: 1, selectors: ['#birth_place', '#appl_birth_place', '#birthplace', '[name="appl.birth_place"]', '[name="appl.birthplace"]', '[name="birth_place"]'], labelPatterns: [/town\s*\/\s*city\s*of\s*birth/i, /place\s*of\s*birth/i, /city\s*of\s*birth/i] },
    { get: (p) => p.birthCountry || 'BANGLADESH', wave: 1, selectors: ['#birth_country', '#appl_birth_country', '[name="appl.birth_country"]', '[name="birth_country"]'], labelPatterns: [/country(?:\s*\/\s*region)?\s*of\s*birth/i] },
    { get: (p) => p.nationalId, wave: 1, selectors: ['#nic_no', '[name="appl.nic_no"]', '[name="nic_no"]'], labelPatterns: [/citizenship\s*\/\s*national\s*id/i, /national\s*id/i] },
    { get: (p) => p.religion, wave: 1, selectors: ['#religion', '[name="appl.religion"]', '[name="religion"]'], labelPatterns: [/religion/i] },
    { get: (p) => (!p.visibleMark || /^(NILL|NIL|NONE)$/i.test(p.visibleMark.trim())) ? 'NA' : p.visibleMark, allowNill: true, wave: 1, selectors: ['#identity_marks', '#visual_mark', '[name="appl.visual_mark"]', '[name="visual_mark"]'], labelPatterns: [/visible\s*identification\s*mark/i] },
    { get: (p) => p.education, wave: 1, selectors: ['#edu_code', '#education', '#appl_edu_code', '[name="appl.edu_code"]', '[name="edu_code"]'], labelPatterns: [/educational\s*qualification/i] },
    { get: (p) => p.nationalityBy || 'BY BIRTH', wave: 1, selectors: ['#nationality_by', '#appl_nationality_by', '[name="appl.nationality_by"]', '[name="nationality_by"]'], labelPatterns: [/acquire\s*nationality/i] },
    { get: (p) => p.passportNumber, wave: 1, selectors: ['#passport_no', '#passport_number', '#ppt_no', '[name="appl.passport_number"]', '[name="appl.passport_no"]', '[name="appl.ppt_no"]', '[name="passport_no"]'], labelPatterns: [/passport\s*number/i, /^passport\s*no/i] },
    { get: (p) => p.passportIssuePlace, wave: 1, selectors: ['#passport_issue_place', '#ppt_issue_place', '#issue_place', '[name="appl.passport_issue_place"]', '[name="appl.ppt_issue_place"]', '[name="passport_issue_place"]'], labelPatterns: [/place\s*of\s*issue/i] },
    { get: (p) => normalizeDateDDMMYYYY(p.passportIssueDate), wave: 1, selectors: ['#passport_issue_date', '#ppt_issue_date', '#issue_date', '#passport_issue_date_id', '[name="appl.passport_issue_date"]', '[name="appl.ppt_issue_date"]', '[name="passport_issue_date"]', '[name="ppt_issue_date"]'], labelPatterns: [/date\s*of\s*issue/i] },
    { get: (p) => normalizeDateDDMMYYYY(p.passportExpiryDate), wave: 1, selectors: ['#passport_expiry_date', '#ppt_expiry_date', '#expiry_date', '#passport_expiry_date_id', '[name="appl.passport_expiry_date"]', '[name="appl.ppt_expiry_date"]', '[name="passport_expiry_date"]', '[name="ppt_expiry_date"]'], labelPatterns: [/date\s*of\s*expiry/i] },
    { get: () => 'NO', wave: 1, selectors: ['[name="other_ppt"]', '[name="appl.other_ppt"]', '[name="other_passport"]', '[name="other_ppt_flag"]', '[name="appl.other_ppt_flag"]', '[name="ic_flag"]', '#other_ppt_2', '#other_ppt_no', '#other_ppt_N'], labelPatterns: [/other\s*valid\s*passport/i, /identity\s*certificate/i] },

    // Step 3: Contact, Family & Profession
    { get: (p) => (p.presentHouse || p.permHouse || '').slice(0, 35), wave: 1, selectors: ['#pres_add1', '[name="appl.pres_add1"]', '#present_add1', '[name="appl.present_add1"]'], labelPatterns: [/house\s*no.*street/i] },
    { get: (p) => (p.presentCity || p.permCity || '').slice(0, 35), wave: 1, selectors: ['#pres_add2', '[name="appl.pres_add2"]', '#present_add2', '[name="appl.present_add2"]'], labelPatterns: [/village\/town\/city/i] },
    { get: (p) => p.presentCountry || 'BANGLADESH', wave: 1, selectors: ['#pres_country', '[name="appl.pres_country"]'], labelPatterns: [/present\s*country/i, /^country$/i] },
    { get: (p) => (p.presentDistrict || p.presentState || p.permState || '').slice(0, 35), wave: 2, selectors: ['#pres_add3', '#state_name', '[name="appl.pres_add3"]', '#present_add3'], labelPatterns: [/state\/province\/district/i] },
    { get: (p) => p.presentPostal, wave: 1, selectors: ['#pincode', '[name="appl.pincode"]', '#postal_code', '[name="appl.postal_code"]'], labelPatterns: [/postal\/zip/i, /pincode/i] },
    { get: (p) => p.presentPhone, wave: 1, selectors: ['#pres_phone', '[name="appl.pres_phone"]'], labelPatterns: [/^phone\s*no/i] },
    { get: (p) => p.isdCode || '880', wave: 1, selectors: ['#isd_code', '[name="appl.isd_code"]'], labelPatterns: [/isd\s*code/i] },
    { get: (p) => getMobileFallback(p), wave: 1, selectors: ['#mobile', '[name="appl.mobile"]', '#pres_mobile', '[name="appl.pres_mobile"]'], labelPatterns: [/^mobile\s*no/i] },
    { get: (p) => p.sameAddress, allowBool: true, wave: 2, selectors: ['#sameAddress_id', '#same_address', '[name="sameAddress"]'], labelPatterns: [/same\s*as\s*present\s*address/i] },
    { get: (p) => (p.permHouse || p.presentHouse || '').slice(0, 35), wave: 3, condition: (p) => !p.sameAddress, selectors: ['#perm_add1', '[name="appl.perm_add1"]'], labelPatterns: [/permanent.*house/i] },
    { get: (p) => (p.permCity || p.presentCity || '').slice(0, 35), wave: 3, condition: (p) => !p.sameAddress, selectors: ['#perm_add2', '[name="appl.perm_add2"]'], labelPatterns: [/permanent.*village|permanent.*city/i] },
    { get: (p) => (p.permState || p.presentDistrict || p.presentState || '').slice(0, 35), wave: 3, condition: (p) => !p.sameAddress, selectors: ['#perm_add3', '[name="appl.perm_add3"]'], labelPatterns: [/permanent.*district|permanent.*state/i] },

    { get: (p) => p.fatherName, wave: 1, selectors: ['#fthrname', '#father_name', '[name="appl.fthrname"]'], labelPatterns: [/father.*name/i] },
    { get: (p) => p.fatherNationality || 'BANGLADESH', wave: 1, selectors: ['#father_nationality', '[name="appl.father_nationality"]'], labelPatterns: [/father.*nationality/i] },
    { get: (p) => p.fatherPrevNationality || 'BANGLADESH', wave: 1, selectors: ['#father_previous_nationality', '[name="appl.father_previous_nationality"]'], labelPatterns: [/previous\s*nationality.*father/i] },
    { get: (p) => p.fatherBirthPlace, wave: 1, selectors: ['#father_place_of_birth', '[name="appl.father_place_of_birth"]'], labelPatterns: [/father.*place\s*of\s*birth/i] },
    { get: (p) => p.fatherBirthCountry || 'BANGLADESH', wave: 1, selectors: ['#father_country_of_birth', '[name="appl.father_country_of_birth"]'], labelPatterns: [/father.*country.*of\s*birth/i] },

    { get: (p) => p.motherName, wave: 1, selectors: ['#mother_name', '[name="appl.mother_name"]'], labelPatterns: [/mother.*name/i] },
    { get: (p) => p.motherNationality || 'BANGLADESH', wave: 1, selectors: ['#mother_nationality', '[name="appl.mother_nationality"]'], labelPatterns: [/mother.*nationality/i] },
    { get: (p) => p.motherPrevNationality || 'BANGLADESH', wave: 1, selectors: ['#mother_previous_nationality', '[name="appl.mother_previous_nationality"]'], labelPatterns: [/previous\s*nationality.*mother/i] },
    { get: (p) => p.motherBirthPlace, wave: 1, selectors: ['#mother_place_of_birth', '[name="appl.mother_place_of_birth"]'], labelPatterns: [/mother.*place\s*of\s*birth/i] },
    { get: (p) => p.motherBirthCountry || 'BANGLADESH', wave: 1, selectors: ['#mother_country_of_birth', '[name="appl.mother_country_of_birth"]'], labelPatterns: [/mother.*country.*of\s*birth/i] },

    { get: (p) => p.maritalStatus || '1', wave: 1, selectors: ['#marital_status', '[name="appl.marital_status"]'], labelPatterns: [/marital\s*status/i] },
    { get: (p) => p.spouseName, wave: 2, condition: (p) => p.maritalStatus === '0' || normalize(p.maritalStatus) === 'MARRIED', selectors: ['#spouse_name', '[name="appl.spouse_name"]'], labelPatterns: [/spouse.*name/i] },
    { get: () => 'BANGLADESH', wave: 2, condition: (p) => p.maritalStatus === '0' || normalize(p.maritalStatus) === 'MARRIED', selectors: ['#spouse_nationality', '[name="appl.spouse_nationality"]'], labelPatterns: [/spouse.*nationality/i] },
    { get: () => 'BANGLADESH', wave: 2, condition: (p) => p.maritalStatus === '0' || normalize(p.maritalStatus) === 'MARRIED', selectors: ['#spouse_previous_nationality', '[name="appl.spouse_previous_nationality"]'], labelPatterns: [/previous\s*nationality.*spouse/i] },
    { get: (p) => p.spouseBirthPlace, wave: 2, condition: (p) => p.maritalStatus === '0' || normalize(p.maritalStatus) === 'MARRIED', selectors: ['#spouse_place_of_birth', '[name="appl.spouse_place_of_birth"]'], labelPatterns: [/spouse.*place\s*of\s*birth/i] },
    { get: () => 'BANGLADESH', wave: 2, condition: (p) => p.maritalStatus === '0' || normalize(p.maritalStatus) === 'MARRIED', selectors: ['#spouse_country_of_birth', '[name="appl.spouse_country_of_birth"]'], labelPatterns: [/spouse.*country.*of\s*birth/i] },
    { get: (p) => p.pakistanHeritage || 'NO', wave: 1, selectors: ['[name="grand_parent_flag"]', '[name="appl.grand_parent_flag"]'], labelPatterns: [/pakistan\s*national/i] },

    { get: (p) => p.occupation, wave: 1, selectors: ['#occupation', '[name="appl.occupation"]'], labelPatterns: [/present\s*occupation/i] },
    { get: (p) => p.employerName, wave: 2, selectors: ['#empname', '[name="appl.empname"]'], labelPatterns: [/employer\s*name/i, /business\s*name/i] },
    { get: (p) => p.designation, wave: 2, selectors: ['#emp_designation', '#designation', '[name="appl.emp_designation"]'], labelPatterns: [/designation/i] },
    { get: (p) => p.employerAddress, wave: 2, selectors: ['#empaddress', '[name="appl.empaddress"]'], labelPatterns: [/employer.*address/i, /office.*address/i] },
    { get: (p) => p.employerPhone, wave: 2, selectors: ['#empphone', '[name="appl.empphone"]'], labelPatterns: [/employer.*phone/i] },
    { get: (p) => p.militaryOrg || 'NO', wave: 1, selectors: ['[name="prev_org"]', '[name="appl.prev_org"]'], labelPatterns: [/military|semi-military|police/i] },

    // Step 4: Visa, Medical, Previous Visit & References
    { get: (p) => (isRealValue(p.placesToVisit) && p.placesToVisit.trim().toUpperCase() !== 'KOLKATA') ? p.placesToVisit : (isRealValue(p.placesToVisit1) ? p.placesToVisit1 : 'KOLKATA, CHENNAI, SIKKIM'), wave: 1, selectors: ['#place_visit1', '#places_to_be_visited', '[name="appl.place_visit1"]', '[name="place_visit1"]'], labelPatterns: [/places\s*(?:likely\s*)?to\s*be\s*visited/i] },
    { get: (p) => p.placesToVisit2 || 'NO', allowNill: true, wave: 1, selectors: ['#place_visit2', '[name="appl.place_visit2"]'], labelPatterns: [/places.*visited.*2/i, /^["']+$/] },
    { get: (p) => p.visaDurationMonths || '12', wave: 1, selectors: ['#visa_duration', '[name="appl.visa_duration"]'], labelPatterns: [/duration\s*of\s*visa/i] },
    { get: (p) => p.noOfEntries || 'MULTIPLE', wave: 1, selectors: ['#entries', '[name="appl.entries"]'], labelPatterns: [/no\.?\s*of\s*entries/i] },
    { get: (p) => p.portOfArrival || 'BY AIR/ HARIDASPUR', wave: 1, selectors: ['#entry_port', '[name="appl.entry_port"]'], labelPatterns: [/port\s*of\s*arrival/i] },
    { get: (p) => p.portOfExit || 'BY AIR/ HARIDASPUR', wave: 1, selectors: ['#exit_port', '[name="appl.exit_port"]'], labelPatterns: [/port\s*of\s*exit/i] },

    { get: (p) => p.hospitalName, wave: 1, selectors: ['#hosp_name_ind', '[name="appl.hosp_name_ind"]'], labelPatterns: [/hospital\s*name/i, /name\s*of\s*hospital/i] },
    { get: (p) => p.hospitalAddress, wave: 1, selectors: ['#hosp_add_ind', '[name="appl.hosp_add_ind"]'], labelPatterns: [/hospital\s*address/i] },
    { get: (p) => p.doctorName, wave: 1, selectors: ['#doctor_name', '[name="appl.doctor_name"]'], labelPatterns: [/doctor\s*name/i] },
    { get: (p) => p.hospitalPhone, wave: 1, selectors: ['#hosp_phone_ind', '[name="appl.hosp_phone_ind"]'], labelPatterns: [/hospital\s*phone/i] },
    { get: (p) => p.hospitalEmail, wave: 1, selectors: ['#hosp_email_ind', '[name="appl.hosp_email_ind"]'], labelPatterns: [/hospital\s*email/i] },
    { get: (p) => p.illness, wave: 1, selectors: ['#illness', '[name="appl.illness"]'], labelPatterns: [/nature\s*of\s*illness/i, /^illness$/i] },

    { get: (p) => p.patientName, wave: 1, selectors: ['#patient_name', '[name="appl.patient_name"]'], labelPatterns: [/patient\s*name/i] },
    { get: (p) => normalizeDateDDMMYYYY(p.patientDob), wave: 1, selectors: ['#patient_dob', '[name="appl.patient_dob"]'], labelPatterns: [/patient.*birth/i] },
    { get: (p) => p.patientNationality, wave: 1, selectors: ['#patient_nationality', '[name="appl.patient_nationality"]'], labelPatterns: [/patient.*nationality/i] },
    { get: (p) => p.patientPassportNo, wave: 1, selectors: ['#patient_passport_no', '[name="appl.patient_passport_no"]'], labelPatterns: [/patient.*passport/i] },
    { get: (p) => p.patientApplicationId, wave: 1, selectors: ['#patient_app_id', '[name="appl.patient_app_id"]'], labelPatterns: [/patient.*application\s*id/i] },

    { get: (p) => isRealValue(p.prevVisaNo) ? 'YES' : (p.visitedIndiaBefore || 'NO'), wave: 1, selectors: ['[name="old_visa_flag"]', '[name="appl.old_visa_flag"]'], labelPatterns: [/visited\s*india\s*before/i] },
    { get: (p) => p.prevStayAddr1, wave: 2, selectors: ['#prv_visit_add1', '[name="appl.prv_visit_add1"]'], labelPatterns: [/previous.*address.*1/i] },
    { get: (p) => p.prevStayAddr2, wave: 2, selectors: ['#prv_visit_add2', '[name="appl.prv_visit_add2"]'], labelPatterns: [/previous.*address.*2/i] },
    { get: (p) => p.prevStayAddr3, wave: 2, selectors: ['#prv_visit_add3', '[name="appl.prv_visit_add3"]'], labelPatterns: [/previous.*address.*3/i] },
    { get: (p) => p.prevVisitCities, wave: 2, selectors: ['#visited_city', '[name="appl.visited_city"]'], labelPatterns: [/cities.*visited/i] },
    { get: (p) => p.prevVisaNo, wave: 2, selectors: ['#old_visa_no', '[name="appl.old_visa_no"]'], labelPatterns: [/last\s*indian\s*visa\s*no/i, /previous\s*visa\s*no/i] },
    { get: (p) => p.prevVisaType, wave: 2, selectors: ['#old_visa_type_id', '[name="appl.old_visa_type_id"]'], labelPatterns: [/previous.*visa\s*type/i, /^type\s*of\s*visa$/i] },
    { get: (p) => p.prevVisaPlace, wave: 2, selectors: ['#oldvisaissueplace', '[name="appl.oldvisaissueplace"]'], labelPatterns: [/place\s*of\s*issue/i] },
    { get: (p) => normalizeDateDDMMYYYY(p.prevVisaIssueDate), wave: 2, selectors: ['#oldvisaissuedate', '[name="appl.oldvisaissuedate"]'], labelPatterns: [/date\s*of\s*issue/i] },
    { get: (p) => isRealValue(p.visaRefused) ? p.visaRefused : 'NO', wave: 1, selectors: ['[name="refuse_flag"]', '[name="appl.refuse_flag"]'], labelPatterns: [/previously.*refused/i] },
    { get: (p) => p.countriesVisited10Yrs, wave: 1, selectors: ['#country_visited', '[name="appl.country_visited"]'], labelPatterns: [/countries\s*visited.*10/i] },
    { get: (p) => p.saarcVisited || 'NO', wave: 1, selectors: ['[name="saarc_flag"]', '[name="appl.saarc_flag"]'], labelPatterns: [/saarc\s*countries/i] },

    { get: (p) => p.refIndiaName, wave: 1, selectors: ['#nameofsponsor_ind', '[name="appl.nameofsponsor_ind"]'], labelPatterns: [/reference\s*name\s*in\s*india/i] },
    { get: (p) => p.refIndiaAddr1 || p.refIndiaAddress, wave: 1, selectors: ['#add1ofsponsor_ind', '[name="appl.add1ofsponsor_ind"]'], labelPatterns: [/address.*1.*india/i, /address.*in\s*india/i] },
    { get: (p) => p.refIndiaAddr2, wave: 1, selectors: ['#add2ofsponsor_ind', '[name="appl.add2ofsponsor_ind"]'], labelPatterns: [/address.*2.*india/i] },
    { get: (p) => p.refIndiaState, wave: 1, selectors: ['#stateofsponsor_ind', '[name="appl.stateofsponsor_ind"]', '#ref_state'], labelPatterns: [/state\s*in\s*india/i, /^state$/i] },
    { get: (p) => p.refIndiaDistrict, wave: 2, selectors: ['#distofsponsor_ind', '[name="appl.distofsponsor_ind"]', '#ref_district'], labelPatterns: [/district\s*in\s*india/i, /^district$/i] },
    { get: (p) => p.refIndiaPhone, wave: 1, selectors: ['#phoneofsponsor_ind', '[name="appl.phoneofsponsor_ind"]'], labelPatterns: [/phone.*in\s*india/i] },

    { get: (p) => p.refHomeName, wave: 1, selectors: ['#nameofsponsor_msn', '[name="appl.nameofsponsor_msn"]'], labelPatterns: [/reference\s*name\s*in\s*(?:bangladesh|home|country)/i] },
    { get: (p) => p.refHomeAddr1 || p.refHomeAddress, wave: 1, selectors: ['#add1ofsponsor_msn', '[name="appl.add1ofsponsor_msn"]'], labelPatterns: [/address.*1.*(?:bangladesh|home)/i, /address.*in\s*(?:bangladesh|home)/i] },
    { get: (p) => p.refHomeAddr2, wave: 1, selectors: ['#add2ofsponsor_msn', '[name="appl.add2ofsponsor_msn"]'], labelPatterns: [/address.*2.*(?:bangladesh|home)/i] },
    { get: (p) => p.refHomePhone, wave: 1, selectors: ['#phoneofsponsor_msn', '[name="appl.phoneofsponsor_msn"]'], labelPatterns: [/phone.*in\s*(?:bangladesh|home)/i] }
  ];

  function findTargetElement(rule, usedElements) {
    for (const sel of rule.selectors || []) {
      const el = document.querySelector(sel);
      if (el && !usedElements.has(el) && isElementVisible(el) && !isCaptchaElement(el)) return el;
    }
    if (rule.labelPatterns && rule.labelPatterns.length > 0) {
      for (const el of document.querySelectorAll('input, select, textarea')) {
        if (usedElements.has(el) || !isElementVisible(el) || isCaptchaElement(el)) continue;
        if (el.type === 'submit' || el.type === 'button' || el.type === 'file') continue;
        const lbl = getElementLabel(el);
        if (!lbl) continue;
        for (const pat of rule.labelPatterns) if (pat.test(lbl)) return el;
      }
    }
    return null;
  }

  function detectCurrentPage() {
    const url = window.location.href.toLowerCase();
    const headTxt = (document.body?.innerText || '').slice(0, 700).toLowerCase();
    if (url.includes('index.html') || headTxt.includes('this is the only website for application')) return 'Portal Home';
    if (url.includes('confirm') || headTxt.includes('confirm details')) return 'Confirm Details';
    if (url.includes('uploaddoc') || headTxt.includes('document upload')) return 'Document Upload (PDF)';
    if (url.includes('uploadphoto') || headTxt.includes('upload photograph')) return 'Upload Photograph';
    if (url.includes('additional') || headTxt.includes('additional question details')) return 'Step 5: Additional Questions';
    if (url.includes('registration') || document.querySelector('#missioncode, #missioncode_id, #country_id, #countrycode')) return 'Step 1: Registration';
    if (url.includes('basicdetails') || document.querySelector('#surname, [name="appl.surname"]')) return 'Step 2: Applicant & Passport';
    if (url.includes('address') || url.includes('family') || document.querySelector('#pres_add1, [name="appl.pres_add1"], #fthrname')) return 'Step 3: Family & Address';
    if (url.includes('visadetails') || document.querySelector('#place_visit1, [name="appl.place_visit1"]')) return 'Step 4: Visa & References';
    return 'Indian Visa Portal';
  }

  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  function focusCaptchaField() {
    for (const el of document.querySelectorAll('input[type="text"], input:not([type])')) {
      if (isElementVisible(el) && isCaptchaElement(el)) {
        el.focus();
        el.style.outline = '2px solid #f59e0b';
        return true;
      }
    }
    return false;
  }

  function clickPortalNextButton() {
    const btns = Array.from(document.querySelectorAll('input[type="submit"], button, input[type="button"], a'))
      .filter(isElementVisible);
    const nextBtn = btns.find((b) =>
      /^(save\s*(?:and|&)\s*continue|save\s*(?:and|&)\s*next|verified\s*(?:and|&)\s*continue|continue|online\s*visa\s*application)$/i.test(
        (b.value || b.textContent || '').replace(/\s+/g, ' ').trim()
      )
    );
    if (nextBtn) {
      nextBtn.click();
      // If NIC validation blocks submission, scroll to the first visible red error so the user immediately sees why!
      setTimeout(() => {
        const errEl = Array.from(document.querySelectorAll('.error1, .error, [style*="color: red"], [style*="color:red"]'))
          .find((el) => isElementVisible(el) && el.textContent.trim().length > 2);
        if (errEl) errEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 350);
      return true;
    }
    return false;
  }

  // ==================== 1. START APPLICATION MODAL (ON REGISTRATION) ====================
  function showStartApplicationModal(profile, allProfiles, onChosen) {
    if (window.top !== window || document.getElementById('__afp_start_modal__')) return;
    const backdrop = document.createElement('div');
    backdrop.id = '__afp_start_modal__';
    Object.assign(backdrop.style, {
      position: 'fixed', inset: '0', zIndex: '2147483646',
      background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    });

    const card = document.createElement('div');
    Object.assign(card.style, {
      width: '100%', maxWidth: '430px', background: '#ffffff', borderRadius: '18px',
      padding: '22px 24px', boxShadow: '0 20px 50px rgba(0,0,0,0.28)', position: 'relative'
    });

    const mission = inferMissionFromProfile(profile);
    const missions = ['BANGLADESH-DHAKA', 'BANGLADESH-SYLHET', 'BANGLADESH-CHITTAGONG', 'BANGLADESH-KHULNA', 'BANGLADESH-RAJSHAHI'];
    if (mission && !missions.includes(mission)) missions.unshift(mission);

    card.innerHTML = `
      <button id="__afp_sm_close" style="position:absolute;top:14px;right:14px;border:none;background:#f1f5f9;width:28px;height:28px;border-radius:50%;font-weight:800;color:#475569;cursor:pointer;">✕</button>
      <h2 style="text-align:center;margin:0 0 18px;font-size:19px;font-weight:800;color:#0f172a;">Start Application</h2>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <label style="font-size:12px;font-weight:700;color:#475569;">Indian Mission/Office:</label>
        <span style="background:#ecfdf5;color:#059669;font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;">From Profile</span>
      </div>
      <select id="__afp_sm_mission" style="width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:13.5px;font-weight:700;color:#0f172a;background:#f8fafc;margin-bottom:14px;">
        ${missions.map((m) => `<option value="${m}" ${m === mission ? 'selected' : ''}>${m}</option>`).join('')}
      </select>
      <label style="display:block;font-size:12px;font-weight:700;color:#475569;margin-bottom:6px;">Applicant Email ID:</label>
      <input id="__afp_sm_email" type="text" value="${(profile.email || '').replace(/"/g, '&quot;')}" style="width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:13.5px;font-weight:600;color:#0f172a;background:#f8fafc;box-sizing:border-box;" />
      <div style="color:#ef4444;font-size:11.5px;font-weight:600;margin:5px 0 16px;">Please check your email very carefully!</div>
      <div style="display:flex;flex-direction:column;gap:9px;">
        <button data-vtype="TOURIST VISA" class="__afp_vbtn" style="width:100%;padding:11px;border:none;border-radius:10px;background:linear-gradient(135deg,#4f46e5,#2563eb);color:#fff;font-weight:800;font-size:13px;cursor:pointer;">TOURIST VISA</button>
        <button data-vtype="DOUBLE ENTRY" class="__afp_vbtn" style="width:100%;padding:11px;border:none;border-radius:10px;background:linear-gradient(135deg,#6366f1,#4f46e5);color:#fff;font-weight:800;font-size:13px;cursor:pointer;">DOUBLE ENTRY</button>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button data-vtype="MEDICAL VISA" class="__afp_vbtn" style="padding:11px 6px;border:none;border-radius:10px;background:#10b981;color:#fff;font-weight:800;font-size:12px;cursor:pointer;">MEDICAL PATIENT</button>
          <button data-vtype="MEDICAL ATTENDANT VISA" class="__afp_vbtn" style="padding:11px 6px;border:none;border-radius:10px;background:#059669;color:#fff;font-weight:800;font-size:12px;cursor:pointer;">MEDICAL ATTENDANT</button>
        </div>
        <button data-vtype="MANUAL" class="__afp_vbtn" style="width:100%;padding:10px;border:none;border-radius:10px;background:#64748b;color:#fff;font-weight:700;font-size:12.5px;cursor:pointer;">OTHERS (MANUAL)</button>
      </div>
    `;
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);

    card.querySelector('#__afp_sm_close').addEventListener('click', () => backdrop.remove());
    card.querySelectorAll('.__afp_vbtn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chosenMission = card.querySelector('#__afp_sm_mission').value;
        const chosenEmail = card.querySelector('#__afp_sm_email').value.trim();
        const vtype = btn.dataset.vtype;
        profile.indianMission = chosenMission;
        if (chosenEmail) profile.email = chosenEmail;
        if (vtype !== 'MANUAL') profile.visaType = vtype;

        // Persist updated mission/email/visaType to storage
        chrome.storage.local.get([STATE_KEY], (res) => {
          const st = res[STATE_KEY];
          if (st && Array.isArray(st.profiles)) {
            const idx = st.profiles.findIndex((p) => p.id === profile.id);
            if (idx >= 0) st.profiles[idx] = profile;
            chrome.storage.local.set({
              [STATE_KEY]: st,
              [SESSION_KEY]: { enabled: true, profileId: profile.id, startedAt: Date.now() }
            });
          }
        });
        backdrop.remove();
        onChosen(profile, vtype === 'MANUAL');
      });
    });
  }

  // ==================== 2. APPLICANT PHOTO MODAL (ON UPLOAD PHOTOGRAPH PAGE) ====================
  function showPhotoUploadModal(profile, allProfiles) {
    if (window.top !== window || document.getElementById('__afp_photo_modal__')) return;
    const visibleProfiles = (allProfiles || []).filter((p) => !p.hidden);

    const modal = document.createElement('div');
    modal.id = '__afp_photo_modal__';
    Object.assign(modal.style, {
      position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
      zIndex: '2147483646', width: '310px', background: '#ffffff', borderRadius: '18px',
      padding: '16px', boxShadow: '0 20px 55px rgba(15,23,42,0.32)', border: '1px solid #e2e8f0',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center'
    });

    let currentProfile = profile;
    let currentPhoto = profile.photoDataUrl || '';

    const renderInner = () => {
      modal.innerHTML = `
        <div style="width:100%;display:flex;justify-content:space-between;align-items:center;">
          <div style="font-size:13px;font-weight:800;color:#0f172a;">Autofill Pro <span style="display:block;font-size:11px;font-weight:600;color:#64748b;">Applicant Photo</span></div>
          <button id="__afp_pm_close" style="border:none;background:transparent;font-size:16px;font-weight:800;color:#64748b;cursor:pointer;">✕</button>
        </div>
        <select id="__afp_pm_select" style="width:100%;padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:700;color:#0f172a;">
          ${visibleProfiles.map((p) => `<option value="${p.id}" ${p.id === currentProfile.id ? 'selected' : ''}>${getDisplayName(p).toUpperCase()}${p.passportNumber ? ' (' + p.passportNumber + ')' : ''}</option>`).join('')}
        </select>
        <div style="width:185px;height:185px;border:2px dashed #cbd5e1;border-radius:10px;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#f8fafc;">
          ${currentPhoto ? `<img src="${currentPhoto}" style="width:100%;height:100%;object-fit:cover;" />` : `<span style="font-size:12px;color:#94a3b8;font-weight:700;text-align:center;">No Photo Saved<br/>Click Change Photo</span>`}
        </div>
        <label style="width:100%;text-align:center;padding:9px;border-radius:9px;background:linear-gradient(135deg,#6366f1,#4f46e5);color:#fff;font-weight:700;font-size:13px;cursor:pointer;box-sizing:border-box;">
          Change Photo
          <input type="file" id="__afp_pm_file" accept="image/*" style="display:none;" />
        </label>
        <button id="__afp_pm_upload" style="width:100%;padding:10px;border:none;border-radius:9px;background:linear-gradient(135deg,#f97316,#ea580c);color:#fff;font-weight:800;font-size:13px;cursor:pointer;">Completely Upload Photo</button>
      `;

      modal.querySelector('#__afp_pm_close').addEventListener('click', () => modal.remove());
      modal.querySelector('#__afp_pm_select').addEventListener('change', (e) => {
        const found = visibleProfiles.find((p) => p.id === e.target.value);
        if (found) { currentProfile = found; currentPhoto = found.photoDataUrl || ''; renderInner(); }
      });
      modal.querySelector('#__afp_pm_file').addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        currentPhoto = await resizeImageFileToSquare(f, 350);
        currentProfile.photoDataUrl = currentPhoto;
        chrome.storage.local.get([STATE_KEY], (res) => {
          const st = res[STATE_KEY];
          if (st?.profiles) {
            const idx = st.profiles.findIndex((p) => p.id === currentProfile.id);
            if (idx >= 0) st.profiles[idx].photoDataUrl = currentPhoto;
            chrome.storage.local.set({ [STATE_KEY]: st });
          }
        });
        renderInner();
      });
      modal.querySelector('#__afp_pm_upload').addEventListener('click', () => {
        if (!currentPhoto) return alert('Please click "Change Photo" to choose an applicant photo first.');
        const ok = attachApplicantPhoto(currentPhoto, true);
        if (ok) modal.remove();
        else alert('Photo file input not found on this page.');
      });
    };

    renderInner();
    document.body.appendChild(modal);
  }

  // ==================== 2B. SELECT REFERENCE (HOTELS / HOSPITALS) MODAL ====================
  function showReferencePickerModal(profile, allProfiles) {
    if (window.top !== window || document.getElementById('__afp_ref_modal__')) return;
    chrome.storage.local.get([HOTELS_KEY], (res) => {
      let savedHotels = Array.isArray(res[HOTELS_KEY]) ? res[HOTELS_KEY] : [];

      const backdrop = document.createElement('div');
      backdrop.id = '__afp_ref_modal__';
      Object.assign(backdrop.style, {
        position: 'fixed', inset: '0', zIndex: '2147483646',
        background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
      });

      const card = document.createElement('div');
      Object.assign(card.style, {
        width: '100%', maxWidth: '470px', maxHeight: '85vh', overflowY: 'auto',
        background: '#ffffff', borderRadius: '18px', padding: '20px',
        boxShadow: '0 20px 50px rgba(0,0,0,0.28)', position: 'relative'
      });

      const applyHotel = (hotel, saveToProfile = false) => {
        profile.refIndiaName = hotel.name;
        profile.refIndiaAddr1 = hotel.addr1;
        profile.refIndiaAddr2 = hotel.addr2 || '';
        profile.refIndiaState = hotel.state;
        profile.refIndiaDistrict = hotel.district;
        profile.refIndiaPhone = hotel.phone;
        if (saveToProfile) {
          chrome.storage.local.get([STATE_KEY], (r2) => {
            const st = r2[STATE_KEY];
            if (st?.profiles) {
              const idx = st.profiles.findIndex((p) => p.id === profile.id);
              if (idx >= 0) st.profiles[idx] = profile;
              chrome.storage.local.set({ [STATE_KEY]: st });
            }
          });
        }
        backdrop.remove();
        runAutofill(profile, true, allProfiles);
      };

      const render = () => {
        const hasOrig = isRealValue(profile.refIndiaName);
        card.innerHTML = `
          <button id="__afp_rm_close" style="position:absolute;top:14px;right:14px;border:none;background:#f1f5f9;width:28px;height:28px;border-radius:50%;font-weight:800;color:#475569;cursor:pointer;">✕</button>
          <h2 style="text-align:center;margin:0 0 14px;font-size:18px;font-weight:800;color:#0f172a;">Select Reference (India)</h2>

          ${hasOrig ? `
            <div style="border:1.5px solid #22c55e;background:#f0fdf4;border-radius:12px;padding:10px 12px;margin-bottom:14px;">
              <div style="display:inline-block;background:#f97316;color:#fff;font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;margin-bottom:6px;">Original From BGD/Profile</div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <strong style="font-size:12.5px;color:#0f172a;">${profile.refIndiaName}</strong>
                <div style="display:flex;gap:5px;flex-shrink:0;">
                  <button id="__afp_rm_orig_save" style="background:#16a34a;color:#fff;border:none;border-radius:999px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;">Save &amp; Autofill</button>
                  <button id="__afp_rm_orig_fill" style="background:#f97316;color:#fff;border:none;border-radius:999px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer;">Autofill</button>
                </div>
              </div>
            </div>
          ` : ''}

          <div style="font-size:11px;font-weight:800;color:#64748b;margin-bottom:6px;">DEFAULT HOTELS &amp; HOSPITALS</div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:14px;">
            ${DEFAULT_HOTELS.map((h) => `
              <div data-hid="${h.id}" class="__afp_hrow" style="display:flex;justify-content:space-between;align-items:center;border:1px solid #e2e8f0;border-radius:9px;padding:8px 10px;cursor:pointer;background:#fff;">
                <span style="font-size:12px;font-weight:700;color:#0f172a;">${h.name}</span>
                <button data-hid="${h.id}" class="__afp_huse" style="background:#0d9488;color:#fff;border:none;border-radius:6px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;">Use</button>
              </div>
            `).join('')}
          </div>

          ${savedHotels.length > 0 ? `
            <div style="font-size:11px;font-weight:800;color:#64748b;margin-bottom:6px;">MY SAVED LOCATIONS</div>
            <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:14px;">
              ${savedHotels.map((h, i) => `
                <div style="display:flex;justify-content:space-between;align-items:center;border:1px solid #fed7aa;background:#fff7ed;border-radius:9px;padding:8px 10px;gap:6px;">
                  <span style="font-size:12px;font-weight:700;color:#0f172a;flex:1;">${h.name}</span>
                  <button data-sidx="${i}" class="__afp_suse" style="background:#0d9488;color:#fff;border:none;border-radius:6px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;">Use</button>
                  <button data-sidx="${i}" class="__afp_sdel" style="background:#ef4444;color:#fff;border:none;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;">Del</button>
                </div>
              `).join('')}
            </div>
          ` : ''}

          <div id="__afp_add_hotel_form" style="display:none;border:1px solid #cbd5e1;border-radius:10px;padding:10px;margin-bottom:10px;background:#f8fafc;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px;">
              <input id="__ah_name" placeholder="Hotel / Hospital Name*" style="grid-column:1/-1;padding:7px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" />
              <input id="__ah_addr1" placeholder="Address Line 1*" style="grid-column:1/-1;padding:7px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" />
              <input id="__ah_state" placeholder="State (e.g. West Bengal)" value="West Bengal" style="padding:7px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" />
              <input id="__ah_dist" placeholder="District (e.g. Kolkata)" value="Kolkata" style="padding:7px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" />
              <input id="__ah_phone" placeholder="India Phone*" style="grid-column:1/-1;padding:7px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" />
            </div>
            <button id="__ah_save" style="width:100%;padding:8px;border:none;border-radius:8px;background:#16a34a;color:#fff;font-weight:700;cursor:pointer;">Save &amp; Autofill This Location</button>
          </div>

          <button id="__afp_rm_add" style="width:100%;padding:11px;border:none;border-radius:10px;background:#059669;color:#fff;font-weight:800;font-size:12.5px;cursor:pointer;">+ ADD NEW HOTEL / HOSPITAL / EMBASSY</button>
        `;

        card.querySelector('#__afp_rm_close').addEventListener('click', () => backdrop.remove());
        card.querySelector('#__afp_rm_orig_save')?.addEventListener('click', () => applyHotel({
          name: profile.refIndiaName, addr1: profile.refIndiaAddr1 || profile.refIndiaAddress,
          addr2: profile.refIndiaAddr2, state: profile.refIndiaState, district: profile.refIndiaDistrict, phone: profile.refIndiaPhone
        }, true));
        card.querySelector('#__afp_rm_orig_fill')?.addEventListener('click', () => applyHotel({
          name: profile.refIndiaName, addr1: profile.refIndiaAddr1 || profile.refIndiaAddress,
          addr2: profile.refIndiaAddr2, state: profile.refIndiaState, district: profile.refIndiaDistrict, phone: profile.refIndiaPhone
        }, false));

        card.querySelectorAll('.__afp_huse').forEach((b) => {
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            const h = DEFAULT_HOTELS.find((x) => x.id === b.dataset.hid);
            if (h) applyHotel(h, true);
          });
        });
        card.querySelectorAll('.__afp_suse').forEach((b) => {
          b.addEventListener('click', () => {
            const h = savedHotels[parseInt(b.dataset.sidx, 10)];
            if (h) applyHotel(h, true);
          });
        });
        card.querySelectorAll('.__afp_sdel').forEach((b) => {
          b.addEventListener('click', () => {
            savedHotels.splice(parseInt(b.dataset.sidx, 10), 1);
            chrome.storage.local.set({ [HOTELS_KEY]: savedHotels }, render);
          });
        });
        card.querySelector('#__afp_rm_add').addEventListener('click', () => {
          const f = card.querySelector('#__afp_add_hotel_form');
          f.style.display = f.style.display === 'none' ? 'block' : 'none';
        });
        card.querySelector('#__ah_save').addEventListener('click', () => {
          const h = {
            id: 'sh_' + Date.now(),
            name: card.querySelector('#__ah_name').value.trim().toUpperCase(),
            addr1: card.querySelector('#__ah_addr1').value.trim().toUpperCase(),
            addr2: '',
            state: card.querySelector('#__ah_state').value.trim(),
            district: card.querySelector('#__ah_dist').value.trim(),
            phone: card.querySelector('#__ah_phone').value.trim()
          };
          if (!h.name || !h.addr1) return alert('Enter hotel/hospital name & address.');
          savedHotels.unshift(h);
          chrome.storage.local.set({ [HOTELS_KEY]: savedHotels }, () => applyHotel(h, true));
        });
      };

      render();
      backdrop.appendChild(card);
      document.body.appendChild(backdrop);
    });
  }

  // ==================== 2C. PURE-JS IMAGE -> <450KB PDF CONVERTER & DOCUMENT UPLOADER MODAL ====================
  function jpegDataUrlToPdfFile(jpegDataUrl, width, height, filename) {
    const bstr = atob(jpegDataUrl.split(',')[1]);
    const jpgBytes = new Uint8Array(bstr.length);
    for (let i = 0; i < bstr.length; i++) jpgBytes[i] = bstr.charCodeAt(i);

    // Fit image nicely onto A4 page (595 x 842 pt)
    const maxW = 555, maxH = 802;
    const scale = Math.min(maxW / width, maxH / height);
    const pw = Math.round(width * scale);
    const ph = Math.round(height * scale);
    const ox = Math.round((595 - pw) / 2);
    const oy = Math.round((842 - ph) / 2);

    const enc = new TextEncoder();
    const parts = [];
    const offsets = [0];
    let len = 0;
    const pushStr = (s) => { const b = enc.encode(s); parts.push(b); len += b.length; };
    const pushBytes = (b) => { parts.push(b); len += b.length; };

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');
    offsets.push(len); pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    offsets.push(len); pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
    offsets.push(len); pushStr('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');
    offsets.push(len); pushStr(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`);
    pushBytes(jpgBytes);
    pushStr('\nendstream\nendobj\n');
    const contentStream = `q\n${pw} 0 0 ${ph} ${ox} ${oy} cm\n/Im0 Do\nQ\n`;
    offsets.push(len); pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

    const xrefPos = len;
    pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    for (let i = 1; i < offsets.length; i++) {
      pushStr(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
    }
    pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

    const merged = new Uint8Array(len);
    let pos = 0;
    for (const p of parts) { merged.set(p, pos); pos += p.length; }
    return new File([merged], filename, { type: 'application/pdf' });
  }

  function convertImageToCompressedPdf(file, maxBytes = 440000) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image'));
        img.onload = () => {
          const maxDim = 1280;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          const baseName = file.name.replace(/\.[^.]+$/, '') + '.pdf';
          for (const q of [0.82, 0.68, 0.55, 0.42, 0.3]) {
            const pdfFile = jpegDataUrlToPdfFile(canvas.toDataURL('image/jpeg', q), w, h, baseName);
            if (pdfFile.size <= maxBytes || q === 0.3) return resolve(pdfFile);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function showDocumentUploaderModal() {
    if (window.top !== window || document.getElementById('__afp_doc_modal__')) return;
    // Only show if there is an active file input (not already uploaded!)
    const portalFileInput = Array.from(document.querySelectorAll('input[type="file"]')).find(isElementVisible);
    if (!portalFileInput) return;

    const backdrop = document.createElement('div');
    backdrop.id = '__afp_doc_modal__';
    Object.assign(backdrop.style, {
      position: 'fixed', inset: '0', zIndex: '2147483646',
      background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    });

    const card = document.createElement('div');
    Object.assign(card.style, {
      width: '100%', maxWidth: '460px', background: '#ffffff', borderRadius: '18px',
      padding: '22px', boxShadow: '0 20px 50px rgba(0,0,0,0.28)', position: 'relative'
    });

    let readyPdfFile = null;

    card.innerHTML = `
      <button id="__afp_dm_close" style="position:absolute;top:14px;right:14px;border:none;background:#f1f5f9;width:28px;height:28px;border-radius:50%;font-weight:800;color:#475569;cursor:pointer;">✕</button>
      <h2 style="margin:0 0 3px;font-size:17px;font-weight:800;color:#0f172a;">Document Auto-Compressor &amp; Uploader</h2>
      <div style="font-size:12px;color:#64748b;margin-bottom:14px;">Indian Visa Portal Document Manager (10 KB – 500 KB PDF)</div>
      <div style="border:1px solid #e2e8f0;border-radius:12px;padding:12px;background:#f8fafc;margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="font-size:12.5px;color:#0f172a;">① Copy of Passport Page (Mandatory)</strong>
          <span id="__afp_dm_badge" style="font-size:11px;font-weight:700;color:#64748b;background:#e2e8f0;padding:2px 8px;border-radius:999px;">No file selected</span>
        </div>
        <input type="file" id="__afp_dm_file" accept=".pdf,image/*" style="width:100%;font-size:12px;" />
        <div style="font-size:11px;color:#64748b;margin-top:6px;">Select a PDF or JPG/PNG photo — images are auto-converted &amp; compressed to &lt;450 KB PDF!</div>
      </div>
      <div id="__afp_dm_status" style="border-left:3px solid #10b981;background:#f0fdf4;padding:8px 10px;border-radius:6px;font-size:12px;color:#166534;margin-bottom:14px;">Select PDF or JPG/PNG Passport page to begin.</div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button id="__afp_dm_cancel" style="padding:9px 16px;border:1px solid #cbd5e1;background:#fff;border-radius:8px;font-weight:700;cursor:pointer;">Close</button>
        <button id="__afp_dm_upload" style="padding:9px 18px;border:none;background:#059669;color:#fff;border-radius:8px;font-weight:800;cursor:pointer;">Upload Selected Document</button>
      </div>
    `;
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);

    const badge = card.querySelector('#__afp_dm_badge');
    const status = card.querySelector('#__afp_dm_status');

    card.querySelector('#__afp_dm_close').addEventListener('click', () => backdrop.remove());
    card.querySelector('#__afp_dm_cancel').addEventListener('click', () => backdrop.remove());
    card.querySelector('#__afp_dm_file').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        if (f.type.startsWith('image/')) {
          status.textContent = 'Compressing & converting image to <450 KB PDF...';
          readyPdfFile = await convertImageToCompressedPdf(f, 440000);
        } else {
          readyPdfFile = f;
        }
        const kb = Math.round(readyPdfFile.size / 1024);
        badge.textContent = `${kb} KB PDF`;
        badge.style.background = kb <= 500 ? '#dcfce7' : '#fee2e2';
        badge.style.color = kb <= 500 ? '#166534' : '#991b1b';
        status.textContent = kb <= 500
          ? `✅ Ready: ${readyPdfFile.name} (${kb} KB). Click "Upload Selected Document"!`
          : `⚠️ PDF is ${kb} KB (portal max is 500 KB). Tip: Upload a JPG/PNG screenshot instead so we auto-compress it under 450 KB!`;
      } catch (err) {
        status.textContent = 'Error: ' + err.message;
      }
    });

    card.querySelector('#__afp_dm_upload').addEventListener('click', () => {
      if (!readyPdfFile) return alert('Please choose a PDF or Passport image first.');
      const dt = new DataTransfer();
      dt.items.add(readyPdfFile);
      portalFileInput.files = dt.files;
      dispatchFieldEvents(portalFileInput, true);
      backdrop.remove();

      setTimeout(() => {
        const btns = Array.from(document.querySelectorAll('input[type="submit"], button, input[type="button"]')).filter(isElementVisible);
        const upBtn = btns.find((b) => /upload\s*document/i.test((b.value || b.textContent || '').trim()));
        if (upBtn) upBtn.click();
      }, 300);
    });
  }

  // ==================== 3. TRICOLOR FLOATING WIDGET (BOTTOM-RIGHT) ====================
  function renderOnPageWidget(profiles, selectedId, isAutoActive, statusMsg) {
    if (window.top !== window) return;
    const id = '__autofill_pro_bar__';
    let bar = document.getElementById(id);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = id;
      Object.assign(bar.style, {
        position: 'fixed',
        bottom: '18px',
        right: '18px',
        zIndex: '2147483647',
        background: 'linear-gradient(155deg, #ffd8a8 0%, #ffffff 48%, #c3f5d0 100%)',
        color: '#0f172a',
        padding: '12px 13px',
        borderRadius: '18px',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontSize: '12px',
        boxShadow: '0 12px 36px rgba(15,23,42,0.24)',
        border: '1px solid rgba(255,255,255,0.85)',
        width: '296px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px'
      });
      document.body.appendChild(bar);
    }

    const tempId = extractTempApplicationId();
    const visibleProfiles = (profiles || []).filter((p) => !p.hidden);
    const activeTab = bar.dataset.filterTab || 'BGD';
    const filteredProfiles = visibleProfiles.filter((p) => {
      if (activeTab === 'BGD') return true;
      return Boolean(p.passportNumber);
    });

    bar.innerHTML = '';

    // Header
    const head = document.createElement('div');
    head.style.display = 'flex';
    head.style.justifyContent = 'space-between';
    head.style.alignItems = 'center';
    head.innerHTML = `<span style="background:#fff;padding:4px 10px;border-radius:999px;font-weight:800;font-size:12px;color:#0f172a;box-shadow:0 1px 4px rgba(0,0,0,0.08);">⚡ Indian Visa Autofill Pro</span>`;
    const btnClose = document.createElement('button');
    btnClose.textContent = '✕';
    Object.assign(btnClose.style, { background: 'transparent', border: 'none', color: '#475569', fontWeight: '800', cursor: 'pointer', fontSize: '14px' });
    btnClose.addEventListener('click', () => bar.remove());
    head.appendChild(btnClose);
    bar.appendChild(head);

    // Temp Application ID + COPY pill (when present on Steps 2–5)
    if (tempId) {
      const idRow = document.createElement('div');
      Object.assign(idRow.style, {
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        background: '#ffffff', borderRadius: '9px', padding: '6px 10px',
        boxShadow: '0 1px 4px rgba(0,0,0,0.06)'
      });
      const idSpan = document.createElement('span');
      idSpan.textContent = tempId;
      Object.assign(idSpan.style, { color: '#dc2626', fontWeight: '800', fontSize: '12px', letterSpacing: '0.3px' });
      const copyBtn = document.createElement('button');
      copyBtn.textContent = 'COPY';
      Object.assign(copyBtn.style, {
        background: '#eef2ff', color: '#4338ca', border: 'none', borderRadius: '6px',
        padding: '3px 8px', fontSize: '10.5px', fontWeight: '800', cursor: 'pointer'
      });
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(tempId);
        copyBtn.textContent = 'COPIED!';
        setTimeout(() => (copyBtn.textContent = 'COPY'), 1500);
      });
      idRow.appendChild(idSpan);
      idRow.appendChild(copyBtn);
      bar.appendChild(idRow);
    }

    // BGD | PASS toggle
    const tabRow = document.createElement('div');
    Object.assign(tabRow.style, {
      display: 'grid', gridTemplateColumns: '1fr 1fr', background: 'rgba(255,255,255,0.65)',
      borderRadius: '9px', padding: '2px', gap: '2px'
    });
    ['BGD', 'PASS'].forEach((t) => {
      const tb = document.createElement('button');
      tb.textContent = t;
      Object.assign(tb.style, {
        border: 'none', borderRadius: '7px', padding: '5px', fontSize: '11.5px', fontWeight: '800', cursor: 'pointer',
        background: activeTab === t ? '#ffffff' : 'transparent',
        color: activeTab === t ? '#0f172a' : '#64748b',
        boxShadow: activeTab === t ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
      });
      tb.addEventListener('click', () => {
        bar.dataset.filterTab = t;
        renderOnPageWidget(profiles, selectedId, isAutoActive, statusMsg);
      });
      tabRow.appendChild(tb);
    });
    bar.appendChild(tabRow);

    // Profile Selector
    const select = document.createElement('select');
    Object.assign(select.style, {
      width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1px solid #cbd5e1',
      background: '#ffffff', color: '#0f172a', fontSize: '12px', fontWeight: '700'
    });
    if (filteredProfiles.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No saved profiles — upload PDF in extension';
      select.appendChild(opt);
    } else {
      for (const p of filteredProfiles) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${getDisplayName(p).toUpperCase()}${p.passportNumber ? ' (' + p.passportNumber + ')' : ''}`;
        select.appendChild(opt);
      }
      if (selectedId && filteredProfiles.some((p) => p.id === selectedId)) select.value = selectedId;
    }
    bar.appendChild(select);

    // Fill Form (Green) + Next Page > (Purple)
    const btnRow = document.createElement('div');
    btnRow.style.display = 'grid';
    btnRow.style.gridTemplateColumns = '1fr 1fr';
    btnRow.style.gap = '7px';

    const btnFill = document.createElement('button');
    btnFill.textContent = 'Fill Form';
    Object.assign(btnFill.style, {
      background: 'linear-gradient(135deg,#059669,#10b981)', color: '#fff', border: 'none',
      borderRadius: '9px', padding: '9px 8px', fontWeight: '800', fontSize: '12.5px', cursor: 'pointer'
    });
    btnFill.addEventListener('click', async () => {
      const chosen = filteredProfiles.find((p) => p.id === select.value);
      if (!chosen) return;
      await new Promise((resolve) =>
        chrome.storage.local.set({ [SESSION_KEY]: { enabled: true, profileId: chosen.id, startedAt: Date.now() } }, resolve)
      );
      if (detectCurrentPage() === 'Upload Photograph') {
        showPhotoUploadModal(chosen, profiles);
      } else {
        runAutofill(chosen, true, profiles);
      }
    });

    const btnNext = document.createElement('button');
    btnNext.textContent = 'Next Page >';
    Object.assign(btnNext.style, {
      background: 'linear-gradient(135deg,#6366f1,#4f46e5)', color: '#fff', border: 'none',
      borderRadius: '9px', padding: '9px 8px', fontWeight: '800', fontSize: '12.5px', cursor: 'pointer'
    });
    btnNext.addEventListener('click', () => {
      if (!clickPortalNextButton()) {
        statusEl.textContent = 'Click Save & Continue / Continue button on the form.';
      }
    });

    btnRow.appendChild(btnFill);
    btnRow.appendChild(btnNext);
    bar.appendChild(btnRow);

    // Quick Utility Pills (matching the clean bottom row in the screenshots!)
    const utilRow = document.createElement('div');
    Object.assign(utilRow.style, { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px' });
    const utils = [
      { label: 'Hotels', bg: '#f97316', fg: '#fff', fn: () => {
        const chosen = filteredProfiles.find((p) => p.id === select.value);
        if (chosen) showReferencePickerModal(chosen, profiles);
      }},
      { label: 'Edit Prof', bg: '#ffffff', fg: '#0f172a', fn: () => select.value && window.open(chrome.runtime.getURL(`edit.html?id=${encodeURIComponent(select.value)}`), '_blank') },
      { label: 'Status', bg: '#0284c7', fg: '#fff', fn: () => window.open('https://indianvisa-bangladesh.nic.in/visa/StatusEnquiry', '_blank') },
      { label: isAutoActive ? 'Stop' : 'Auto ON', bg: isAutoActive ? '#ef4444' : '#0d9488', fg: '#fff', fn: () => {
        if (isAutoActive) {
          chrome.storage.local.set({ [SESSION_KEY]: { enabled: false, profileId: select.value } }, () =>
            renderOnPageWidget(profiles, select.value, false, 'Auto-fill paused.')
          );
        } else if (select.value) {
          const chosen = filteredProfiles.find((p) => p.id === select.value);
          chrome.storage.local.set({ [SESSION_KEY]: { enabled: true, profileId: select.value, startedAt: Date.now() } }, () =>
            chosen && runAutofill(chosen, true, profiles)
          );
        }
      }}
    ];
    for (const u of utils) {
      const b = document.createElement('button');
      b.textContent = u.label;
      Object.assign(b.style, {
        background: u.bg, color: u.fg, border: 'none', borderRadius: '6px',
        padding: '5px 2px', fontSize: '10px', fontWeight: '800', cursor: 'pointer',
        boxShadow: '0 1px 2px rgba(0,0,0,0.08)'
      });
      b.addEventListener('click', u.fn);
      utilRow.appendChild(b);
    }
    bar.appendChild(utilRow);

    const statusEl = document.createElement('div');
    Object.assign(statusEl.style, {
      fontSize: '11px', color: '#334155', fontWeight: '600', textAlign: 'center', lineHeight: '1.3'
    });
    statusEl.textContent = statusMsg || (isAutoActive ? 'Auto-fill active across all steps.' : 'Ready — click Fill Form.');
    bar.appendChild(statusEl);
  }

  /**
   * Chosen & Select2-aware filler specifically for "Visiting India for*" ("Select Purpose") on Registration!
   * Live indianvisa-bangladesh.nic.in uses jQuery Chosen (#visaPurposeDropdown_chosen -> a.chosen-single + ul.chosen-results li.active-result).
   */
  async function fillSelect2VisitingFor(visaTypeRaw) {
    const want = normalize(visaTypeRaw || 'TOURIST VISA');

    const matchScore = (optText) => {
      const t = normalize(optText);
      if (!t || /^select\b/i.test(t)) return -1;
      if (want.includes('ATTENDANT')) {
        if (t.includes('MEDICAL ATTENDANT')) return 100;
        return -1;
      }
      if (want.includes('MEDICAL')) {
        if (t.includes('MEDICAL VISA') && !t.includes('ATTENDANT')) return 100;
        return -1;
      }
      if (want.includes('TOURIST')) {
        if (t.includes('TOURIST VISA T1') || t.startsWith('TOURIST VISA T1')) return 100;
        if (t.startsWith('TOURIST VISA') || t.includes('TOURIST VISA')) return 90;
        return -1;
      }
      if (want.includes('DOUBLE')) {
        if (t.includes('DOUBLE ENTRY')) return 100;
        return -1;
      }
      if (want.includes('BUSINESS')) {
        if (t.startsWith('BUSINESS VISA B1')) return 100;
        if (t.startsWith('BUSINESS VISA')) return 90;
        return -1;
      }
      if (want.includes('STUDENT')) {
        if (t.startsWith('STUDENT VISA')) return 100;
        return -1;
      }
      if (want.includes('JOURNALIST')) {
        if (t.includes('JOURNALIST')) return 100;
        return -1;
      }
      if (want.includes('CONFERENCE')) {
        if (t.includes('CONFERENCE')) return 100;
        return -1;
      }
      if (t.includes(want)) return 80;
      return -1;
    };

    // 1. jQuery Chosen (#visaPurposeDropdown_chosen — exact widget used on indianvisa-bangladesh.nic.in/visa/Registration!)
    const chosenBox = document.getElementById('visaPurposeDropdown_chosen') ||
      document.querySelector('#purpose_div_id .chosen-container, .chosen-container-single');
    if (chosenBox && isElementVisible(chosenBox)) {
      const single = chosenBox.querySelector('a.chosen-single');
      const currentTxt = single?.querySelector('span')?.textContent || '';
      if (matchScore(currentTxt) >= 90) return true;

      if (single) {
        single.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        single.click();
        await sleep(250);

        const items = Array.from(chosenBox.querySelectorAll('ul.chosen-results li.active-result, ul.chosen-results li'));
        let bestLi = null, bestSc = 0;
        for (const li of items) {
          const sc = matchScore(li.textContent);
          if (sc > bestSc) { bestSc = sc; bestLi = li; }
        }
        if (bestLi) {
          bestLi.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
          bestLi.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
          bestLi.click();
          await sleep(180);
          return true;
        }
      }
    }

    // 2. Select2 / standard <select> fallback
    const allSelects = Array.from(document.querySelectorAll('select'))
      .filter((s) => !s.closest('#__autofill_pro_bar__, #__afp_start_modal__, #__afp_photo_modal__, #__afp_ref_modal__, #__afp_doc_modal__'));
    const purposeSelect = document.getElementById('visaPurposeDropdown') || allSelects.find((s) =>
      Array.from(s.options).some((o) => /select\s*purpose|business\s*visa\s*\(b1\)|tourist\s*visa\s*\(t1\)/i.test(o.text))
    );
    if (!purposeSelect) return false;

    const options = Array.from(purposeSelect.options);
    let bestOpt = null, bestScore = 0;
    for (const o of options) {
      const sc = matchScore(o.text);
      if (sc > bestScore) { bestScore = sc; bestOpt = o; }
    }
    if (!bestOpt) return false;

    const s2Container = purposeSelect.nextElementSibling?.classList?.contains('select2')
      ? purposeSelect.nextElementSibling
      : purposeSelect.parentElement?.querySelector('.select2-container');
    const s2Trigger = s2Container?.querySelector('.select2-selection');

    if (s2Trigger) {
      const currentRendered = s2Trigger.querySelector('.select2-selection__rendered')?.textContent || '';
      if (matchScore(currentRendered) >= 90) return true;

      s2Trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      s2Trigger.click();
      await sleep(250);

      const resultItems = Array.from(document.querySelectorAll('.select2-results__option'));
      let bestLi = null, bestLiScore = 0;
      for (const li of resultItems) {
        const sc = matchScore(li.textContent);
        if (sc > bestLiScore) { bestLiScore = sc; bestLi = li; }
      }
      if (bestLi) {
        bestLi.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
        bestLi.click();
        await sleep(150);
        return true;
      }
    }

    purposeSelect.value = bestOpt.value;
    dispatchFieldEvents(purposeSelect, true);
    const rendered = s2Container?.querySelector('.select2-selection__rendered');
    if (rendered) {
      rendered.textContent = bestOpt.text;
      rendered.title = bestOpt.text;
    }
    return true;
  }

  /**
   * Dedicated zero-race-condition sequential engine for Step 1 (https://indianvisa-bangladesh.nic.in/visa/Registration)
   * Exact live DOM IDs: #countryname_id -> #missioncode_id -> #nationality_id -> #dob_id -> #email_id -> #email_re_id -> #jouryney_id -> #visaPurposeDropdown_chosen
   */
  async function fillLiveRegistrationPage(profile) {
    let filledCount = 0;
    const countryEl = document.getElementById('countryname_id') || document.querySelector('[name="appl.countryname"]');
    const missionEl = document.getElementById('missioncode_id') || document.querySelector('[name="appl.missioncode"]');
    const natEl = document.getElementById('nationality_id') || document.querySelector('[name="appl.nationality"]');
    const dobEl = document.getElementById('dob_id') || document.querySelector('[name="appl.birthdate"]');
    const emailEl = document.getElementById('email_id') || document.querySelector('[name="appl.email"]');
    const reEmailEl = document.getElementById('email_re_id') || document.querySelector('[name="appl.email_re"]');
    const journeyEl = document.getElementById('jouryney_id') || document.querySelector('[name="appl.journeydate"]');

    // 1. Country/Region you are applying visa from* -> BANGLADESH (BGD)
    if (countryEl) {
      if (countryEl.value !== 'BGD') {
        if (!setSelectValue(countryEl, profile.countryApplyingFrom || 'BANGLADESH')) {
          countryEl.value = 'BGD';
          countryEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
        filledCount++;
        // Let change_pia("BGD", "missioncode_id") finish resetting #missioncode_id before touching it!
        await sleep(450);
      } else {
        filledCount++;
      }
    }

    // 2. Indian Mission/Office* -> BGDS (Sylhet), BGDD (Dhaka), BGDC (Chittagong), BGDK (Khulna), BGDR (Rajshahi)
    if (missionEl) {
      const missionName = inferMissionFromProfile(profile);
      const missionCodeMap = {
        'BANGLADESH-CHITTAGONG': 'BGDC',
        'BANGLADESH-DHAKA': 'BGDD',
        'BANGLADESH-KHULNA': 'BGDK',
        'BANGLADESH-RAJSHAHI': 'BGDR',
        'BANGLADESH-SYLHET': 'BGDS'
      };
      const wantCode = missionCodeMap[missionName] || 'BGDD';

      for (let i = 0; i < 12; i++) {
        if (missionEl.options.length > 1) break;
        await sleep(300);
      }

      if (missionEl.value !== wantCode) {
        const hasCode = Array.from(missionEl.options).some((o) => o.value === wantCode);
        if (hasCode) {
          missionEl.value = wantCode;
          missionEl.dispatchEvent(new Event('change', { bubbles: true }));
          missionEl.dispatchEvent(new Event('blur', { bubbles: true }));
          highlightElement(missionEl);
          filledCount++;
        } else if (setSelectValue(missionEl, missionName)) {
          filledCount++;
        }
      } else {
        // Already selected, make sure nationality options exist
        if (natEl && natEl.options.length <= 1) {
          missionEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
        filledCount++;
      }
    }

    // 3. Fill DOB, Email, Re-enter Email, and Expected Date of Arrival IMMEDIATELY while fetchNationality runs in parallel!
    if (dobEl && isRealValue(profile.dob)) {
      if (setInputValue(dobEl, normalizeDateDDMMYYYY(profile.dob))) filledCount++;
    }

    if (isRealValue(profile.email)) {
      const em = profile.email.trim();
      if (emailEl && setInputValue(emailEl, em)) filledCount++;
      await sleep(80);
      if (reEmailEl && setInputValue(reEmailEl, em)) filledCount++;
    }

    if (journeyEl) {
      const arrivalVal = getSafeArrivalDate(profile.expectedArrivalDate);
      if (setInputValue(journeyEl, arrivalVal)) filledCount++;
      setTimeout(() => {
        if (!journeyEl.value.trim()) setInputValue(journeyEl, arrivalVal);
      }, 400);
    }

    // 4. Nationality/Region* -> ALWAYS default to BANGLADESH (BGD) both via polling AND live MutationObserver!
    const selectBangladeshNationality = () => {
      if (!natEl) return false;
      const bgdOpt = Array.from(natEl.options).find(
        (o) => o.value === 'BGD' || normalize(o.text) === 'BANGLADESH'
      );
      if (!bgdOpt) return false;
      if (natEl.value !== bgdOpt.value) {
        natEl.value = bgdOpt.value;
        natEl.selectedIndex = Array.from(natEl.options).indexOf(bgdOpt);
        natEl.dispatchEvent(new Event('change', { bubbles: true }));
        natEl.dispatchEvent(new Event('blur', { bubbles: true }));
        highlightElement(natEl);
      }
      return true;
    };

    if (natEl) {
      // Attach a live MutationObserver so even if NIC's fetchNationality takes 10+ seconds or Mission changes later,
      // BANGLADESH is selected the exact millisecond the options arrive!
      if (window.__afpNatObserver) window.__afpNatObserver.disconnect();
      window.__afpNatObserver = new MutationObserver(() => {
        if (selectBangladeshNationality()) {
          setTimeout(() => fillSelect2VisitingFor(profile.visaType || 'TOURIST VISA'), 450);
        }
      });
      window.__afpNatObserver.observe(natEl, { childList: true });

      let natDone = selectBangladeshNationality();
      for (let i = 0; !natDone && i < 30; i++) {
        if (i === 5 && missionEl && missionEl.value && natEl.options.length <= 1) {
          // Re-trigger get_nationality once if AJAX didn't start
          missionEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
        await sleep(300);
        natDone = selectBangladeshNationality();
      }
      if (natDone) filledCount++;
    }

    // 5. Visiting India for* (jQuery Chosen #visaPurposeDropdown_chosen, appears after Nationality AJAX!)
    for (let v = 0; v < 14; v++) {
      await sleep(350);
      const ok = await fillSelect2VisitingFor(profile.visaType || 'TOURIST VISA');
      if (ok) { filledCount++; break; }
    }

    return filledCount;
  }

  function autoRepairProfileFromRawText(profile) {
    if (!profile || !profile.rawExtractedText || typeof VisaParser === 'undefined') return false;
    try {
      const { profile: fresh } = VisaParser.parseVisaText(profile.rawExtractedText);
      const keys = [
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
      for (const k of keys) {
        if (!isRealValue(profile[k]) && isRealValue(fresh[k])) {
          profile[k] = fresh[k];
          repaired++;
        }
      }
      if (isRealValue(fresh.spouseName) && profile.maritalStatus !== '0') {
        profile.maritalStatus = '0';
        repaired++;
      }
      if (repaired > 0 && chrome?.storage?.local) {
        chrome.storage.local.get([STATE_KEY], (res) => {
          const st = res[STATE_KEY];
          if (st && Array.isArray(st.profiles)) {
            const idx = st.profiles.findIndex((p) => p.id === profile.id);
            if (idx >= 0) {
              st.profiles[idx] = profile;
              chrome.storage.local.set({ [STATE_KEY]: st });
            }
          }
        });
      }
      return repaired > 0;
    } catch (_) {
      return false;
    }
  }

  // ==================== MAIN AUTOFILL ENGINE ====================
  async function runAutofill(profile, isAutoActive = false, allProfiles = null) {
    // Auto-repair any missing fields (Birth Place, Passport Issue/Expiry, Address, Family) on older saved profiles!
    autoRepairProfileFromRawText(profile);

    // Dedicated sequential engine for live Step 1 Registration (zero AJAX/change_pia race conditions!)
    if (document.getElementById('countryname_id') && document.getElementById('missioncode_id')) {
      const filledCount = await fillLiveRegistrationPage(profile);
      const detectedPage = detectCurrentPage();
      const hasCaptcha = focusCaptchaField();
      const statusMsg = `✅ Filled ${filledCount} field(s) (${detectedPage}).${hasCaptcha ? ' Enter CAPTCHA & click Continue!' : ' Ready!'}`;
      if (allProfiles) renderOnPageWidget(allProfiles, profile.id, isAutoActive, statusMsg);
      else if (chrome?.storage?.local) {
        chrome.storage.local.get([STATE_KEY], (res) => {
          renderOnPageWidget(res[STATE_KEY]?.profiles || [profile], profile.id, isAutoActive, statusMsg);
        });
      }
      return { ok: true, filledCount, detectedPage };
    }

    const usedElements = new Set();
    const pendingWave2And3 = [];
    let filledCount = 0;

    for (const rule of FIELD_RULES.filter((r) => r.wave === 1)) {
      if (rule.condition && !rule.condition(profile)) continue;
      const val = rule.get(profile);
      if (!rule.allowBool && !rule.allowNill && !isRealValue(val)) continue;
      if (rule.allowNill && (val === undefined || val === null || val === '')) continue;

      const el = findTargetElement(rule, usedElements);
      if (!el) continue;
      if (setInputValue(el, val)) {
        usedElements.add(el);
        filledCount++;
      }
    }

    for (const rule of FIELD_RULES.filter((r) => r.wave === 2 || r.wave === 3)) {
      if (rule.condition && !rule.condition(profile)) continue;
      const val = rule.get(profile);
      if (!rule.allowBool && !rule.allowNill && !isRealValue(val)) continue;
      pendingWave2And3.push({ rule, val, done: false });
    }

    for (let attempt = 0; attempt < 10; attempt++) {
      const remaining = pendingWave2And3.filter((item) => !item.done);
      if (remaining.length === 0) break;
      await sleep(attempt === 0 ? 500 : 450);

      let progressThisRound = false;
      for (const item of remaining) {
        const el = findTargetElement(item.rule, usedElements);
        if (!el) continue;
        if (setInputValue(el, item.val)) {
          usedElements.add(el);
          item.done = true;
          filledCount++;
          progressThisRound = true;
        }
      }
      if (attempt >= 2 && !progressThisRound) {
        const anySelectWaiting = remaining.some((item) => {
          const el = findTargetElement(item.rule, usedElements);
          return el && el.tagName === 'SELECT' && el.options.length <= 1;
        });
        if (!anySelectWaiting) break;
      }
    }

    // ---- Step 1 Registration positional fallback (Country -> Mission -> Nationality -> Arrival -> Visiting India For) ----
    if (window.location.href.toLowerCase().includes('registration')) {
      const formScope = document.querySelector('form') || document.body;
      const visibleSelects = Array.from(formScope.querySelectorAll('select')).filter(isElementVisible);
      const visibleTextInputs = Array.from(formScope.querySelectorAll('input[type="text"], input[type="email"], input:not([type])'))
        .filter((el) => isElementVisible(el) && !isCaptchaElement(el));

      const missionVal = inferMissionFromProfile(profile);
      const natVal = profile.nationality || 'BANGLADESH';
      if (visibleSelects[0]) {
        if (!visibleSelects[0].value || visibleSelects[0].value === '-1') {
          if (setSelectValue(visibleSelects[0], profile.countryApplyingFrom || 'BANGLADESH')) filledCount++;
        } else if (visibleSelects[1] && visibleSelects[1].options.length <= 1) {
          // Country is already BANGLADESH, re-fire change so NIC loads Indian Mission/Office options
          dispatchFieldEvents(visibleSelects[0], true);
        }
      }
      for (let retry = 0; retry < 10; retry++) {
        const sNow = Array.from(formScope.querySelectorAll('select')).filter(isElementVisible);
        const missionOk = !sNow[1] || (sNow[1].value && sNow[1].value !== '-1' && !/^select/i.test(sNow[1].options[sNow[1].selectedIndex]?.text || ''));
        const natOk = !sNow[2] || (sNow[2].value && sNow[2].value !== '-1' && !/^select/i.test(sNow[2].options[sNow[2].selectedIndex]?.text || ''));
        const visitOk = !sNow[3] || (sNow[3].value && sNow[3].value !== '-1' && !/^select/i.test(sNow[3].options[sNow[3].selectedIndex]?.text || ''));
        if (missionOk && natOk && visitOk) break;
        await sleep(450);
        if (!missionOk && sNow[1]) {
          if (sNow[1].options.length <= 1 && sNow[0]) dispatchFieldEvents(sNow[0], true);
          else if (setSelectValue(sNow[1], missionVal)) filledCount++;
        }
        if (!natOk && sNow[2]) {
          if (sNow[2].options.length <= 1 && sNow[1] && missionOk) dispatchFieldEvents(sNow[1], true);
          else if (setSelectValue(sNow[2], natVal)) filledCount++;
        }
        if (!visitOk && sNow[3] && setSelectValue(sNow[3], profile.visaType || 'TOURIST VISA')) filledCount++;
      }

      // Re-verify Email ID & Re-enter Email ID in exact order so "Email ids do not match." never appears!
      if (isRealValue(profile.email) && visibleTextInputs.length >= 3) {
        const emailEl = document.querySelector('#email_id, #email, [name="email"]') || visibleTextInputs[1];
        const reEmailEl = document.querySelector('#reemail_id, #reemail, [name="reemail"]') || visibleTextInputs[2];
        if (emailEl && reEmailEl && emailEl !== reEmailEl) {
          setInputValue(emailEl, profile.email.trim());
          setInputValue(reEmailEl, profile.email.trim());
        }
      }

      const arrivalVal = getSafeArrivalDate(profile.expectedArrivalDate);
      if (visibleTextInputs.length >= 4 && !visibleTextInputs[3].value.trim()) {
        if (setInputValue(visibleTextInputs[3], arrivalVal)) filledCount++;
      }

      // Fill Select2 "Visiting India for*" dropdown (appears after Country -> Mission -> Nationality!)
      for (let vRetry = 0; vRetry < 6; vRetry++) {
        const ok = await fillSelect2VisitingFor(profile.visaType || 'TOURIST VISA');
        if (ok) { filledCount++; break; }
        await sleep(450);
      }
    }

    // ---- Step 2 Applicant & Passport Details fallback (Birth Place + Date of Issue + Date of Expiry + Other Passport = NO!) ----
    const pageBodyText = document.body?.innerText || '';
    if (
      window.location.href.toLowerCase().includes('basicdetails') ||
      document.querySelector('#surname, [name="appl.surname"]') ||
      /passport\s*details/i.test(pageBodyText)
    ) {
      const scope = document.querySelector('form') || document.body;
      const textInputs = Array.from(scope.querySelectorAll('input[type="text"], input:not([type])')).filter(isElementVisible);

      // 2A. Town/City of birth + Country/Region of birth (BANGLADESH)
      const bpVal = getBirthPlaceFallback(profile);
      if (bpVal) {
        const bpInput = textInputs.find((el) => /birth/i.test(el.id + ' ' + el.name + ' ' + getElementLabel(el)) && !/dob|date/i.test(el.id + ' ' + el.name + ' ' + getElementLabel(el)));
        if (bpInput && !bpInput.value.trim() && setInputValue(bpInput, bpVal)) filledCount++;
      }
      const birthCountrySel = Array.from(scope.querySelectorAll('select')).find((s) =>
        isElementVisible(s) && /country(?:\s*\/\s*region)?\s*of\s*birth/i.test(getElementLabel(s) + ' ' + getElementRightHint(s))
      );
      if (birthCountrySel && (!birthCountrySel.value || /select/i.test(birthCountrySel.options[birthCountrySel.selectedIndex]?.text || ''))) {
        if (setSelectValue(birthCountrySel, profile.birthCountry || 'BANGLADESH')) filledCount++;
      }

      // 2B. Main Passport Details: Passport Number, Place of Issue, Date of Issue*, Date of Expiry*
      // Exclude "other passport" / "ic_" fields so we ONLY target the main Passport Details section
      const isMainPptField = (el) => !/other|ic_|prev_ppt/i.test(`${el.id || ''} ${el.name || ''}`);
      const sigOf = (el) => `${el.id || ''} ${el.name || ''} ${getElementLabel(el)} ${getElementRightHint(el)}`;

      const pptNoInput = textInputs.find((el) => isMainPptField(el) && /passport\s*(?:number|no)/i.test(sigOf(el)));
      if (pptNoInput && isBlankOrDatePlaceholder(pptNoInput.value) && isRealValue(profile.passportNumber)) {
        if (setInputValue(pptNoInput, profile.passportNumber)) filledCount++;
      }

      const pptPlaceInput = textInputs.find((el) => isMainPptField(el) && /place\s*of\s*issue/i.test(sigOf(el)));
      if (pptPlaceInput && isBlankOrDatePlaceholder(pptPlaceInput.value) && isRealValue(profile.passportIssuePlace)) {
        if (setInputValue(pptPlaceInput, profile.passportIssuePlace)) filledCount++;
      }

      const issueDateNorm = normalizeDateDDMMYYYY(profile.passportIssueDate);
      const expiryDateNorm = normalizeDateDDMMYYYY(profile.passportExpiryDate);

      let issueInput = textInputs.find((el) => isMainPptField(el) && /date\s*of\s*issue|issue_date/i.test(sigOf(el)));
      let expiryInput = textInputs.find((el) => isMainPptField(el) && /date\s*of\s*expiry|expiry_date/i.test(sigOf(el)));

      // Positional backup right after Passport Number / Place of Issue (fields holding "( dd/mm/yyyy )")
      const anchorIdx = pptPlaceInput ? textInputs.indexOf(pptPlaceInput) : (pptNoInput ? textInputs.indexOf(pptNoInput) + 1 : -1);
      if (anchorIdx >= 0) {
        if (!issueInput && textInputs[anchorIdx + 1] && isMainPptField(textInputs[anchorIdx + 1])) issueInput = textInputs[anchorIdx + 1];
        if (!expiryInput && textInputs[anchorIdx + 2] && isMainPptField(textInputs[anchorIdx + 2])) expiryInput = textInputs[anchorIdx + 2];
      }

      const forceSetDateField = (el, val) => {
        if (!el || !isRealValue(val)) return false;
        if (!isBlankOrDatePlaceholder(el.value) && normalizeDateDDMMYYYY(el.value) === val) return false;
        el.style.color = '#000000';
        const ok = setInputValue(el, val);
        // Guard against NIC's "( dd/mm/yyyy )" placeholder script reverting the value on blur
        setTimeout(() => {
          if (isBlankOrDatePlaceholder(el.value)) {
            setInputValue(el, val);
          }
        }, 350);
        return ok;
      };

      if (issueInput && forceSetDateField(issueInput, issueDateNorm)) filledCount++;
      if (expiryInput && forceSetDateField(expiryInput, expiryDateNorm)) filledCount++;

      // 2C. "Any other valid Passport/Identity Certificate(IC) held" -> ALWAYS default to No!
      const allRadios = Array.from(scope.querySelectorAll('input[type="radio"]')).filter(isElementVisible);
      const seenRadioNames = new Set();
      for (const r of allRadios) {
        const key = r.name || r.id;
        if (!key || seenRadioNames.has(key)) continue;
        seenRadioNames.add(key);
        const rowCtx = cleanLabelText(
          (r.closest('tr, .row, .form-group, .form_row, div')?.textContent || '') + ' ' +
          (r.closest('tr, div')?.previousElementSibling?.textContent || '') + ' ' +
          (r.name || '') + ' ' + (r.id || '')
        );
        if (/other\s*valid\s*passport|identity\s*certificate|other_ppt|other_pass|ic_flag/i.test(rowCtx)) {
          if (setInputValue(r, 'NO')) filledCount++;
        }
      }
    }

    // ---- Step 3 Family & Address fallback (Present Address + Permanent Address + Father + Mother + Mobile!) ----
    const isStep3Page =
      window.location.href.toLowerCase().includes('address') ||
      window.location.href.toLowerCase().includes('family') ||
      Boolean(document.querySelector('#pres_add1, [name="appl.pres_add1"], [name*="pres_add"], #fthrname, [name="appl.fthrname"], [name*="father"]')) ||
      (/present\s*address/i.test(pageBodyText) && (/permanent\s*address/i.test(pageBodyText) || /father'?s\s*details/i.test(pageBodyText)));

    if (isStep3Page) {
      const scope = document.querySelector('form') || document.body;
      const inputs = Array.from(scope.querySelectorAll('input[type="text"], input:not([type])')).filter(isElementVisible);

      const mobileVal = getMobileFallback(profile);
      const isdSelect = Array.from(scope.querySelectorAll('select')).find((s) =>
        isElementVisible(s) && (/880|isd/i.test(s.options[s.selectedIndex]?.text || s.id || s.name) || /^mobile\s*no/i.test(getElementLabel(s)))
      );
      if (isdSelect && isRealValue(mobileVal)) {
        const mobInput = isdSelect.nextElementSibling?.tagName === 'INPUT'
          ? isdSelect.nextElementSibling
          : isdSelect.parentElement?.querySelector('input[type="text"], input:not([type])');
        if (mobInput && !mobInput.value.trim() && setInputValue(mobInput, mobileVal)) filledCount++;
      }

      const presHouseVal = (profile.presentHouse || profile.permHouse || '').slice(0, 35);
      const presCityVal = (profile.presentCity || profile.permCity || '').slice(0, 35);
      const presDistVal = (profile.presentDistrict || profile.presentState || profile.permState || '').slice(0, 35);
      const permHouseVal = (profile.permHouse || profile.presentHouse || '').slice(0, 35);
      const permCityVal = (profile.permCity || profile.presentCity || '').slice(0, 35);
      const permDistVal = (profile.permState || profile.presentDistrict || profile.presentState || '').slice(0, 35);

      const byLabelOrHint = (lblRe, hintRe = null) => inputs.filter((el) => {
        const lbl = getElementLabel(el);
        const hint = getElementRightHint(el);
        return lblRe.test(lbl) || (hintRe && hintRe.test(hint));
      });

      const houses = byLabelOrHint(/house\s*no\.?\s*\/?\s*street/i, /present\s*address|permanent\s*address/i);
      if (houses[0] && !houses[0].value.trim() && isRealValue(presHouseVal) && setInputValue(houses[0], presHouseVal)) filledCount++;
      if (houses[1] && !houses[1].value.trim() && isRealValue(permHouseVal) && setInputValue(houses[1], permHouseVal)) filledCount++;

      const cities = byLabelOrHint(/village\s*\/\s*town\s*\/\s*city/i, /village\s*\/\s*town\s*\/\s*city/i);
      if (cities[0] && !cities[0].value.trim() && isRealValue(presCityVal) && setInputValue(cities[0], presCityVal)) filledCount++;
      if (cities[1] && !cities[1].value.trim() && isRealValue(permCityVal) && setInputValue(cities[1], permCityVal)) filledCount++;

      const states = byLabelOrHint(/state\s*\/\s*province\s*\/\s*district/i, /state\s*\/\s*province\s*\/\s*district/i);
      if (states[0] && !states[0].value.trim() && isRealValue(presDistVal) && setInputValue(states[0], presDistVal)) filledCount++;
      if (states[1] && !states[1].value.trim() && isRealValue(permDistVal) && setInputValue(states[1], permDistVal)) filledCount++;

      const postalInput = byLabelOrHint(/postal\s*\/\s*zip|pincode/i, /postal\s*\/\s*zip/i)[0];
      if (postalInput && !postalInput.value.trim() && isRealValue(profile.presentPostal) && setInputValue(postalInput, profile.presentPostal)) filledCount++;

      const phoneInput = byLabelOrHint(/^phone\s*no/i, /^phone\s*number$/i)[0];
      if (phoneInput && !phoneInput.value.trim() && isRealValue(profile.presentPhone) && setInputValue(phoneInput, profile.presentPhone)) filledCount++;

      // Father & Mother Name (matches left "Name *" OR right "Applicant's Father Name" / "Applicant's Mother Name")
      const fatherNameInput = inputs.find((el) => /father\s*name/i.test(getElementRightHint(el) + ' ' + el.id + ' ' + el.name));
      const motherNameInput = inputs.find((el) => /mother\s*name/i.test(getElementRightHint(el) + ' ' + el.id + ' ' + el.name));
      const names = byLabelOrHint(/^name$/i);
      const fNameTarget = fatherNameInput || names[0];
      const mNameTarget = motherNameInput || names[1];
      if (fNameTarget && !fNameTarget.value.trim() && isRealValue(profile.fatherName) && setInputValue(fNameTarget, profile.fatherName)) filledCount++;
      if (mNameTarget && !mNameTarget.value.trim() && isRealValue(profile.motherName) && setInputValue(mNameTarget, profile.motherName)) filledCount++;

      const fatherBpVal = profile.fatherBirthPlace || getBirthPlaceFallback(profile);
      const motherBpVal = profile.motherBirthPlace || getBirthPlaceFallback(profile);
      const spouseBpVal = profile.spouseBirthPlace || getBirthPlaceFallback(profile);
      const birthPlaces = byLabelOrHint(/^place\s*of\s*birth$/i, /^place\s*of\s*birth$/i);
      if (birthPlaces[0] && !birthPlaces[0].value.trim() && isRealValue(fatherBpVal) && setInputValue(birthPlaces[0], fatherBpVal)) filledCount++;
      if (birthPlaces[1] && !birthPlaces[1].value.trim() && isRealValue(motherBpVal) && setInputValue(birthPlaces[1], motherBpVal)) filledCount++;
      if (birthPlaces[2] && !birthPlaces[2].value.trim() && isRealValue(spouseBpVal) && setInputValue(birthPlaces[2], spouseBpVal)) filledCount++;

      // Step 3 Radios: Pakistan Heritage (Grandfather/Grandmother) & Military/Police Organization -> ALWAYS default NO!
      const step3Radios = Array.from(scope.querySelectorAll('input[type="radio"]')).filter(isElementVisible);
      const seenStep3RadioNames = new Set();
      for (const r of step3Radios) {
        const key = r.name || r.id;
        if (!key || seenStep3RadioNames.has(key)) continue;
        seenStep3RadioNames.add(key);
        const ctx = cleanLabelText(
          (r.closest('tr, .row, .form-group, .form_row, div')?.textContent || '') + ' ' +
          (r.closest('tr, div')?.previousElementSibling?.textContent || '') + ' ' +
          (r.name || '') + ' ' + (r.id || '')
        );
        if (/pakistan|grandfather|grandmother|grand_?parent|military|semi-military|police|security\s*org|prev_org/i.test(ctx)) {
          if (setInputValue(r, 'NO')) filledCount++;
        }
      }

      // Father, Mother & Spouse Country/Region of birth + Nationality + Previous Nationality -> ALWAYS default BANGLADESH
      const bdSelects = Array.from(scope.querySelectorAll('select')).filter((s) =>
        isElementVisible(s) && /country(?:\s*\/\s*region)?\s*of\s*birth|previous\s*nationality|nationality\s*\/\s*region/i.test(getElementLabel(s) + ' ' + getElementRightHint(s) + ' ' + s.id + ' ' + s.name)
      );
      for (const s of bdSelects) {
        if (!s.value || /select/i.test(s.options[s.selectedIndex]?.text || '')) {
          if (setSelectValue(s, 'BANGLADESH')) filledCount++;
        }
      }

      const occOfSelect = Array.from(scope.querySelectorAll('select')).find((s) =>
        isElementVisible(s) && /specify\s*below\s*occupation/i.test(getElementLabel(s))
      );
      if (occOfSelect && (!occOfSelect.value || /select/i.test(occOfSelect.options[occOfSelect.selectedIndex]?.text || ''))) {
        const want = (profile.maritalStatus === '0' || normalize(profile.maritalStatus) === 'MARRIED') ? 'HUSBAND' : 'FATHER';
        if (setSelectValue(occOfSelect, want) || setSelectValue(occOfSelect, 'SPOUSE') || setSelectValue(occOfSelect, 'FATHER')) filledCount++;
      }
    }

    // ---- Step 4 Reference & Stay Details fallback ----
    if (window.location.href.toLowerCase().includes('visa') || /reference\s*name\s*in\s*india|places\s*(?:likely\s*)?to\s*be\s*visited/i.test(document.body?.innerText || '')) {
      const scope = document.querySelector('form') || document.body;
      const refInputs = Array.from(scope.querySelectorAll('input[type="text"], input:not([type])')).filter(isElementVisible);

      // Ensure Places to be Visited defaults to KOLKATA, CHENNAI, SIKKIM
      const placesVal = (isRealValue(profile.placesToVisit) && profile.placesToVisit.trim().toUpperCase() !== 'KOLKATA')
        ? profile.placesToVisit
        : (isRealValue(profile.placesToVisit1) ? profile.placesToVisit1 : 'KOLKATA, CHENNAI, SIKKIM');
      const placesInput = refInputs.find((el) =>
        /place_visit1|places_to_be_visited/i.test(el.id + ' ' + el.name) ||
        /places\s*(?:likely\s*)?to\s*be\s*visited/i.test(getElementLabel(el) + ' ' + getElementRightHint(el))
      );
      if (placesInput && !placesInput.value.trim() && setInputValue(placesInput, placesVal)) filledCount++;

      const idxIndia = refInputs.findIndex((el) => /reference\s*name\s*in\s*india/i.test(getElementLabel(el)) || /nameofsponsor_ind/i.test(el.id + el.name));
      if (idxIndia >= 0) {
        if (!refInputs[idxIndia].value.trim() && isRealValue(profile.refIndiaName) && setInputValue(refInputs[idxIndia], profile.refIndiaName)) filledCount++;
        if (refInputs[idxIndia + 1] && !refInputs[idxIndia + 1].value.trim() && isRealValue(profile.refIndiaAddr1 || profile.refIndiaAddress) && setInputValue(refInputs[idxIndia + 1], profile.refIndiaAddr1 || profile.refIndiaAddress)) filledCount++;
        if (refInputs[idxIndia + 2] && !refInputs[idxIndia + 2].value.trim() && isRealValue(profile.refIndiaAddr2) && setInputValue(refInputs[idxIndia + 2], profile.refIndiaAddr2)) filledCount++;
        const phoneIndia = refInputs.slice(idxIndia + 1, idxIndia + 6).find((el) => /^phone$/i.test(getElementLabel(el)) || /phoneofsponsor_ind/i.test(el.id + el.name));
        if (phoneIndia && !phoneIndia.value.trim() && isRealValue(profile.refIndiaPhone) && setInputValue(phoneIndia, profile.refIndiaPhone)) filledCount++;
      }

      const distSelect = Array.from(scope.querySelectorAll('select')).find((s) =>
        isElementVisible(s) && (/^district$/i.test(getElementLabel(s)) || /distofsponsor_ind/i.test(s.id + s.name))
      );
      if (distSelect && isRealValue(profile.refIndiaDistrict)) {
        for (let r = 0; r < 6; r++) {
          if (setSelectValue(distSelect, profile.refIndiaDistrict)) { filledCount++; break; }
          await sleep(450);
        }
      }

      const idxBd = refInputs.findIndex((el) => /reference\s*name\s*in\s*(?:bangladesh|home)/i.test(getElementLabel(el)) || /nameofsponsor_msn/i.test(el.id + el.name));
      if (idxBd >= 0) {
        if (!refInputs[idxBd].value.trim() && isRealValue(profile.refHomeName) && setInputValue(refInputs[idxBd], profile.refHomeName)) filledCount++;
        if (refInputs[idxBd + 1] && !refInputs[idxBd + 1].value.trim() && isRealValue(profile.refHomeAddr1 || profile.refHomeAddress) && setInputValue(refInputs[idxBd + 1], profile.refHomeAddr1 || profile.refHomeAddress)) filledCount++;
        if (refInputs[idxBd + 2] && !refInputs[idxBd + 2].value.trim() && isRealValue(profile.refHomeAddr2) && setInputValue(refInputs[idxBd + 2], profile.refHomeAddr2)) filledCount++;
        const phoneBd = refInputs.slice(idxBd + 1, idxBd + 6).find((el) => /^phone$/i.test(getElementLabel(el)) || /phoneofsponsor_msn/i.test(el.id + el.name));
        if (phoneBd && !phoneBd.value.trim() && isRealValue(profile.refHomePhone) && setInputValue(phoneBd, profile.refHomePhone)) filledCount++;
      }

      if (/stay\s*details/i.test(document.body?.innerText || '')) {
        const staySelectors = [
          { sel: ['#hotel_name', '#stay_place', '[name*="hotel_name"]', '[name*="stay_name"]', '[name*="place_of_stay"]'], val: profile.refIndiaName },
          { sel: ['#hotel_address', '#stay_address', '[name*="hotel_add"]', '[name*="stay_add"]'], val: profile.refIndiaAddr1 || profile.refIndiaAddress },
          { sel: ['#hotel_state', '#stay_state', '[name*="hotel_state"]', '[name*="stay_state"]'], val: profile.refIndiaState },
          { sel: ['#hotel_email', '#stay_email', '[name*="hotel_email"]', '[name*="stay_email"]'], val: profile.email },
          { sel: ['#hotel_phone', '#stay_phone', '[name*="hotel_phone"]', '[name*="stay_phone"]', '[name*="hotel_tel"]'], val: profile.refIndiaPhone }
        ];
        for (const item of staySelectors) {
          if (!isRealValue(item.val)) continue;
          for (const s of item.sel) {
            const el = document.querySelector(s);
            if (el && isElementVisible(el) && !el.value?.trim() && setInputValue(el, item.val)) { filledCount++; break; }
          }
        }
        const stayDist = document.querySelector('#hotel_district, #stay_district, [name*="hotel_dist"], [name*="stay_dist"]');
        if (stayDist && isElementVisible(stayDist) && isRealValue(profile.refIndiaDistrict)) {
          for (let r = 0; r < 6; r++) {
            if (setSelectValue(stayDist, profile.refIndiaDistrict)) { filledCount++; break; }
            await sleep(450);
          }
        }
      }
    }

    // ---- Step 5: Additional Question Details (All 6 radios = No + Declaration Checkbox!) ----
    if (
      window.location.href.toLowerCase().includes('additional') ||
      /additional\s*question|hereby\s*declare/i.test(pageBodyText)
    ) {
      const radioNames = new Set();
      document.querySelectorAll('input[type="radio"]').forEach((r) => {
        if (isElementVisible(r) && r.name) radioNames.add(r.name);
      });
      for (const name of radioNames) {
        const group = Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(name)}"]`));
        if (group.some((r) => r.checked)) continue;
        if (setInputValue(group[0], 'NO')) filledCount++;
      }
    }

    // ---- Global Default: EVERY "Country/Region of birth", "Nationality/Region", and "Previous Nationality/Region" select on ANY step -> BANGLADESH ----
    for (const s of document.querySelectorAll('select')) {
      if (!isElementVisible(s)) continue;
      const sig = getElementLabel(s) + ' ' + getElementRightHint(s) + ' ' + (s.id || '') + ' ' + (s.name || '');
      if (/country(?:\s*\/\s*region)?\s*of\s*birth|birth_country|previous\s*nationality|prev_?nat|nationality(?:\s*\/\s*region)?/i.test(sig) &&
          !/acquire\s*nationality|nationality_by/i.test(sig)) {
        if (!s.value || s.value === '-1' || /select/i.test(s.options[s.selectedIndex]?.text || '')) {
          if (setSelectValue(s, 'BANGLADESH')) filledCount++;
        }
      }
    }

    // ---- Global Declaration Checkbox Auto-Tick ("I ..., hereby declare that the information furnished above is correct...") ----
    for (const chk of document.querySelectorAll('input[type="checkbox"]')) {
      if (!isElementVisible(chk) || chk.checked) continue;
      const ctx = (
        (chk.closest('tr, p, div, label, td')?.textContent || '') + ' ' +
        (chk.parentElement?.textContent || '') + ' ' +
        (chk.id || '') + ' ' + (chk.name || '')
      ).toLowerCase();
      if (/hereby\s*declare|information\s*furnished\s*above|deportation|blacklisting|declare|undertaking/i.test(ctx) ||
          window.location.href.toLowerCase().includes('additional')) {
        chk.click();
        if (!chk.checked) {
          chk.checked = true;
          dispatchFieldEvents(chk, true);
        }
        highlightElement(chk);
        filledCount++;
      }
    }

    const detectedPage = detectCurrentPage();
    const hasCaptcha = focusCaptchaField();
    const statusMsg = filledCount > 0
      ? `✅ Filled ${filledCount} field(s) (${detectedPage}).${hasCaptcha ? ' Enter CAPTCHA & click Next Page!' : ' Check & click Next Page >'}`
      : (detectedPage === 'Confirm Details'
        ? '✅ Verify all details & click Next Page >'
        : (detectedPage === 'Document Upload (PDF)'
          ? '📄 Choose Passport PDF & click Upload Document.'
          : `${detectedPage} ready.`));

    if (allProfiles) renderOnPageWidget(allProfiles, profile.id, isAutoActive, statusMsg);
    else if (chrome?.storage?.local) {
      chrome.storage.local.get([STATE_KEY], (res) => {
        renderOnPageWidget(res[STATE_KEY]?.profiles || [profile], profile.id, isAutoActive, statusMsg);
      });
    }

    return { ok: true, filledCount, detectedPage };
  }

  function inspectPageFields() {
    const list = [];
    for (const el of document.querySelectorAll('input, select, textarea')) {
      if (!isElementVisible(el)) continue;
      if (el.type === 'submit' || el.type === 'button') continue;
      list.push({
        tag: el.tagName.toLowerCase(),
        type: el.type || el.tagName.toLowerCase(),
        id: el.id || '',
        name: el.name || '',
        label: getElementLabel(el).slice(0, 60)
      });
    }
    return list;
  }

  // ==================== BOOT ON INDIAN VISA PORTAL ====================
  function bootOnVisaPortal() {
    const host = window.location.hostname.toLowerCase();
    const isVisaHost =
      host.includes('indianvisa') ||
      host.includes('ivacbd') ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      window.location.protocol === 'file:';
    if (!isVisaHost || !chrome?.storage?.local) return;

    chrome.storage.local.get([STATE_KEY, SESSION_KEY, 'indian_visa_profiles_v1'], (res) => {
      const state = res[STATE_KEY] || { profiles: [], selectedId: null };
      let profiles = state.profiles || [];
      if (profiles.length === 0 && Array.isArray(res.indian_visa_profiles_v1)) profiles = res.indian_visa_profiles_v1;
      const visibleProfiles = profiles.filter((p) => !p.hidden);
      const session = res[SESSION_KEY];
      const explicitlyPaused = session && session.enabled === false;
      const page = detectCurrentPage();

      if (visibleProfiles.length === 0) {
        if (window.top === window) renderOnPageWidget([], null, false, 'Upload a BGD PDF or Passport in Autofill Pro extension first.');
        return;
      }

      const targetId = (session && session.profileId) || state.selectedId || visibleProfiles[0].id;
      const activeProfile = visibleProfiles.find((p) => p.id === targetId) || visibleProfiles[0];

      // 1. Portal Home (index.html): Show tricolor widget so user can pick profile & click Next Page / Online Visa Application!
      if (page === 'Portal Home') {
        renderOnPageWidget(profiles, activeProfile.id, !explicitlyPaused, 'Click "Online Visa Application" or Next Page > to start!');
        return;
      }

      // 2. Upload Photograph page: Show clean centered Applicant Photo Modal!
      if (page === 'Upload Photograph') {
        renderOnPageWidget(profiles, activeProfile.id, true, '📷 Ready to upload Applicant Photo!');
        showPhotoUploadModal(activeProfile, profiles);
        return;
      }

      // 2b. Document Upload (PDF) page: Show Auto-Compressor & Image-to-PDF Uploader Modal (or tick verify checkbox if already Uploaded!)
      if (page === 'Document Upload (PDF)') {
        const verifyChk = document.querySelector('input[type="checkbox"]');
        if (verifyChk && isElementVisible(verifyChk) && /uploaded/i.test(document.body?.innerText || '') && !verifyChk.checked) {
          verifyChk.checked = true;
          verifyChk.click();
          verifyChk.checked = true;
        }
        renderOnPageWidget(profiles, activeProfile.id, true, '📄 Upload Passport PDF or JPG (auto-compressed <450 KB).');
        showDocumentUploaderModal();
        return;
      }

      // 3. Step 1 Registration: Show "Start Application" Modal (choose Mission, verify Email, 1-click Visa Type!)
      if (page === 'Step 1: Registration' && window.top === window && !explicitlyPaused) {
        renderOnPageWidget(profiles, activeProfile.id, true, 'Confirm Mission, Email & Visa Type in popup.');
        showStartApplicationModal(activeProfile, profiles, (chosenProfile, isManual) => {
          if (!isManual) runAutofill(chosenProfile, true, profiles);
          else renderOnPageWidget(profiles, chosenProfile.id, false, 'Manual mode selected.');
        });
        return;
      }

      // 4. Steps 2, 3, 4, 5: Auto-fill immediately!
      if (!explicitlyPaused && activeProfile) {
        chrome.storage.local.set({ [SESSION_KEY]: { enabled: true, profileId: activeProfile.id, startedAt: Date.now() } });
        if (window.top === window) renderOnPageWidget(profiles, activeProfile.id, true, `⏳ Auto-filling ${page}...`);
        setTimeout(() => runAutofill(activeProfile, true, profiles), 600);
      } else if (window.top === window) {
        renderOnPageWidget(profiles, activeProfile.id, false, 'Auto-fill paused. Click Fill Form anytime.');
      }
    });
  }

  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[STATE_KEY] && window.top === window) {
        const newState = changes[STATE_KEY].newValue || {};
        const profiles = newState.profiles || [];
        if (profiles.length > 0) {
          const chosen = profiles.find((p) => p.id === newState.selectedId) || profiles[0];
          renderOnPageWidget(profiles, chosen.id, false, `Updated: ${getDisplayName(chosen).toUpperCase()}`);
        }
      }
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'AUTOFILL_VISA_FORM' && message.profile) {
      runAutofill(message.profile, Boolean(message.autoNextPages))
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }
    if (message.type === 'INSPECT_PAGE_FIELDS') {
      sendResponse({ ok: true, fields: inspectPageFields() });
      return false;
    }
  });

  bootOnVisaPortal();
})();
