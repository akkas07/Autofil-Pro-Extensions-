/**
 * Autofill Pro — Indian Visa Content Script (v3.2)
 * Built for https://indianvisa-bangladesh.nic.in/visa/* & indianvisaonline.gov.in/visa/*
 *
 * Features:
 * - On-page floating Autofill Pro launcher bar whenever you open the Indian Visa portal:
 *   shows your saved profiles (e.g. SAJIB BAIDYA) right on the page with a 1-click "▶ Start Autofill" button!
 * - Auto-fills Step 1 -> Step 2 -> Step 3 -> Step 4 -> Photo Upload automatically as you move page to page.
 * - Active AJAX polling (up to 4.5s) for cascading dropdowns (Country -> Mission, Visa Type -> Purpose, State -> District).
 * - Intentionally NEVER solves or fills CAPTCHA fields (focuses the CAPTCHA box for manual entry).
 */
(function () {
  'use strict';

  if (window.__AUTOFILL_PRO_V352_LOADED__) return;
  window.__AUTOFILL_PRO_V352_LOADED__ = true;

  const STATE_KEY = 'autofill_pro_state_v2';
  const SESSION_KEY = 'autofill_pro_active_session';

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
      s !== '' &&
      s !== 'NILL' &&
      s !== 'NIL' &&
      s !== 'N/A' &&
      s !== 'NA' &&
      s !== '/RANK' &&
      s !== 'RANK' &&
      s !== 'NUMBER' &&
      s !== '( DD/MM/YYYY )'
    );
  }

  function getDisplayName(p) {
    return [p.givenName, p.surname].filter(Boolean).join(' ').trim() || p.passportNumber || 'Unnamed Applicant';
  }

  function inferMissionFromProfile(profile) {
    // 1. Check BGD Web File Number prefix first if present (BGDS=Sylhet, BGDD=Dhaka, BGDC=Chittagong, BGDK=Khulna, BGDR=Rajshahi)
    const idCandidates = [profile.sourceApplicationId, profile.rawExtractedText || ''].join(' ');
    const bgdMatch = idCandidates.match(/\bBGD([SDCKR])[A-Z0-9]{6,12}\b/i);
    if (bgdMatch && (!profile.indianMission || profile.indianMission === 'BANGLADESH-DHAKA')) {
      const map = {
        S: 'BANGLADESH-SYLHET',
        D: 'BANGLADESH-DHAKA',
        C: 'BANGLADESH-CHITTAGONG',
        K: 'BANGLADESH-KHULNA',
        R: 'BANGLADESH-RAJSHAHI'
      };
      const inferred = map[bgdMatch[1].toUpperCase()];
      if (inferred) return inferred;
    }
    return profile.indianMission || 'BANGLADESH-DHAKA';
  }

  function getSafeArrivalDate(raw) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (raw) {
      const m = String(raw).match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
      if (m) {
        const dt = new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
        if (!isNaN(dt.getTime()) && dt >= today) {
          return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
        }
      }
    }
    // Default to today's date (DD/MM/YYYY) if missing or expired
    return `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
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
    }, 2200);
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
      'BUSINESS PERSON': ['BUSINESS', 'BUSINESS PERSON', 'BUSINESSMAN']
    };
    const candidates = aliases[normTarget] || [normTarget];

    for (const cand of candidates) {
      const exact = options.find((o) => normalize(o.value) === cand || normalize(o.text) === cand);
      if (exact) {
        if (selectEl.value !== exact.value) {
          selectEl.value = exact.value;
          dispatchFieldEvents(selectEl);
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
        dispatchFieldEvents(selectEl);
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
        el.checked = want;
        el.click();
        el.checked = want;
        dispatchFieldEvents(el);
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

      for (const r of group) {
        const rv = normalize(r.value);
        const nextTxt = normalize((r.nextSibling && r.nextSibling.nodeType === 3 ? r.nextSibling.textContent : '') || '');
        const rlbl = normalize(getElementLabel(r));
        const isYes = rv === 'Y' || rv === 'YES' || rv === '1' || nextTxt === 'YES' || rlbl === 'YES';
        const isNo = rv === 'N' || rv === 'NO' || rv === '0' || rv === '2' || nextTxt === 'NO' || rlbl === 'NO';
        if ((wantYes && isYes) || (wantNo && isNo) || rv === normVal || nextTxt === normVal) {
          if (!r.checked) {
            r.checked = true;
            r.click();
            dispatchFieldEvents(r, true);
          }
          highlightElement(r);
          return true;
        }
      }
      return false;
    }

    const wasReadOnly = el.readOnly;
    if (wasReadOnly) el.readOnly = false;
    const strVal = String(value);
    const nativeSetter = Object.getOwnPropertyDescriptor(
      tag === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype,
      'value'
    )?.set;
    if (nativeSetter) nativeSetter.call(el, strVal);
    else el.value = strVal;
    // Skip `focus` on text/date inputs so jQuery Datepicker doesn't pop up & overwrite `( dd/mm/yyyy )`!
    dispatchFieldEvents(el, true);
    if (wasReadOnly) el.readOnly = true;
    const dp = document.getElementById('ui-datepicker-div');
    if (dp) dp.style.display = 'none';
    highlightElement(el);
    return true;
  }

  function attachApplicantPhoto(photoDataUrl) {
    if (!photoDataUrl || !photoDataUrl.startsWith('data:image/')) return false;
    // NEVER attach applicant JPG photo on PDF Document Upload pages!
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
      return true;
    } catch (_) {
      return false;
    }
  }

  const FIELD_RULES = [
    // Step 1: Registration
    { get: (p) => p.countryApplyingFrom || 'BANGLADESH', wave: 1, selectors: ['#country_id', '#countrycode', '#country', '[name="countrycode"]', '[name="country_id"]', '[name="country"]', '[name="appl.country"]'], labelPatterns: [/applying\s*visa\s*from/i, /select\s*country/i] },
    { get: (p) => inferMissionFromProfile(p), wave: 2, selectors: ['#missioncode_id', '#missioncode', '#mission_id', '#mission', '[name="missioncode"]', '[name="missioncode_id"]', '[name="mission"]'], labelPatterns: [/indian\s*mission/i, /select\s*mission/i] },
    { get: (p) => p.nationality || 'BANGLADESH', wave: 2, selectors: ['#nationality_id', '#nationality', '[name="nationality"]', '[name="nationality_id"]'], labelPatterns: [/nationality\s*\/\s*region/i, /select\s*nationality/i, /^nationality$/i] },
    { get: (p) => p.dob, wave: 1, selectors: ['#dob_id', '#dob', '[name="dob"]', '[name="dob_id"]', '[name="appl.birthdate"]', '#birthdate'], labelPatterns: [/date\s*of\s*birth/i] },
    { get: (p) => p.email, wave: 1, selectors: ['#reemail_id', '#reemail', '#email_re_id', '[name="reemail"]', '[name="re_email"]', '[name="confirm_email"]'], labelPatterns: [/re-?enter\s*email/i, /confirm\s*email/i] },
    { get: (p) => p.email, wave: 1, selectors: ['#email_id', '#email', '[name="email"]', '[name="appl.email"]'], labelPatterns: [/email\s*id/i, /email\s*address/i, /^email$/i] },
    { get: (p) => getSafeArrivalDate(p.expectedArrivalDate), wave: 1, selectors: ['#journeydate', '#journeydate_id', '#expected_arrival_date', '#expecteddate', '#arrival_date', '#arrival_date_id', '#doj', '[name="journeydate"]', '[name="expected_arrival_date"]', '[name="appl.journeydate"]', '[name="appl.expected_date"]'], labelPatterns: [/expected\s*date\s*of\s*(?:arrival|journey)/i, /date\s*of\s*arrival/i] },
    { get: (p) => p.visaType || 'TOURIST VISA', wave: 3, selectors: ['#visa_type_id', '#visa_type', '#visa_service', '[name="visa_type"]', '[name="visa_service"]', '[name="appl.visa_type"]'], labelPatterns: [/visa\s*type/i, /type\s*of\s*visa/i, /visa\s*service/i] },
    { get: (p) => p.visaPurpose || 'TOURISM', wave: 3, selectors: ['#purpose_id', '#purpose', '[name="purpose"]', '[name="appl.purpose"]', '#visa_subtype'], labelPatterns: [/^purpose/i, /visa\s*sub\s*type/i] },

    // Step 2: Personal & Passport
    { get: (p) => p.surname, wave: 1, selectors: ['#surname', '[name="appl.surname"]', '[name="surname"]'], labelPatterns: [/surname/i, /last\s*name/i] },
    { get: (p) => p.givenName, wave: 1, selectors: ['#given_name', '#applname', '[name="appl.applname"]', '[name="given_name"]'], labelPatterns: [/given\s*name/i, /first\s*name/i] },
    { get: (p) => p.gender, wave: 1, selectors: ['#gender', '#sex', '[name="appl.sex"]', '[name="sex"]'], labelPatterns: [/^gender/i, /^sex$/i] },
    { get: (p) => p.birthPlace, wave: 1, selectors: ['#birth_place', '#appl_birth_place', '[name="appl.birth_place"]', '[name="birth_place"]'], labelPatterns: [/town\s*\/\s*city\s*of\s*birth/i, /place\s*of\s*birth/i] },
    { get: (p) => p.birthCountry || 'BANGLADESH', wave: 1, selectors: ['#birth_country', '#appl_birth_country', '[name="appl.birth_country"]', '[name="birth_country"]'], labelPatterns: [/country(?:\s*\/\s*region)?\s*of\s*birth/i] },
    { get: (p) => p.nationalId, wave: 1, selectors: ['#nic_no', '[name="appl.nic_no"]', '[name="nic_no"]'], labelPatterns: [/citizenship\s*\/\s*national\s*id/i, /national\s*id/i] },
    { get: (p) => p.religion, wave: 1, selectors: ['#religion', '[name="appl.religion"]', '[name="religion"]'], labelPatterns: [/religion/i] },
    { get: (p) => (!p.visibleMark || /^(NILL|NIL|NONE)$/i.test(p.visibleMark.trim())) ? 'NA' : p.visibleMark, allowNill: true, wave: 1, selectors: ['#identity_marks', '#visual_mark', '[name="appl.visual_mark"]', '[name="visual_mark"]'], labelPatterns: [/visible\s*identification\s*mark/i] },
    { get: (p) => p.education, wave: 1, selectors: ['#edu_code', '#education', '#appl_edu_code', '[name="appl.edu_code"]', '[name="edu_code"]'], labelPatterns: [/educational\s*qualification/i] },
    { get: (p) => p.nationalityBy || 'BY BIRTH', wave: 1, selectors: ['#nationality_by', '#appl_nationality_by', '[name="appl.nationality_by"]', '[name="nationality_by"]'], labelPatterns: [/acquire\s*nationality/i] },
    { get: (p) => p.passportNumber, wave: 1, selectors: ['#passport_no', '#passport_number', '[name="appl.passport_number"]', '[name="appl.passport_no"]', '[name="passport_no"]'], labelPatterns: [/passport\s*number/i, /^passport\s*no/i] },
    { get: (p) => p.passportIssuePlace, wave: 1, selectors: ['#passport_issue_place', '[name="appl.passport_issue_place"]', '[name="passport_issue_place"]'], labelPatterns: [/place\s*of\s*issue/i] },
    { get: (p) => p.passportIssueDate, wave: 1, selectors: ['#passport_issue_date', '[name="appl.passport_issue_date"]', '[name="passport_issue_date"]'], labelPatterns: [/date\s*of\s*issue/i] },
    { get: (p) => p.passportExpiryDate, wave: 1, selectors: ['#passport_expiry_date', '[name="appl.passport_expiry_date"]', '[name="passport_expiry_date"]'], labelPatterns: [/date\s*of\s*expiry/i] },
    { get: (p) => p.otherPassport || 'NO', wave: 1, selectors: ['[name="other_ppt"]', '[name="appl.other_ppt"]', '[name="other_passport"]', '#other_ppt_2', '#other_ppt_no'], labelPatterns: [/other\s*valid\s*passport/i, /identity\s*certificate/i] },

    // Step 3: Contact, Family & Profession
    { get: (p) => p.presentHouse, wave: 1, selectors: ['#pres_add1', '[name="appl.pres_add1"]'], labelPatterns: [/house\s*no.*street/i] },
    { get: (p) => p.presentCity, wave: 1, selectors: ['#pres_add2', '[name="appl.pres_add2"]'], labelPatterns: [/village\/town\/city/i] },
    { get: (p) => p.presentCountry, wave: 1, selectors: ['#pres_country', '[name="appl.pres_country"]'], labelPatterns: [/present\s*country/i, /^country$/i] },
    { get: (p) => p.presentDistrict || p.presentState, wave: 2, selectors: ['#pres_add3', '#state_name', '[name="appl.pres_add3"]'], labelPatterns: [/state\/province\/district/i] },
    { get: (p) => p.presentPostal, wave: 1, selectors: ['#pincode', '[name="appl.pincode"]', '#postal_code'], labelPatterns: [/postal\/zip/i, /pincode/i] },
    { get: (p) => p.presentPhone, wave: 1, selectors: ['#pres_phone', '[name="appl.pres_phone"]'], labelPatterns: [/^phone\s*no/i] },
    { get: (p) => p.isdCode, wave: 1, selectors: ['#isd_code', '[name="appl.isd_code"]'], labelPatterns: [/isd\s*code/i] },
    { get: (p) => p.presentMobile, wave: 1, selectors: ['#mobile', '[name="appl.mobile"]', '#pres_mobile'], labelPatterns: [/^mobile\s*no/i] },
    { get: (p) => p.sameAddress, allowBool: true, wave: 2, selectors: ['#sameAddress_id', '#same_address', '[name="sameAddress"]'], labelPatterns: [/same\s*as\s*present\s*address/i] },
    { get: (p) => p.permHouse, wave: 3, condition: (p) => !p.sameAddress, selectors: ['#perm_add1', '[name="appl.perm_add1"]'], labelPatterns: [/permanent.*house/i] },
    { get: (p) => p.permCity, wave: 3, condition: (p) => !p.sameAddress, selectors: ['#perm_add2', '[name="appl.perm_add2"]'], labelPatterns: [/permanent.*village|permanent.*city/i] },
    { get: (p) => p.permState, wave: 3, condition: (p) => !p.sameAddress, selectors: ['#perm_add3', '[name="appl.perm_add3"]'], labelPatterns: [/permanent.*district|permanent.*state/i] },

    { get: (p) => p.fatherName, wave: 1, selectors: ['#fthrname', '#father_name', '[name="appl.fthrname"]'], labelPatterns: [/father.*name/i] },
    { get: (p) => p.fatherNationality, wave: 1, selectors: ['#father_nationality', '[name="appl.father_nationality"]'], labelPatterns: [/father.*nationality/i] },
    { get: (p) => p.fatherBirthPlace, wave: 1, selectors: ['#father_place_of_birth', '[name="appl.father_place_of_birth"]'], labelPatterns: [/father.*place\s*of\s*birth/i] },
    { get: (p) => p.fatherBirthCountry || 'BANGLADESH', wave: 1, selectors: ['#father_country_of_birth', '[name="appl.father_country_of_birth"]'], labelPatterns: [/father.*country\s*of\s*birth/i] },

    { get: (p) => p.motherName, wave: 1, selectors: ['#mother_name', '[name="appl.mother_name"]'], labelPatterns: [/mother.*name/i] },
    { get: (p) => p.motherNationality, wave: 1, selectors: ['#mother_nationality', '[name="appl.mother_nationality"]'], labelPatterns: [/mother.*nationality/i] },
    { get: (p) => p.motherBirthPlace, wave: 1, selectors: ['#mother_place_of_birth', '[name="appl.mother_place_of_birth"]'], labelPatterns: [/mother.*place\s*of\s*birth/i] },
    { get: (p) => p.motherBirthCountry || 'BANGLADESH', wave: 1, selectors: ['#mother_country_of_birth', '[name="appl.mother_country_of_birth"]'], labelPatterns: [/mother.*country\s*of\s*birth/i] },

    { get: (p) => p.maritalStatus, wave: 1, selectors: ['#marital_status', '[name="appl.marital_status"]'], labelPatterns: [/marital\s*status/i] },
    { get: (p) => p.spouseName, wave: 2, condition: (p) => p.maritalStatus === '0' || normalize(p.maritalStatus) === 'MARRIED', selectors: ['#spouse_name', '[name="appl.spouse_name"]'], labelPatterns: [/spouse.*name/i] },
    { get: (p) => p.spouseBirthPlace, wave: 2, condition: (p) => p.maritalStatus === '0' || normalize(p.maritalStatus) === 'MARRIED', selectors: ['#spouse_place_of_birth', '[name="appl.spouse_place_of_birth"]'], labelPatterns: [/spouse.*place\s*of\s*birth/i] },
    { get: (p) => p.pakistanHeritage || 'NO', wave: 1, selectors: ['[name="grand_parent_flag"]', '[name="appl.grand_parent_flag"]'], labelPatterns: [/pakistan\s*national/i] },

    { get: (p) => p.occupation, wave: 1, selectors: ['#occupation', '[name="appl.occupation"]'], labelPatterns: [/present\s*occupation/i] },
    { get: (p) => p.employerName, wave: 2, selectors: ['#empname', '[name="appl.empname"]'], labelPatterns: [/employer\s*name/i, /business\s*name/i] },
    { get: (p) => p.designation, wave: 2, selectors: ['#emp_designation', '#designation', '[name="appl.emp_designation"]'], labelPatterns: [/designation/i] },
    { get: (p) => p.employerAddress, wave: 2, selectors: ['#empaddress', '[name="appl.empaddress"]'], labelPatterns: [/employer.*address/i, /office.*address/i] },
    { get: (p) => p.employerPhone, wave: 2, selectors: ['#empphone', '[name="appl.empphone"]'], labelPatterns: [/employer.*phone/i] },
    { get: (p) => p.militaryOrg || 'NO', wave: 1, selectors: ['[name="prev_org"]', '[name="appl.prev_org"]'], labelPatterns: [/military|semi-military|police/i] },

    // Step 4: Visa, Medical, Previous Visit & References
    { get: (p) => (p.placesToVisit || p.placesToVisit1 || '').split(',')[0]?.trim(), wave: 1, selectors: ['#place_visit1', '[name="appl.place_visit1"]'], labelPatterns: [/places\s*(?:likely\s*)?to\s*be\s*visited/i] },
    { get: (p) => (p.placesToVisit || '').split(',').slice(1).join(', ').trim() || p.placesToVisit2 || '', wave: 1, selectors: ['#place_visit2', '[name="appl.place_visit2"]'], labelPatterns: [/places.*visited.*2/i, /^["']+$/] },
    { get: (p) => p.visaDurationMonths, wave: 1, selectors: ['#visa_duration', '[name="appl.visa_duration"]'], labelPatterns: [/duration\s*of\s*visa/i] },
    { get: (p) => p.noOfEntries, wave: 1, selectors: ['#entries', '[name="appl.entries"]'], labelPatterns: [/no\.?\s*of\s*entries/i] },
    { get: (p) => p.portOfArrival || 'BY AIR/ HARIDASPUR', wave: 1, selectors: ['#entry_port', '[name="appl.entry_port"]'], labelPatterns: [/port\s*of\s*arrival/i] },
    { get: (p) => p.portOfExit || 'BY AIR/ HARIDASPUR', wave: 1, selectors: ['#exit_port', '[name="appl.exit_port"]'], labelPatterns: [/port\s*of\s*exit/i] },

    { get: (p) => p.hospitalName, wave: 1, selectors: ['#hosp_name_ind', '[name="appl.hosp_name_ind"]'], labelPatterns: [/hospital\s*name/i, /name\s*of\s*hospital/i] },
    { get: (p) => p.hospitalAddress, wave: 1, selectors: ['#hosp_add_ind', '[name="appl.hosp_add_ind"]'], labelPatterns: [/hospital\s*address/i] },
    { get: (p) => p.doctorName, wave: 1, selectors: ['#doctor_name', '[name="appl.doctor_name"]'], labelPatterns: [/doctor\s*name/i] },
    { get: (p) => p.hospitalPhone, wave: 1, selectors: ['#hosp_phone_ind', '[name="appl.hosp_phone_ind"]'], labelPatterns: [/hospital\s*phone/i] },
    { get: (p) => p.hospitalEmail, wave: 1, selectors: ['#hosp_email_ind', '[name="appl.hosp_email_ind"]'], labelPatterns: [/hospital\s*email/i] },
    { get: (p) => p.illness, wave: 1, selectors: ['#illness', '[name="appl.illness"]'], labelPatterns: [/nature\s*of\s*illness/i, /^illness$/i] },

    { get: (p) => p.patientName, wave: 1, selectors: ['#patient_name', '[name="appl.patient_name"]'], labelPatterns: [/patient\s*name/i] },
    { get: (p) => p.patientDob, wave: 1, selectors: ['#patient_dob', '[name="appl.patient_dob"]'], labelPatterns: [/patient.*birth/i] },
    { get: (p) => p.patientNationality, wave: 1, selectors: ['#patient_nationality', '[name="appl.patient_nationality"]'], labelPatterns: [/patient.*nationality/i] },
    { get: (p) => p.patientPassportNo, wave: 1, selectors: ['#patient_passport_no', '[name="appl.patient_passport_no"]'], labelPatterns: [/patient.*passport/i] },
    { get: (p) => p.patientApplicationId, wave: 1, selectors: ['#patient_app_id', '[name="appl.patient_app_id"]'], labelPatterns: [/patient.*application\s*id/i] },

    { get: (p) => isRealValue(p.prevVisaNo) ? 'YES' : (p.visitedIndiaBefore || 'NO'), wave: 1, selectors: ['[name="old_visa_flag"]', '[name="appl.old_visa_flag"]'], labelPatterns: [/visited\s*india\s*before/i] },
    { get: (p) => p.prevStayAddr1, wave: 2, selectors: ['#prv_visit_add1', '[name="appl.prv_visit_add1"]'], labelPatterns: [/previous.*address.*1/i] },
    { get: (p) => p.prevStayAddr2, wave: 2, selectors: ['#prv_visit_add2', '[name="appl.prv_visit_add2"]'], labelPatterns: [/previous.*address.*2/i] },
    { get: (p) => p.prevStayAddr3, wave: 2, selectors: ['#prv_visit_add3', '[name="appl.prv_visit_add3"]'], labelPatterns: [/previous.*address.*3/i] },
    { get: (p) => p.prevVisitCities, wave: 2, selectors: ['#visited_city', '[name="appl.visited_city"]'], labelPatterns: [/cities.*visited/i] },
    { get: (p) => p.prevVisaNo, wave: 2, selectors: ['#old_visa_no', '[name="appl.old_visa_no"]'], labelPatterns: [/last\s*indian\s*visa\s*no/i, /previous\s*visa\s*no/i] },
    { get: (p) => p.prevVisaType, wave: 2, selectors: ['#old_visa_type_id', '[name="appl.old_visa_type_id"]'], labelPatterns: [/previous.*visa\s*type/i] },
    { get: (p) => p.prevVisaPlace, wave: 2, selectors: ['#oldvisaissueplace', '[name="appl.oldvisaissueplace"]'], labelPatterns: [/previous.*place\s*of\s*issue/i] },
    { get: (p) => p.prevVisaIssueDate, wave: 2, selectors: ['#oldvisaissuedate', '[name="appl.oldvisaissuedate"]'], labelPatterns: [/previous.*date\s*of\s*issue/i] },
    { get: (p) => isRealValue(p.visaRefused) ? p.visaRefused : 'NO', wave: 1, selectors: ['[name="refuse_flag"]', '[name="appl.refuse_flag"]'], labelPatterns: [/previously.*refused/i] },
    { get: (p) => p.countriesVisited10Yrs, wave: 1, selectors: ['#country_visited', '[name="appl.country_visited"]'], labelPatterns: [/countries\s*visited.*10/i] },
    { get: (p) => p.saarcVisited || 'NO', wave: 1, selectors: ['[name="saarc_flag"]', '[name="appl.saarc_flag"]'], labelPatterns: [/saarc\s*countries/i] },

    { get: (p) => p.refIndiaName, wave: 1, selectors: ['#nameofsponsor_ind', '[name="appl.nameofsponsor_ind"]'], labelPatterns: [/reference\s*name\s*in\s*india/i] },
    { get: (p) => p.refIndiaAddr1 || p.refIndiaAddress, wave: 1, selectors: ['#add1ofsponsor_ind', '[name="appl.add1ofsponsor_ind"]'], labelPatterns: [/address.*1.*india/i, /address.*in\s*india/i] },
    { get: (p) => p.refIndiaAddr2, wave: 1, selectors: ['#add2ofsponsor_ind', '[name="appl.add2ofsponsor_ind"]'], labelPatterns: [/address.*2.*india/i] },
    { get: (p) => p.refIndiaState, wave: 1, selectors: ['#stateofsponsor_ind', '[name="appl.stateofsponsor_ind"]', '#ref_state'], labelPatterns: [/state\s*in\s*india/i] },
    { get: (p) => p.refIndiaDistrict, wave: 2, selectors: ['#distofsponsor_ind', '[name="appl.distofsponsor_ind"]', '#ref_district'], labelPatterns: [/district\s*in\s*india/i] },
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
    if (url.includes('confirm') || /confirm\s*details/i.test(document.body?.innerText.slice(0, 600) || '')) {
      return 'Confirm Details (Review Page)';
    }
    if (url.includes('uploaddoc') || /document\s*upload/i.test(document.body?.innerText.slice(0, 600) || '')) {
      return 'Document Upload (PDF)';
    }
    if (url.includes('uploadphoto') || (document.querySelector('input[type="file"]') && !document.querySelector('#surname, #pres_add1, #missioncode, #missioncode_id'))) {
      return 'Photo Upload Step';
    }
    if (url.includes('registration') || document.querySelector('#missioncode, #missioncode_id, #country_id, #countrycode')) return 'Step 1: Registration';
    if (url.includes('basicdetails') || document.querySelector('#surname, [name="appl.surname"]')) return 'Step 2: Applicant & Passport';
    if (url.includes('address') || document.querySelector('#pres_add1, [name="appl.pres_add1"], #fthrname')) return 'Step 3: Address, Family & Job';
    if (url.includes('visadetails') || document.querySelector('#place_visit1, [name="appl.place_visit1"]')) return 'Step 4: Visa & References';
    if (url.includes('additional')) return 'Step 5: Additional Questions';
    return 'Current Page';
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

  // ==================== ON-PAGE FLOATING AUTOFILL PRO WIDGET ====================
  let widgetStatusEl = null;

  function renderOnPageWidget(profiles, selectedId, isAutoActive, statusMsg) {
    if (window.top !== window) return; // Only show widget in main frame
    const id = '__autofill_pro_bar__';
    let bar = document.getElementById(id);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = id;
      Object.assign(bar.style, {
        position: 'fixed',
        top: '16px',
        right: '16px',
        zIndex: '2147483647',
        background: '#0f172a',
        color: '#ffffff',
        padding: '12px 14px',
        borderRadius: '14px',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontSize: '12.5px',
        boxShadow: '0 10px 30px rgba(0,0,0,0.38)',
        border: '1.5px solid #22c55e',
        width: '320px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px'
      });
      document.body.appendChild(bar);
    }

    bar.innerHTML = '';

    const head = document.createElement('div');
    head.style.display = 'flex';
    head.style.justifyContent = 'space-between';
    head.style.alignItems = 'center';

    const title = document.createElement('strong');
    title.textContent = isAutoActive ? '⚡ Autofill Pro (Auto ON)' : '⚡ Autofill Pro Ready';
    title.style.fontSize = '13px';
    title.style.color = '#86efac';

    const btnMin = document.createElement('button');
    btnMin.textContent = '✕';
    Object.assign(btnMin.style, {
      background: 'transparent', color: '#94a3b8', border: 'none', cursor: 'pointer', fontWeight: '700'
    });
    btnMin.addEventListener('click', () => bar.remove());

    head.appendChild(title);
    head.appendChild(btnMin);
    bar.appendChild(head);

    // Profile Selector Dropdown directly on the embassy page!
    const visibleProfiles = (profiles || []).filter((p) => !p.hidden);
    const select = document.createElement('select');
    Object.assign(select.style, {
      width: '100%', padding: '7px 9px', borderRadius: '8px', border: '1px solid #475569',
      background: '#1e293b', color: '#ffffff', fontSize: '12.5px', fontWeight: '700'
    });

    if (visibleProfiles.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No saved profiles — upload BGD PDF in extension';
      select.appendChild(opt);
    } else {
      for (const p of visibleProfiles) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${getDisplayName(p).toUpperCase()}${p.passportNumber ? ' (' + p.passportNumber + ')' : ''}`;
        select.appendChild(opt);
      }
      if (selectedId && visibleProfiles.some((p) => p.id === selectedId)) {
        select.value = selectedId;
      }
    }
    bar.appendChild(select);

    const btnRow = document.createElement('div');
    btnRow.style.display = 'flex';
    btnRow.style.gap = '6px';

    const btnStart = document.createElement('button');
    btnStart.textContent = isAutoActive ? '↻ Fill This Page Again' : '▶ Start Autofill (All Steps)';
    Object.assign(btnStart.style, {
      flex: '1', background: '#16a34a', color: '#fff', border: 'none', borderRadius: '8px',
      padding: '8px 10px', fontSize: '12px', fontWeight: '800', cursor: 'pointer'
    });
    btnStart.addEventListener('click', async () => {
      const chosen = visibleProfiles.find((p) => p.id === select.value);
      if (!chosen) return;
      await new Promise((resolve) =>
        chrome.storage.local.set({ [SESSION_KEY]: { enabled: true, profileId: chosen.id, startedAt: Date.now() } }, resolve)
      );
      runAutofill(chosen, true, visibleProfiles);
    });
    btnRow.appendChild(btnStart);

    if (isAutoActive) {
      const btnStop = document.createElement('button');
      btnStop.textContent = '⏹ Stop';
      Object.assign(btnStop.style, {
        background: '#ef4444', color: '#fff', border: 'none', borderRadius: '8px',
        padding: '8px 10px', fontSize: '12px', fontWeight: '700', cursor: 'pointer'
      });
      btnStop.addEventListener('click', () => {
        chrome.storage.local.set({ [SESSION_KEY]: { enabled: false, profileId: select.value } }, () => {
          renderOnPageWidget(profiles, select.value, false, 'Auto-fill paused. Click Start anytime.');
        });
      });
      btnRow.appendChild(btnStop);
    }

    bar.appendChild(btnRow);

    widgetStatusEl = document.createElement('div');
    widgetStatusEl.style.fontSize = '11.5px';
    widgetStatusEl.style.color = '#cbd5e1';
    widgetStatusEl.style.lineHeight = '1.35';
    widgetStatusEl.textContent = statusMsg || 'Select a saved applicant above & click Start Autofill. Next pages will auto-fill automatically.';
    bar.appendChild(widgetStatusEl);
  }

  async function runAutofill(profile, isAutoActive = false, allProfiles = null) {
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

    // Active AJAX polling up to 4.5s for Mission, Purpose, District dropdowns!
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

    // Dedicated Registration page positional fallback (handles Mission, Nationality & Expected Date of Arrival even if NIC uses custom IDs!)
    if (window.location.href.toLowerCase().includes('registration')) {
      const formScope = document.querySelector('form') || document.body;
      const visibleSelects = Array.from(formScope.querySelectorAll('select'))
        .filter((el) => isElementVisible(el) && !el.closest('#__autofill_pro_bar__'));
      const visibleTextInputs = Array.from(formScope.querySelectorAll('input[type="text"], input[type="email"], input:not([type])'))
        .filter((el) => isElementVisible(el) && !el.closest('#__autofill_pro_bar__') && !isCaptchaElement(el));

      // Ensure Select #1 = Country, Select #2 = Indian Mission, Select #3 = Nationality
      const missionVal = inferMissionFromProfile(profile);
      const natVal = profile.nationality || 'BANGLADESH';
      if (visibleSelects[0] && (!visibleSelects[0].value || visibleSelects[0].value === '-1')) {
        if (setSelectValue(visibleSelects[0], profile.countryApplyingFrom || 'BANGLADESH')) filledCount++;
      }
      for (let retry = 0; retry < 8; retry++) {
        let missionOk = !visibleSelects[1] || (visibleSelects[1].value && visibleSelects[1].value !== '' && visibleSelects[1].value !== '-1' && !/^select/i.test(visibleSelects[1].options[visibleSelects[1].selectedIndex]?.text || ''));
        let natOk = !visibleSelects[2] || (visibleSelects[2].value && visibleSelects[2].value !== '' && visibleSelects[2].value !== '-1' && !/^select/i.test(visibleSelects[2].options[visibleSelects[2].selectedIndex]?.text || ''));
        if (missionOk && natOk) break;
        await sleep(450);
        if (!missionOk && visibleSelects[1] && setSelectValue(visibleSelects[1], missionVal)) filledCount++;
        if (!natOk && visibleSelects[2] && setSelectValue(visibleSelects[2], natVal)) filledCount++;
      }

      // Ensure 4th non-CAPTCHA text input = Expected Date of Arrival (today's date if past/empty)
      const arrivalVal = getSafeArrivalDate(profile.expectedArrivalDate);
      if (visibleTextInputs.length >= 4 && !visibleTextInputs[3].value.trim()) {
        if (setInputValue(visibleTextInputs[3], arrivalVal)) filledCount++;
      }
    }

    // Dedicated Step 3 fallback: Mobile input next to ISD dropdown, Permanent Address 2nd set, Father/Mother Name & BirthPlace, HouseWife/Student "Specify below occupation details of"
    if (document.querySelector('#pres_add1, [name="appl.pres_add1"], #fthrname, [name="appl.fthrname"]') || /address|family/i.test(document.body?.innerText.slice(0, 500) || '')) {
      const scope = document.querySelector('form') || document.body;
      const inputs = Array.from(scope.querySelectorAll('input[type="text"], input:not([type])'))
        .filter((el) => isElementVisible(el) && !el.closest('#__autofill_pro_bar__'));

      // Mobile input right next to ISD <select>
      const isdSelect = Array.from(scope.querySelectorAll('select')).find((s) => /880|isd/i.test(s.options[s.selectedIndex]?.text || s.id || s.name));
      if (isdSelect && isRealValue(profile.presentMobile)) {
        const mobInput = isdSelect.nextElementSibling && isdSelect.nextElementSibling.tagName === 'INPUT'
          ? isdSelect.nextElementSibling
          : isdSelect.parentElement?.querySelector('input[type="text"], input:not([type])');
        if (mobInput && !mobInput.value.trim() && setInputValue(mobInput, profile.presentMobile)) filledCount++;
      }

      // Duplicate labels on Step 3 (Present vs Permanent Address; Father vs Mother Name & Place of Birth)
      const byLabel = (re) => inputs.filter((el) => re.test(getElementLabel(el)));
      const houses = byLabel(/^house\s*no/i);
      if (houses[0] && !houses[0].value.trim() && isRealValue(profile.presentHouse) && setInputValue(houses[0], profile.presentHouse)) filledCount++;
      if (houses[1] && !houses[1].value.trim() && isRealValue(profile.permHouse || profile.presentHouse) && setInputValue(houses[1], profile.permHouse || profile.presentHouse)) filledCount++;

      const cities = byLabel(/^village\/town\/city/i);
      if (cities[0] && !cities[0].value.trim() && isRealValue(profile.presentCity) && setInputValue(cities[0], profile.presentCity)) filledCount++;
      if (cities[1] && !cities[1].value.trim() && isRealValue(profile.permCity || profile.presentCity) && setInputValue(cities[1], profile.permCity || profile.presentCity)) filledCount++;

      const states = byLabel(/^state\/province\/district/i);
      if (states[0] && !states[0].value.trim() && isRealValue(profile.presentDistrict || profile.presentState) && setInputValue(states[0], profile.presentDistrict || profile.presentState)) filledCount++;
      if (states[1] && !states[1].value.trim() && isRealValue(profile.permState || profile.presentDistrict) && setInputValue(states[1], profile.permState || profile.presentDistrict)) filledCount++;

      const names = byLabel(/^name$/i);
      if (names[0] && !names[0].value.trim() && isRealValue(profile.fatherName) && setInputValue(names[0], profile.fatherName)) filledCount++;
      if (names[1] && !names[1].value.trim() && isRealValue(profile.motherName) && setInputValue(names[1], profile.motherName)) filledCount++;

      const birthPlaces = byLabel(/^place\s*of\s*birth$/i);
      if (birthPlaces[0] && !birthPlaces[0].value.trim() && isRealValue(profile.fatherBirthPlace) && setInputValue(birthPlaces[0], profile.fatherBirthPlace)) filledCount++;
      if (birthPlaces[1] && !birthPlaces[1].value.trim() && isRealValue(profile.motherBirthPlace) && setInputValue(birthPlaces[1], profile.motherBirthPlace)) filledCount++;

      // HouseWife/Student/Minor "Specify below occupation details of*" dropdown
      const occOfSelect = Array.from(scope.querySelectorAll('select')).find((s) =>
        isElementVisible(s) && /specify\s*below\s*occupation/i.test(getElementLabel(s))
      );
      if (occOfSelect && (!occOfSelect.value || /select/i.test(occOfSelect.options[occOfSelect.selectedIndex]?.text || ''))) {
        const want = (profile.maritalStatus === '0' || normalize(profile.maritalStatus) === 'MARRIED') ? 'HUSBAND' : 'FATHER';
        if (setSelectValue(occOfSelect, want) || setSelectValue(occOfSelect, 'SPOUSE') || setSelectValue(occOfSelect, 'FATHER')) filledCount++;
      }
    }

    // Dedicated Step 4 Reference Section fallback (India Ref: Name, Addr1, Addr2, State->District, Phone; BD Ref: Name, Addr1, Addr2, Phone)
    if (window.location.href.toLowerCase().includes('visa') || /reference\s*name\s*in\s*india/i.test(document.body?.innerText || '')) {
      const scope = document.querySelector('form') || document.body;
      const refInputs = Array.from(scope.querySelectorAll('input[type="text"], input:not([type])'))
        .filter((el) => isElementVisible(el) && !el.closest('#__autofill_pro_bar__'));

      const idxIndia = refInputs.findIndex((el) => /reference\s*name\s*in\s*india/i.test(getElementLabel(el)) || /nameofsponsor_ind/i.test(el.id + el.name));
      if (idxIndia >= 0) {
        if (!refInputs[idxIndia].value.trim() && isRealValue(profile.refIndiaName) && setInputValue(refInputs[idxIndia], profile.refIndiaName)) filledCount++;
        if (refInputs[idxIndia + 1] && !refInputs[idxIndia + 1].value.trim() && isRealValue(profile.refIndiaAddr1 || profile.refIndiaAddress) && setInputValue(refInputs[idxIndia + 1], profile.refIndiaAddr1 || profile.refIndiaAddress)) filledCount++;
        if (refInputs[idxIndia + 2] && !refInputs[idxIndia + 2].value.trim() && isRealValue(profile.refIndiaAddr2) && setInputValue(refInputs[idxIndia + 2], profile.refIndiaAddr2)) filledCount++;
        // Phone is right after District select
        const phoneIndia = refInputs.slice(idxIndia + 1, idxIndia + 6).find((el) => /^phone$/i.test(getElementLabel(el)) || /phoneofsponsor_ind/i.test(el.id + el.name));
        if (phoneIndia && !phoneIndia.value.trim() && isRealValue(profile.refIndiaPhone) && setInputValue(phoneIndia, profile.refIndiaPhone)) filledCount++;
      }

      // District dropdown in India (retry after State AJAX loads!)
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

      // Stay Details table (Place/Name of Hotel, Address, State, District, Email, Telephone No.)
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
            if (el && isElementVisible(el) && !el.value?.trim() && setInputValue(el, item.val)) {
              filledCount++;
              break;
            }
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

    if (profile.photoDataUrl && attachApplicantPhoto(profile.photoDataUrl)) filledCount++;

    if (window.location.href.toLowerCase().includes('additional')) {
      const radioNames = new Set();
      document.querySelectorAll('input[type="radio"]').forEach((r) => {
        if (isElementVisible(r) && r.name) radioNames.add(r.name);
      });
      for (const name of radioNames) {
        const group = Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(name)}"]`));
        if (group.some((r) => r.checked)) continue;
        const noRadio = group.find((r) => /^(n|no|0)$/i.test(r.value.trim()));
        if (noRadio) {
          noRadio.checked = true;
          noRadio.click();
          dispatchFieldEvents(noRadio);
          filledCount++;
        }
      }
    }

    const detectedPage = detectCurrentPage();
    const hasCaptcha = focusCaptchaField();
    const statusMsg = filledCount > 0
      ? `✅ Filled ${filledCount} field(s) on ${detectedPage}.${hasCaptcha ? ' Enter CAPTCHA manually & click Continue!' : ' Verify & click Save and Continue!'}`
      : (detectedPage.includes('Confirm')
        ? '✅ Confirm Details page: Verify all data & click "Verified and Continue"!'
        : (detectedPage.includes('Document Upload')
          ? '📄 Document Upload: Choose Passport PDF manually & click Upload Document.'
          : `No fields matched on ${detectedPage}.`));

    if (allProfiles) {
      renderOnPageWidget(allProfiles, profile.id, isAutoActive, statusMsg);
    } else if (chrome?.storage?.local) {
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

  // ==================== BOOT ON INDIAN VISA PORTAL LOAD ====================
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
      if (profiles.length === 0 && Array.isArray(res.indian_visa_profiles_v1)) {
        profiles = res.indian_visa_profiles_v1;
      }
      const visibleProfiles = profiles.filter((p) => !p.hidden);
      const session = res[SESSION_KEY];

      // If user explicitly clicked Stop Auto (session.enabled === false), show widget without auto-filling
      const explicitlyPaused = session && session.enabled === false;

      if (visibleProfiles.length === 0) {
        if (window.top === window) {
          renderOnPageWidget(
            [],
            null,
            false,
            'No saved PDF profile yet. Click the Autofill Pro extension icon to upload a BGD PDF.'
          );
        }
        return;
      }

      const targetId = (session && session.profileId) || state.selectedId || visibleProfiles[0].id;
      const activeProfile = visibleProfiles.find((p) => p.id === targetId) || visibleProfiles[0];

      if (!explicitlyPaused && activeProfile) {
        // Automatically fill EVERY page (Registration -> Step 2 -> Step 3 -> Step 4 -> Photo) as soon as opened!
        chrome.storage.local.set({
          [SESSION_KEY]: { enabled: true, profileId: activeProfile.id, startedAt: Date.now() }
        });
        if (window.top === window) {
          renderOnPageWidget(profiles, activeProfile.id, true, `⏳ Auto-filling for ${getDisplayName(activeProfile).toUpperCase()}...`);
        }
        setTimeout(() => runAutofill(activeProfile, true, profiles), 650);
      } else if (window.top === window) {
        renderOnPageWidget(profiles, activeProfile.id, false, 'Auto-fill paused. Select a profile & click Start.');
      }
    });
  }

  // Live-update on-page widget if user saves a new PDF while the embassy tab is already open!
  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[STATE_KEY] && window.top === window) {
        const newState = changes[STATE_KEY].newValue || {};
        const profiles = newState.profiles || [];
        if (profiles.length > 0) {
          const chosen = profiles.find((p) => p.id === newState.selectedId) || profiles[0];
          renderOnPageWidget(profiles, chosen.id, false, `✅ Profile updated: ${getDisplayName(chosen).toUpperCase()}. Click Start to fill!`);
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
