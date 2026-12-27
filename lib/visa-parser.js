/**
 * Indian Visa Application (BGD PDF), Medical Invitation PDF & Passport MRZ Parser — Autofill Pro v3.2
 * Supports BOTH table-row (`Label | Value`) AND stacked (`Label\nValue`) PDF layouts!
 * Extracts A-to-Z fields across all 12 sections of the Indian Visa Online Application PDF.
 */
(function (global) {
  'use strict';

  function createEmptyProfile() {
    return {
      id: 'prof_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      createdAt: new Date().toISOString(),
      hidden: false,
      sourceApplicationId: '',
      photoDataUrl: '',
      rawExtractedText: '',

      // 1. Personal Details
      surname: '',
      givenName: '',
      changedName: 'No',
      prevSurname: '',
      prevGivenName: '',
      gender: 'MALE',
      dob: '',
      birthPlace: '',
      birthCountry: 'BANGLADESH',
      nationalId: '',
      religion: 'ISLAM',
      visibleMark: 'NA',
      education: 'GRADUATE',
      nationality: 'BANGLADESH',
      nationalityBy: 'BY BIRTH',
      livedTwoYears: 'YES',

      // 2. Passport Details
      passportNumber: '',
      passportIssuePlace: 'DHAKA',
      passportIssueDate: '',
      passportExpiryDate: '',
      otherPassport: 'NO',

      // 3. Contact Details (Present)
      presentHouse: '',
      presentCity: '',
      presentDistrict: '',
      presentCountry: 'BANGLADESH',
      presentPostal: '',
      presentPhone: '',
      isdCode: '880',
      presentMobile: '',
      email: '',

      // 4. Contact Details (Permanent)
      sameAddress: false,
      permHouse: '',
      permCity: '',
      permState: '',

      // 5. Family Details
      fatherName: '',
      fatherNationality: 'BANGLADESH',
      fatherBirthPlace: '',
      fatherBirthCountry: 'BANGLADESH',
      motherName: '',
      motherNationality: 'BANGLADESH',
      motherBirthPlace: '',
      motherBirthCountry: 'BANGLADESH',
      maritalStatus: '1',
      spouseName: 'NILL',
      spouseNationality: 'BANGLADESH',
      spouseBirthPlace: 'NILL',
      spouseBirthCountry: 'BANGLADESH',
      pakistanHeritage: 'NO',

      // 6. Profession Details
      occupation: 'BUSINESS PERSON',
      employerName: '',
      designation: '',
      employerAddress: '',
      employerPhone: '',
      pastOccupation: '',
      militaryOrg: 'NO',

      // 7. Visa Details (Medical)
      medInvitationNo: '',
      hospitalName: 'NILL',
      hospitalAddress: 'NILL',
      doctorName: 'NILL',
      hospitalPhone: 'NILL',
      hospitalEmail: 'NILL',
      illness: 'NILL',

      // 8. Medical Patient Details (for Medical Attendant)
      patientName: '',
      patientDob: '',
      patientNationality: 'BANGLADESH',
      patientPassportNo: '',
      patientApplicationId: '',

      // 9. Visa Details (General)
      countryApplyingFrom: 'BANGLADESH',
      indianMission: 'BANGLADESH-DHAKA',
      visaType: 'TOURIST VISA',
      visaPurpose: 'TOURISM',
      visaDurationMonths: '12',
      expectedArrivalDate: '',
      noOfEntries: 'MULTIPLE',
      portOfArrival: 'BY AIR/ HARIDASPUR',
      portOfExit: 'BY AIR/ HARIDASPUR',
      placesToVisit: 'KOLKATA, CHENNAI, SIKKIM',
      hotelBookedThroughTour: 'NO',

      // 10. Previous Visit Details
      visitedIndiaBefore: 'NO',
      prevStayAddr1: '',
      prevStayAddr2: '',
      prevStayAddr3: '',
      prevVisitCities: '',
      prevVisaNo: '',
      prevVisaType: 'TOURIST VISA',
      prevVisaPlace: '',
      prevVisaIssueDate: '',
      visaRefused: 'NO',
      countriesVisited10Yrs: '',
      saarcVisited: 'NO',

      // 11. Reference Details (India)
      refIndiaName: '',
      refIndiaAddr1: '',
      refIndiaAddr2: '',
      refIndiaState: 'West Bengal',
      refIndiaDistrict: 'Kolkata',
      refIndiaPhone: '',

      // 12. Reference Details (Bangladesh)
      refHomeSource: 'Original From BGD/Passport',
      refHomeName: '',
      refHomeAddr1: '',
      refHomeAddr2: '',
      refHomePhone: ''
    };
  }

  function cleanVal(val) {
    if (!val) return '';
    return val
      .replace(/^[\s|:\-]+/, '')
      .replace(/[\s|]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeDate(str) {
    if (!str) return '';
    const m = String(str).match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/);
    if (m) {
      const dd = m[1].padStart(2, '0');
      const mm = m[2].padStart(2, '0');
      let yyyy = m[3];
      if (yyyy.length === 2) yyyy = (parseInt(yyyy, 10) > 35 ? '19' : '20') + yyyy;
      return `${dd}/${mm}/${yyyy}`;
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
    return cleanVal(str);
  }

  // Known labels that mark the end of a field value (never swallow the next label!)
  const LABEL_STOP_RE = /^(?:Surname|Given\s*Name|Have\s*you\s*ever|Sex|Gender|Date\s*of\s*Birth|Town\/City|Country\s*of\s*Birth|Citizenship|National\s*ID|Religion|Visible\s*Identification|Educational|Did\s*you\s*acquire|Passport\s*No|Passport\s*Number|Place\s*of\s*Issue|Date\s*of\s*Issue|Date\s*of\s*Expiry|Any\s*other\s*valid|Present\s*Address|Permanent\s*Address|House\s*No|Village\/Town|State\/Province|Postal\/Zip|Pincode|Phone\s*No|Mobile\s*No|Email|Father|Mother|Marital\s*Status|Spouse|Were\s*your\s*Parents|Present\s*Occupation|Employer|Designation|Past\s*Occupation|Are\/were\s*you|Military|Details\s*of\s*Visa|Type\s*of\s*Visa|Visa\s*Type|Purpose|Duration|No\.?\s*of\s*Entries|Expected\s*Date|Port\s*of\s*Arrival|Expected\s*Port|Places\s*likely|Reference\s*Name|Indian\s*Mission|Nationality|Application\s*Id|Web\s*File|Previous\s*Visa|Cities\s*in\s*India|Last\s*Indian\s*Visa|Countries\s*Visited|SAARC|Address|Phone|State|District|Name|Hospital|Doctor|Illness)\b/i;

  const INLINE_BOUNDARY =
    '(?=\\s*\\|\\s*|\\s{2,}(?:Surname|Given\\s*Name|Sex|Gender|Date\\s*of\\s*Birth|Town\\/City|Country\\s*of\\s*Birth|Citizenship|National\\s*ID|Religion|Visible\\s*Identification|Educational|Did\\s*you\\s*acquire|Passport\\s*Number|Passport\\s*No|Place\\s*of\\s*Issue|Date\\s*of\\s*Issue|Date\\s*of\\s*Expiry|Any\\s*other\\s*valid|Present\\s*Address|Permanent\\s*Address|House\\s*No|Village\\/Town|State\\/Province|Postal\\/Zip|Pincode|Phone\\s*No|Mobile\\s*No|Email|Father|Mother|Marital\\s*Status|Spouse|Were\\s*your\\s*Parents|Present\\s*Occupation|Employer|Designation|Past\\s*Occupation|Military|Visa\\s*Type|Type\\s*of\\s*Visa|Purpose|Duration|No\\.?\\s*of\\s*Entries|Expected\\s*Date|Port\\s*of\\s*Arrival|Expected\\s*Port|Places\\s*likely|Have\\s*you\\s*ever|Reference\\s*Name|Indian\\s*Mission|Nationality|Application\\s*Id|Web\\s*File|Cities\\s*in\\s*India|Last\\s*Indian\\s*Visa|Address|Phone|State|District)|\\n|$)';

  /**
   * Smart extractor:
   * 1. Looks for `Label  |  Value` or `Label : Value` on the SAME line (also supports bilingual `বাংলা/Label`)
   * 2. Looks for horizontal pipe-separated table headers (header on line N, matching column value on line N+1)
   * 3. If empty on the same line, checks the VERY NEXT non-empty line (if it's not another label!)
   */
  function extractByPatterns(text, patterns) {
    if (!text) return '';
    const lines = text.split('\n');
    for (const pat of patterns) {
      // 1. Same line (supports `|` column separator & bilingual `/Label` prefix)
      const reSame = new RegExp('(?:^|\\n|\\|\\s*|\\/)' + pat + '\\s*(?:\\([^)]*\\))?\\s*(?:[:\\-]|\\s*\\|\\s*)?\\s*([^\\n|]+?)' + INLINE_BOUNDARY, 'i');
      const m1 = text.match(reSame);
      if (m1) {
        const val = cleanVal(m1[1]);
        if (val && !LABEL_STOP_RE.test(val)) return val;
      }

      // 2. Pipe-separated table row: Header Col i on line N -> Value Col i on line N+1
      const headerRe = new RegExp('(?:^|\\/)\\s*' + pat + '(?:\\s*\\([^)]*\\))?\\s*$', 'i');
      for (let i = 0; i < lines.length - 1; i++) {
        if (!lines[i].includes('|')) continue;
        const hCols = lines[i].split('|').map((c) => cleanVal(c));
        const colIdx = hCols.findIndex((c) => headerRe.test(c));
        if (colIdx >= 0) {
          const vCols = lines[i + 1].split('|').map((c) => cleanVal(c));
          const candidate = vCols[colIdx] || (vCols.length === 1 && colIdx === 0 ? vCols[0] : '');
          if (candidate && !LABEL_STOP_RE.test(candidate)) return candidate;
        }
      }

      // 3. Stacked (Label on line N, Value on line N+1)
      const reNext = new RegExp('(?:^|\\n|\\|\\s*|\\/)' + pat + '\\s*(?:\\([^)]*\\))?\\s*[:\\-]?\\s*\\n\\s*([^\\n|]+)', 'i');
      const m2 = text.match(reNext);
      if (m2) {
        const val = cleanVal(m2[1]);
        if (val && !LABEL_STOP_RE.test(val)) return val;
      }
    }
    return '';
  }

  function extractDateAfterLabel(text, labelRegexStr) {
    if (!text) return '';
    const datePart = '(\\d{1,2}[\\/\\-\\.]\\d{1,2}[\\/\\-\\.]\\d{2,4}|\\d{1,2}[\\s\\-\\/\\.]+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC|JANUARY|FEBRUARY|MARCH|APRIL|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)[\\s\\-\\/\\.]+\\d{4})';
    // Same line or immediately next line (handles bilingual `প্রদানের তারিখ/Date of Issue\n21 JAN 2024   DIP/DHAKA`)
    const re = new RegExp(labelRegexStr + '(?:\\s*\\([^)]*\\))?[^\\n\\d]{0,35}(?:\\n[^\\n\\d]{0,15})?' + datePart, 'i');
    const m = text.match(re);
    return m ? normalizeDate(m[1]) : '';
  }

  function splitCombinedAddress(rawAddr) {
    const res = { house: '', city: '', district: '', postal: '' };
    if (!rawAddr) return res;
    let s = cleanVal(rawAddr.replace(/\|/g, ', ').replace(/\n/g, ', '));
    // Extract 4-digit BD postal code if present
    const pin = s.match(/\b(\d{4})\b/);
    if (pin) {
      res.postal = pin[1];
      s = s.replace(new RegExp('\\b' + pin[1] + '\\b'), ' ');
    }
    s = s.replace(/\bBANGLADESH\b/gi, ' ').replace(/,+/g, ',').replace(/\s+/g, ' ').trim();
    const parts = s.split(',').map((p) => p.trim()).filter((p) => p.length > 0 && !/^(?:NONE|NILL|NIL|N\/A)$/i.test(p));
    if (parts.length === 1) {
      res.house = parts[0].slice(0, 35);
      res.city = parts[0].slice(0, 35);
      res.district = parts[0].slice(0, 35);
    } else if (parts.length === 2) {
      res.house = parts[0].slice(0, 35);
      res.city = parts[1].slice(0, 35);
      res.district = parts[1].slice(0, 35);
    } else if (parts.length >= 3) {
      res.district = parts[parts.length - 1].slice(0, 35);
      res.house = parts[0].slice(0, 35);
      res.city = parts.slice(1, parts.length - 1).join(', ').slice(0, 35);
    }
    return res;
  }

  function extractSection(text, startRe, endRe) {
    const startMatch = text.match(startRe);
    if (!startMatch) return '';
    const afterStart = text.slice(startMatch.index + startMatch[0].length);
    if (!endRe) return afterStart;
    const endMatch = afterStart.match(endRe);
    return endMatch ? afterStart.slice(0, endMatch.index) : afterStart;
  }

  function parsePassportMRZ(text, profile) {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.replace(/[\s|]+/g, '').toUpperCase())
      .filter((l) => l.length >= 36);

    for (let i = 0; i < lines.length - 1; i++) {
      const l1 = lines[i], l2 = lines[i + 1];
      if (/^P[A-Z<][A-Z]{3}/.test(l1) && /^[A-Z0-9<]{9}\d[A-Z]{3}\d{6}/.test(l2)) {
        const [rawSurname, rawGiven = ''] = l1.slice(5).split('<<');
        if (rawSurname && !profile.surname) profile.surname = rawSurname.replace(/<+/g, ' ').trim();
        if (rawGiven && !profile.givenName) profile.givenName = rawGiven.replace(/<+/g, ' ').trim();
        const passNo = l2.slice(0, 9).replace(/</g, '');
        if (passNo && !profile.passportNumber) profile.passportNumber = passNo;
        const dobRaw = l2.slice(13, 19);
        if (/^\d{6}$/.test(dobRaw) && !profile.dob) {
          const yy = parseInt(dobRaw.slice(0, 2), 10);
          profile.dob = `${dobRaw.slice(4, 6)}/${dobRaw.slice(2, 4)}/${(yy > 30 ? '19' : '20') + dobRaw.slice(0, 2)}`;
        }
        if (l2[20] === 'M') profile.gender = 'MALE';
        else if (l2[20] === 'F') profile.gender = 'FEMALE';
        const expRaw = l2.slice(21, 27);
        if (/^\d{6}$/.test(expRaw) && !profile.passportExpiryDate) {
          profile.passportExpiryDate = `${expRaw.slice(4, 6)}/${expRaw.slice(2, 4)}/20${expRaw.slice(0, 2)}`;
        }
        return true;
      }
    }
    return false;
  }

  function parseVisaText(rawText) {
    const profile = createEmptyProfile();
    if (!rawText || !rawText.trim()) return { profile, extractedCount: 0 };

    profile.rawExtractedText = rawText.slice(0, 12000);
    const text = rawText.replace(/\r\n/g, '\n').replace(/\t/g, '  ');
    let count = 0;

    const JUNK_VALUES = /^(\/RANK|RANK|NUMBER|NO\.?|ADDRESS|NAME|PHONE|MOBILE|EMAIL|CITY|STATE|DISTRICT|COUNTRY|\(DD\/MM\/YYYY\)|SELECT.*)$/i;

    const setField = (key, val, isDate = false) => {
      const cleaned = isDate ? normalizeDate(val) : cleanVal(val);
      if (
        cleaned &&
        cleaned !== '-' &&
        cleaned.toUpperCase() !== 'N/A' &&
        cleaned.toUpperCase() !== 'NA' &&
        !JUNK_VALUES.test(cleaned)
      ) {
        profile[key] = cleaned;
        count++;
      }
    };

    // 1. Application ID & Mission from BGD code:
    // SB/SY/SV/S -> BANGLADESH-SYLHET, CH/CV/CB/C -> BANGLADESH-CHITTAGONG,
    // DW/DH/DB/DV/D -> BANGLADESH-DHAKA, KH/KV/K -> BANGLADESH-KHULNA, RA/RV/R -> BANGLADESH-RAJSHAHI
    const appIdMatch = text.match(/\b(BGD[A-Z0-9]{6,15})\b/i);
    if (appIdMatch) {
      const appId = appIdMatch[1].toUpperCase();
      setField('sourceApplicationId', appId);
      const two = appId.slice(3, 5);
      const one = appId[3];
      const twoMap = {
        SB: 'BANGLADESH-SYLHET', SY: 'BANGLADESH-SYLHET', SV: 'BANGLADESH-SYLHET',
        CG: 'BANGLADESH-CHITTAGONG', CH: 'BANGLADESH-CHITTAGONG', CV: 'BANGLADESH-CHITTAGONG', CB: 'BANGLADESH-CHITTAGONG',
        DW: 'BANGLADESH-DHAKA', DH: 'BANGLADESH-DHAKA', DB: 'BANGLADESH-DHAKA', DV: 'BANGLADESH-DHAKA',
        KH: 'BANGLADESH-KHULNA', KV: 'BANGLADESH-KHULNA', KB: 'BANGLADESH-KHULNA',
        RA: 'BANGLADESH-RAJSHAHI', RV: 'BANGLADESH-RAJSHAHI', RB: 'BANGLADESH-RAJSHAHI'
      };
      const oneMap = {
        S: 'BANGLADESH-SYLHET',
        D: 'BANGLADESH-DHAKA',
        C: 'BANGLADESH-CHITTAGONG',
        K: 'BANGLADESH-KHULNA',
        R: 'BANGLADESH-RAJSHAHI'
      };
      const detectedMission = twoMap[two] || oneMap[one];
      if (detectedMission) setField('indianMission', detectedMission);
    }

    const explicitMission = extractByPatterns(text, ['Indian\\s*Mission(?:\\/Office)?', 'Mission\\s*Name', 'Applying\\s*Mission']);
    if (explicitMission) setField('indianMission', explicitMission);
    if (!profile.indianMission) {
      const mMission = text.match(/BANGLADESH[\s\-]+(?:DHAKA|SYLHET|CHITTAGONG|RAJSHAHI|KHULNA)/i);
      if (mMission) setField('indianMission', mMission[0].toUpperCase().replace(/\s*-\s*/g, '-').replace(/\s+/g, '-'));
    }

    setField('nationality', extractByPatterns(text, ['Present\\s*Nationality', 'Nationality(?:\\/Region)?']));
    setField('visaType', extractByPatterns(text, ['Type\\s*of\\s*Visa', 'Visa\\s*Type', 'Visa\\s*Service']));
    if (!profile.visaType || profile.visaType === 'TOURIST VISA') {
      if (/\bMEDICAL\s+ATTENDANT\b/i.test(text)) setField('visaType', 'MEDICAL ATTENDANT VISA');
      else if (/\bMEDICAL\s+VISA\b/i.test(text)) setField('visaType', 'MEDICAL VISA');
      else if (/\bDOUBLE\s+ENTRY\b/i.test(text)) setField('visaType', 'DOUBLE ENTRY');
      else if (/\bBUSINESS\s+VISA\b/i.test(text)) setField('visaType', 'BUSINESS VISA');
      else if (/\bSTUDENT\s+VISA\b/i.test(text)) setField('visaType', 'STUDENT VISA');
      else if (/\bJOURNALIST\s+VISA\b/i.test(text)) setField('visaType', 'JOURNALIST VISA');
      else if (/\bCONFERENCE\s+VISA\b/i.test(text)) setField('visaType', 'CONFERENCE VISA');
      else if (/\bTOURIST\s+VISA\b/i.test(text)) setField('visaType', 'TOURIST VISA');
    }
    setField('visaPurpose', extractByPatterns(text, ['Purpose(?:\\s*of\\s*Visit)?', 'Visa\\s*Sub\\s*Type']));

    // 2. Personal Details
    setField('surname', extractByPatterns(text, ['Surname(?:\\s*\\([^)]*\\))?', 'Last\\s*Name']));
    setField('givenName', extractByPatterns(text, ['Given\\s*Name\\(?s?\\)?(?:\\s*\\([^)]*\\))?', 'First\\s*Name', 'Applicant(?:\'s)?\\s*Name']));

    const genderRaw = extractByPatterns(text, ['Sex', 'Gender']);
    if (/female|^f$/i.test(genderRaw)) setField('gender', 'FEMALE');
    else if (/trans/i.test(genderRaw)) setField('gender', 'TRANSGENDER');
    else if (/male|^m$/i.test(genderRaw)) setField('gender', 'MALE');

    setField('dob', extractByPatterns(text, ['Date\\s*of\\s*Birth(?:\\s*\\([^)]*\\))?', 'DOB']), true);
    setField('birthPlace', extractByPatterns(text, ['Town\\/City\\s*of\\s*Birth', 'Place\\s*of\\s*Birth(?:\\s*\\(Town\\/City\\))?', 'City\\s*of\\s*Birth']));
    setField('birthCountry', extractByPatterns(text, ['Country\\s*of\\s*Birth', 'Place\\s*of\\s*Birth\\s*\\(Country\\)']));
    setField('nationalId', extractByPatterns(text, ['Citizenship\\s*\\/\\s*National\\s*ID\\s*No\\.?', 'National\\s*ID\\s*No\\.?', 'NID(?:\\s*No\\.?)?']));
    setField('religion', extractByPatterns(text, ['Religion']));
    setField('visibleMark', extractByPatterns(text, ['Visible\\s*Identification\\s*Marks?']));
    setField('education', extractByPatterns(text, ['Educational\\s*Qualification']));

    const acqRaw = extractByPatterns(text, ['Did\\s*you\\s*acquire\\s*Nationality[^\\n|:]*', 'Nationality\\s*Acquired\\s*By']);
    if (/natural/i.test(acqRaw)) setField('nationalityBy', 'NATURALIZATION');
    else if (/birth/i.test(acqRaw)) setField('nationalityBy', 'BY BIRTH');

    // 3. Passport Details (strictly scoped before Address/Previous Visa so we never grab Previous Visa Date of Issue)
    const ppSection =
      extractSection(text, /Passport\s*Details/i, /Applicant(?:'s)?\s*Address|Present\s*Address|Contact\s*Details|Previous\s*Visa/i) ||
      extractSection(text, /^/i, /Previous\s*Visa|Have\s*you\s*ever\s*visited/i) ||
      text;
    setField('passportNumber', extractByPatterns(ppSection, ['Passport\\s*Number', 'Passport\\s*No\\.?']));
    if (!profile.passportNumber) {
      const bdPass = text.match(/\b([AEBF][0-9]{8}|[A-Z]{2}[0-9]{7})\b/);
      if (bdPass) setField('passportNumber', bdPass[1]);
    }
    const rawIssuePlace = extractByPatterns(ppSection, ['Passport\\s*Place\\s*of\\s*Issue', 'Place\\s*of\\s*Issue', 'Issuing\\s*Authority']);
    setField('passportIssuePlace', rawIssuePlace.replace(/^DIP\s*\/\s*/i, ''));

    const issueDateVal =
      extractByPatterns(ppSection, ['Passport\\s*Date\\s*of\\s*Issue', 'Date\\s*of\\s*Issue']) ||
      extractDateAfterLabel(ppSection, 'Date\\s*of\\s*Issue');
    setField('passportIssueDate', issueDateVal, true);

    const expiryDateVal =
      extractByPatterns(ppSection, ['Passport\\s*Date\\s*of\\s*Expiry', 'Date\\s*of\\s*Expiry', 'Expiry\\s*Date']) ||
      extractDateAfterLabel(ppSection, 'Date\\s*of\\s*Expiry|Expiry\\s*Date');
    setField('passportExpiryDate', expiryDateVal, true);

    // Default "Any other valid Passport/Identity Certificate(IC) held" to NO
    profile.otherPassport = 'NO';

    // 4. Email
    const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (emailMatch) setField('email', emailMatch[0].toUpperCase());

    // 5. Present & Permanent Address (handles side-by-side 2-col table, labeled rows, AND multi-line blocks!)
    const addrSection = extractSection(text, /(?:Applicant(?:'s)?\s*Address|Address\s*Details|Present\s*Address|Contact\s*Details)/i, /Family\s*Details|Father(?:'s)?\s*(?:Details|Name)/i) || text;
    const addrLines = addrSection.split('\n');

    // 5A. Detect side-by-side "Present Address | Permanent Address" 2-column layout
    const sideAddrIdx = addrLines.findIndex((l) => /Present\s*Address/i.test(l) && /Permanent\s*Address/i.test(l));
    if (sideAddrIdx >= 0) {
      const presChunks = [], permChunks = [];
      for (let i = sideAddrIdx + 1; i < addrLines.length; i++) {
        const line = addrLines[i].trim();
        if (!line) continue;
        if (/^(?:Phone|Mobile|Email|Family|Father|Mother)/i.test(line)) break;
        const cols = line.split('|').map((c) => cleanVal(c)).filter(Boolean);
        if (cols.length >= 4 && /House\s*No/i.test(cols[0])) {
          if (!profile.presentHouse) setField('presentHouse', cols[1]);
          if (!profile.permHouse) setField('permHouse', cols[3]);
        } else if (cols.length >= 4 && /Village|Town\/City/i.test(cols[0])) {
          if (!profile.presentCity) setField('presentCity', cols[1]);
          if (!profile.permCity) setField('permCity', cols[3]);
        } else if (cols.length >= 4 && /State|Province|District/i.test(cols[0])) {
          if (!profile.presentDistrict) setField('presentDistrict', cols[1]);
          if (!profile.permState) setField('permState', cols[3]);
        } else if (cols.length >= 2) {
          if (!/^(?:Country|Postal|Zip|Pin|Phone|Mobile|Email)/i.test(cols[0])) presChunks.push(cols[0]);
          if (!/^(?:Country|Postal|Zip|Pin|Phone|Mobile|Email)/i.test(cols[1])) permChunks.push(cols[1]);
        } else if (cols.length === 1 && !/^(?:Country|Postal|Zip|Pin|Phone|Mobile|Email)/i.test(cols[0])) {
          presChunks.push(cols[0]);
        }
      }
      if (presChunks.length > 0 && (!profile.presentHouse || !profile.presentCity || !profile.presentDistrict)) {
        const sp = splitCombinedAddress(presChunks.join(', '));
        if (!profile.presentHouse && sp.house) setField('presentHouse', sp.house);
        if (!profile.presentCity && sp.city) setField('presentCity', sp.city);
        if (!profile.presentDistrict && sp.district) setField('presentDistrict', sp.district);
        if (!profile.presentPostal && sp.postal) setField('presentPostal', sp.postal);
      }
      if (permChunks.length > 0 && (!profile.permHouse || !profile.permCity || !profile.permState)) {
        const sp = splitCombinedAddress(permChunks.join(', '));
        if (!profile.permHouse && sp.house) setField('permHouse', sp.house);
        if (!profile.permCity && sp.city) setField('permCity', sp.city);
        if (!profile.permState && sp.district) setField('permState', sp.district);
      }
    }

    // 5B. Standard sequential Present & Permanent Address sections
    const rawPresSection = extractSection(addrSection, /^/i, /Permanent\s*Address|Contact\s*Details\s*\(Permanent\)/i);
    const presSection = (rawPresSection && rawPresSection.trim().length > 25) ? rawPresSection : addrSection;
    const permSection = extractSection(addrSection, /Permanent\s*Address|Contact\s*Details\s*\(Permanent\)/i, /Family\s*Details|Father/i);

    if (!profile.presentHouse) setField('presentHouse', extractByPatterns(presSection, ['House\\s*No\\.?\\s*\\/\\s*Street', 'House\\s*\\/\\s*Street', 'House\\s*No\\.?', 'Address\\s*Line\\s*1', 'Street']));
    if (!profile.presentCity) setField('presentCity', extractByPatterns(presSection, ['Village\\s*\\/\\s*Town\\s*\\/\\s*City', 'Village\\s*\\/\\s*City', 'Town\\s*\\/\\s*City']));
    if (!profile.presentDistrict) setField('presentDistrict', extractByPatterns(presSection, ['State\\s*\\/\\s*Province\\s*\\/\\s*District', 'Present\\s*City\\s*\\/\\s*Town', 'State\\s*\\/\\s*District', 'District']));
    if (!profile.presentPostal) setField('presentPostal', extractByPatterns(addrSection, ['Postal\\s*\\/\\s*Zip\\s*Code', 'Zip\\s*\\/\\s*Pin\\s*Code', 'Pin\\s*Code', 'Pincode', 'Zip\\s*Code', 'Post\\s*Code']));
    setField('presentPhone', extractByPatterns(addrSection, ['Phone\\s*No\\.?']));
    const mob = extractByPatterns(addrSection, ['Mobile\\s*No\\.?']);
    if (mob) {
      const cleanedMob = mob.replace(/^\+?880/, '').replace(/^0/, '');
      setField('presentMobile', cleanedMob || mob);
    } else if (profile.presentPhone) {
      const digits = profile.presentPhone.replace(/\D/g, '');
      if (/^(?:880)?0?1[3-9]\d{8}$/.test(digits)) {
        setField('presentMobile', digits.replace(/^(?:880)?0?/, ''));
      }
    }

    // 5C. Multi-line block fallback right after "Present Address" (captures up to 4 lines until Phone/Mobile/Email/Permanent)
    if (!profile.presentHouse || !profile.presentCity || !profile.presentDistrict) {
      const presBlockMatch = text.match(/Present\s*Address\s*[:\|\-]?\s*([\s\S]{3,280}?)(?=\n\s*(?:Permanent\s*Address|Phone\s*No|Mobile\s*No|Email|Family\s*Details|Father)|$)/i);
      const rawBlock = presBlockMatch
        ? presBlockMatch[1]
            .split('\n')
            .map((l) => cleanVal(l.replace(/^(?:Country|State|Village|House)[^|:]*[:|]/i, '')))
            .filter((l) => l && !/^(?:Permanent\s*Address|BANGLADESH|Country|Phone|Mobile|Email)/i.test(l))
            .slice(0, 4)
            .join(', ')
        : extractByPatterns(text, ['Present\\s*Address']);
      if (rawBlock && !/House\s*No/i.test(rawBlock)) {
        const sp = splitCombinedAddress(rawBlock);
        if (!profile.presentHouse && sp.house) setField('presentHouse', sp.house);
        if (!profile.presentCity && sp.city) setField('presentCity', sp.city);
        if (!profile.presentDistrict && sp.district) setField('presentDistrict', sp.district);
        if (!profile.presentPostal && sp.postal) setField('presentPostal', sp.postal);
      }
    }

    if (permSection && sideAddrIdx < 0) {
      if (!profile.permHouse) setField('permHouse', extractByPatterns(permSection, ['House\\s*No\\.?\\s*\\/\\s*Street', 'House\\s*\\/\\s*Street', 'House\\s*No\\.?', 'Address\\s*Line\\s*1']));
      if (!profile.permCity) setField('permCity', extractByPatterns(permSection, ['Village\\s*\\/\\s*Town\\s*\\/\\s*City', 'Village\\s*\\/\\s*City', 'Town\\s*\\/\\s*City']));
      if (!profile.permState) setField('permState', extractByPatterns(permSection, ['State\\s*\\/\\s*Province\\s*\\/\\s*District', 'State\\s*\\/\\s*District', 'District']));
    }
    if (!profile.permHouse || !profile.permCity || !profile.permState) {
      const permBlockMatch = text.match(/Permanent\s*Address\s*[:\|\-]?\s*([\s\S]{3,240}?)(?=\n\s*(?:Phone\s*No|Mobile\s*No|Email|Family\s*Details|Father|Mother|Marital)|$)/i);
      const rawPerm = permBlockMatch
        ? permBlockMatch[1]
            .split('\n')
            .map((l) => cleanVal(l))
            .filter((l) => l && !/^(?:BANGLADESH|Country|Phone|Mobile|Email|Same\s*as)/i.test(l))
            .slice(0, 3)
            .join(', ')
        : extractByPatterns(text, ['Permanent\\s*Address']);
      if (rawPerm && !/House\s*No/i.test(rawPerm)) {
        const sp = splitCombinedAddress(rawPerm);
        if (!profile.permHouse && sp.house) setField('permHouse', sp.house);
        if (!profile.permCity && sp.city) setField('permCity', sp.city);
        if (!profile.permState && sp.district) setField('permState', sp.district);
      }
    }
    // Cross-fill Permanent <-> Present if one side is completely absent
    if (!profile.permHouse && profile.presentHouse) profile.permHouse = profile.presentHouse;
    if (!profile.permCity && profile.presentCity) profile.permCity = profile.presentCity;
    if (!profile.permState && profile.presentDistrict) profile.permState = profile.presentDistrict;
    if (!profile.presentHouse && profile.permHouse) profile.presentHouse = profile.permHouse;
    if (!profile.presentCity && profile.permCity) profile.presentCity = profile.permCity;
    if (!profile.presentDistrict && profile.permState) profile.presentDistrict = profile.permState;

    // Fallback Town/City of Birth from Permanent Address District/City if missing in PDF
    if (!profile.birthPlace) {
      const bpFallback = profile.permState || profile.permCity || profile.presentDistrict || profile.presentCity;
      if (bpFallback) setField('birthPlace', bpFallback);
    }

    // 6. Family Details (handles side-by-side Father|Mother table, Matrix row table, AND sequential sections!)
    const familySec = extractSection(text, /Family\s*Details|Father(?:'s)?\s*(?:Details|Name)/i, /Profession\s*\/\s*Occupation|Occupation\s*Details|Profession\s*Details/i) || text;
    const famLines = familySec.split('\n');

    // 6A. Detect side-by-side "Father's Details | Mother's Details"
    const sideFamIdx = famLines.findIndex((l) => /Father(?:'s)?\s*Details/i.test(l) && /Mother(?:'s)?\s*Details/i.test(l));
    if (sideFamIdx >= 0) {
      for (let i = sideFamIdx + 1; i < famLines.length; i++) {
        const line = famLines[i].trim();
        if (!line) continue;
        if (/^(?:Applicant'?s\s*Marital|Marital\s*Status|Were\s*your\s*Parents|Profession|Occupation)/i.test(line)) break;
        const cols = line.split('|').map((c) => cleanVal(c)).filter(Boolean);
        if (cols.length >= 4 && /^Name$/i.test(cols[0])) {
          if (!profile.fatherName) setField('fatherName', cols[1]);
          if (!profile.motherName) setField('motherName', cols[3]);
        } else if (cols.length >= 4 && /Place\s*of\s*Birth/i.test(cols[0])) {
          if (!profile.fatherBirthPlace) setField('fatherBirthPlace', cols[1].replace(/\s*[\/,]\s*BANGLADESH$/i, ''));
          if (!profile.motherBirthPlace) setField('motherBirthPlace', cols[3].replace(/\s*[\/,]\s*BANGLADESH$/i, ''));
        }
      }
    }

    // 6B. Detect horizontal matrix rows: "Father | <NAME> | BANGLADESH | ... | <BIRTHPLACE>"
    const parseParentRow = (rowRe, nameKey, bpKey) => {
      for (const line of famLines) {
        if (!rowRe.test(line)) continue;
        const cols = line.split('|').map((c) => cleanVal(c)).filter(Boolean);
        if (cols.length >= 2) {
          const candName = cols[1];
          if (!profile[nameKey] && candName && !/^(?:Nationality|BANGLADESH|Place|Country|Name)$/i.test(candName)) {
            setField(nameKey, candName);
          }
          // Find place of birth column (typically col 3 or col 4, not "BANGLADESH" / "NONE" / "NILL")
          if (!profile[bpKey]) {
            const bpCol = cols.slice(2).find((c) => c && !/^(?:BANGLADESH|BANGLADESHI|NONE|NILL|NIL|N\/A|NA|Prev|Nationality|Place|Country)$/i.test(c));
            if (bpCol) setField(bpKey, bpCol.replace(/\s*[\/,]\s*BANGLADESH$/i, ''));
          }
        }
      }
    };
    parseParentRow(/^\s*Father(?:'s)?(?:\s*Name)?\s*\|/i, 'fatherName', 'fatherBirthPlace');
    parseParentRow(/^\s*Mother(?:'s)?(?:\s*Name)?\s*\|/i, 'motherName', 'motherBirthPlace');

    // 6C. Sequential Father's Details & Mother's Details sections
    if (sideFamIdx < 0) {
      const fatherSec = extractSection(familySec, /Father(?:'s)?\s*Details/i, /Mother(?:'s)?\s*Details/i);
      if (fatherSec) {
        if (!profile.fatherName) setField('fatherName', extractByPatterns(fatherSec, ['Father(?:\'s)?\\s*Name', 'Name']));
        setField('fatherNationality', extractByPatterns(fatherSec, ['Father(?:\'s)?\\s*Nationality', 'Nationality']));
        if (!profile.fatherBirthPlace) {
          const fbp = extractByPatterns(fatherSec, ['Father(?:\'s)?\\s*Place\\s*of\\s*Birth', 'Place\\s*\\/\\s*Country\\s*of\\s*Birth', 'Place\\s*of\\s*Birth']);
          setField('fatherBirthPlace', fbp.replace(/\s*[\/,]\s*BANGLADESH$/i, ''));
        }
        setField('fatherBirthCountry', extractByPatterns(fatherSec, ['Country\\s*of\\s*Birth']));
      }

      const motherSec = extractSection(familySec, /Mother(?:'s)?\s*Details/i, /Applicant(?:'s)?\s*Marital|Marital\s*Status|Spouse|Were\s*your\s*Parents/i);
      if (motherSec) {
        if (!profile.motherName) setField('motherName', extractByPatterns(motherSec, ['Mother(?:\'s)?\\s*Name', 'Name']));
        setField('motherNationality', extractByPatterns(motherSec, ['Mother(?:\'s)?\\s*Nationality', 'Nationality']));
        if (!profile.motherBirthPlace) {
          const mbp = extractByPatterns(motherSec, ['Mother(?:\'s)?\\s*Place\\s*of\\s*Birth', 'Place\\s*\\/\\s*Country\\s*of\\s*Birth', 'Place\\s*of\\s*Birth']);
          setField('motherBirthPlace', mbp.replace(/\s*[\/,]\s*BANGLADESH$/i, ''));
        }
        setField('motherBirthCountry', extractByPatterns(motherSec, ['Country\\s*of\\s*Birth']));
      }
    }

    if (!profile.fatherName) {
      setField('fatherName', extractByPatterns(familySec, ['Father(?:\'s)?\\s*Name', 'Applicant(?:\'s)?\\s*Father\\s*Name']));
    }
    if (!profile.fatherBirthPlace) {
      const fbp = extractByPatterns(familySec, ['Father(?:\'s)?\\s*Place\\s*of\\s*Birth']);
      setField('fatherBirthPlace', (fbp ? fbp.replace(/\s*[\/,]\s*BANGLADESH$/i, '') : '') || profile.birthPlace || profile.permState || profile.presentDistrict);
    }
    if (!profile.motherName) {
      setField('motherName', extractByPatterns(familySec, ['Mother(?:\'s)?\\s*Name', 'Applicant(?:\'s)?\\s*Mother\\s*Name']));
    }
    if (!profile.motherBirthPlace) {
      const mbp = extractByPatterns(familySec, ['Mother(?:\'s)?\\s*Place\\s*of\\s*Birth']);
      setField('motherBirthPlace', (mbp ? mbp.replace(/\s*[\/,]\s*BANGLADESH$/i, '') : '') || profile.birthPlace || profile.permState || profile.presentDistrict);
    }

    const maritalRaw = extractByPatterns(familySec, ['Applicant(?:\'s)?\\s*Marital\\s*Status', 'Marital\\s*Status']);
    if (/married|^0$/i.test(maritalRaw) && !/unmarried/i.test(maritalRaw)) setField('maritalStatus', '0');
    else if (/single|unmarried|^1$/i.test(maritalRaw)) setField('maritalStatus', '1');

    const spouseSec = extractSection(familySec, /Spouse(?:'s)?\s*(?:Details|Name)/i, /Were\s*your\s*Parents|Grandparents/i);
    if (spouseSec) {
      setField('spouseName', extractByPatterns(familySec, ['Spouse(?:\'s)?\\s*Name']) || extractByPatterns(spouseSec, ['Name']));
      setField('spouseBirthPlace', extractByPatterns(familySec, ['Spouse(?:\'s)?\\s*Place\\s*of\\s*Birth']) || extractByPatterns(spouseSec, ['Place\\s*of\\s*Birth']));
    }

    const pakRaw = extractByPatterns(familySec, ['Were\\s*your\\s*Parents[^\\n|:]*Pakistan[^\\n|:]*', 'Grandparents\\s*from\\s*Pakistan[^\\n|:]*']);
    if (/yes/i.test(pakRaw)) setField('pakistanHeritage', 'YES');
    else if (/no/i.test(pakRaw)) setField('pakistanHeritage', 'NO');

    // 7. Profession / Occupation Details
    const occSec = extractSection(text, /Profession\s*\/\s*Occupation|Occupation\s*Details|Profession\s*Details/i, /Details\s*of\s*Visa|Visa\s*Details|Previous\s*Visa|Reference/i) || text;
    setField('occupation', extractByPatterns(occSec, ['Present\\s*Occupation', 'Occupation']));
    setField('employerName', extractByPatterns(occSec, ['Employer\\s*Name(?:\\s*\\/\\s*Business)?', 'Business\\s*Name']));
    setField('designation', extractByPatterns(occSec, ['Designation(?:\\s*\\/\\s*Rank)?']));
    setField('employerAddress', extractByPatterns(occSec, ['Employer\\s*Address', 'Address']));
    setField('employerPhone', extractByPatterns(occSec, ['Employer\\s*Phone(?:\\s*Number|\\s*No\\.?)?', 'Phone\\s*Number', 'Phone\\s*No\\.?', 'Phone']));

    // 8. Visa Details (General)
    const visaSec = extractSection(text, /Details\s*of\s*Visa|Visa\s*Details/i, /Previous\s*Visa|Have\s*you\s*ever\s*visited|Reference\s*Name|Reference\s*Details/i) || text;
    setField('expectedArrivalDate', extractByPatterns(visaSec, ['Expected\\s*Date\\s*of\\s*(?:Arrival|Journey)', 'Date\\s*of\\s*Journey']), true);
    setField('placesToVisit', extractByPatterns(visaSec, ['Places\\s*likely\\s*to\\s*be\\s*visited(?:\\s*1)?', 'Places\\s*to\\s*be\\s*Visited']));
    setField('visaDurationMonths', extractByPatterns(visaSec, ['Duration\\s*of\\s*Visa(?:\\s*\\([^)]*\\))?', 'Visa\\s*Duration(?:\\s*\\([^)]*\\))?']));
    setField('noOfEntries', extractByPatterns(visaSec, ['No\\.?\\s*of\\s*Entries']));
    setField('portOfArrival', extractByPatterns(visaSec, ['Port\\s*of\\s*Arrival(?:\\s*in\\s*India)?']));
    setField('portOfExit', extractByPatterns(visaSec, ['Expected\\s*Port\\s*of\\s*Exit(?:\\s*from\\s*India)?', 'Port\\s*of\\s*Exit']));

    // 9. Previous Visit Details
    const prevSec = extractSection(text, /Previous\s*Visa|Previous\s*Visit|Have\s*you\s*ever\s*visited\s*India/i, /Reference\s*Name|Reference\s*Details|Other\s*Information/i);
    if (prevSec) {
      const prevVisa = extractByPatterns(prevSec, ['Last\\s*Indian\\s*Visa\\s*No\\.?', 'Previous\\s*Visa\\s*No\\.?']);
      if (prevVisa) {
        profile.visitedIndiaBefore = 'YES';
        setField('prevVisaNo', prevVisa);
        const stayAddr = extractByPatterns(prevSec, ['Previous\\s*Stay\\s*Address', 'Address']);
        if (stayAddr) {
          setField('prevStayAddr1', stayAddr.slice(0, 35));
          if (stayAddr.length > 35) setField('prevStayAddr2', stayAddr.slice(35, 70).trim());
        }
        setField('prevVisitCities', extractByPatterns(prevSec, ['Cities\\s*in\\s*India\\s*visited', 'Cities\\s*Visited']));
        setField('prevVisaType', extractByPatterns(prevSec, ['Type\\s*of\\s*Visa', 'Previous\\s*Visa\\s*Type(?:\\s*ID)?']));
        setField('prevVisaPlace', extractByPatterns(prevSec, ['Place\\s*of\\s*Issue', 'Previous\\s*Visa\\s*Place\\s*of\\s*Issue']));
        setField('prevVisaIssueDate', extractByPatterns(prevSec, ['Date\\s*of\\s*Issue', 'Previous\\s*Visa\\s*Issue\\s*Date(?:\\s*\\([^)]*\\))?']));
      }
    }
    setField('countriesVisited10Yrs', extractByPatterns(text, ['Countries\\s*Visited\\s*in\\s*Last\\s*10\\s*years', 'Countries\\s*Visited\\s*\\(Last\\s*10yrs\\)']));

    // 10. Medical Details (if Medical Visa PDF)
    setField('hospitalName', extractByPatterns(text, ['Name\\s*of\\s*Hospital\\s*in\\s*India', 'Hospital\\s*Name']));
    setField('hospitalAddress', extractByPatterns(text, ['Hospital\\s*Address']));
    setField('doctorName', extractByPatterns(text, ['Doctor\\s*Name']));
    setField('illness', extractByPatterns(text, ['Nature\\s*of\\s*Illness', 'Illness']));

    // 11. References (India & Bangladesh)
    const refIndiaSec = extractSection(text, /Reference\s*Name\s*in\s*India|Reference\s*Details\s*\(India\)/i, /Reference\s*Name\s*in\s*(?:Bangladesh|Home|Country)|Reference\s*Details\s*\(BANGLADESH\)|Declaration/i);
    if (refIndiaSec) {
      const explicitName = extractByPatterns(refIndiaSec, ['Reference\\s*\\/?\\s*Hotel\\s*Name\\s*in\\s*India\\*?', 'Name']);
      const firstToken = cleanVal(refIndiaSec.split(/\n|\|/)[0]);
      setField('refIndiaName', explicitName || (!LABEL_STOP_RE.test(firstToken) ? firstToken : ''));
      setField('refIndiaAddr1', extractByPatterns(refIndiaSec, ['Address\\s*Line\\s*1\\*?', 'Address']));
      setField('refIndiaAddr2', extractByPatterns(refIndiaSec, ['Address\\s*Line\\s*2']));
      setField('refIndiaState', extractByPatterns(refIndiaSec, ['State(?:\\s*in\\s*India)?\\*?']));
      setField('refIndiaDistrict', extractByPatterns(refIndiaSec, ['District(?:\\s*in\\s*India)?\\*?']));
      setField('refIndiaPhone', extractByPatterns(refIndiaSec, ['Phone\\s*Number(?:\\s*in\\s*India)?\\*?', 'Phone\\s*No\\.?', 'Phone']));
    }

    const refHomeSec = extractSection(text, /Reference\s*Name\s*in\s*(?:Bangladesh|Home|Country)|Reference\s*Details\s*\(BANGLADESH\)/i, /Declaration|Signature|Additional\s*Question|I\s*hereby/i);
    if (refHomeSec) {
      const explicitName = extractByPatterns(refHomeSec, ['Reference\\s*\\/?\\s*Contact\\s*Name\\s*in\\s*BD\\*?', 'Name']);
      const firstToken = cleanVal(refHomeSec.split(/\n|\|/)[0]);
      setField('refHomeName', explicitName || (!LABEL_STOP_RE.test(firstToken) ? firstToken : ''));
      setField('refHomeAddr1', extractByPatterns(refHomeSec, ['Address\\s*Line\\s*1\\*?', 'Address']));
      setField('refHomeAddr2', extractByPatterns(refHomeSec, ['Address\\s*Line\\s*2']));
      setField('refHomePhone', extractByPatterns(refHomeSec, ['Phone\\s*Number(?:\\s*in\\s*BD)?\\*?', 'Phone\\s*No\\.?', 'Phone']));
    }

    if (parsePassportMRZ(text, profile)) count += 4;
    return { profile, extractedCount: count };
  }

  function parseMedicalInvitationText(rawText) {
    const out = {};
    if (!rawText) return out;
    const text = rawText.replace(/\r\n/g, '\n');
    const inv = text.match(/\b(M\d{5,}[A-Z0-9]{2,}|INV[\/\-]?[A-Z0-9\-]{4,}|REF[\s:#\-]*([A-Z0-9\-\/]{5,}))\b/i);
    if (inv) out.medInvitationNo = (inv[2] || inv[1]).toUpperCase();
    const hosp = text.match(/(?:Apollo|Fortis|Medanta|Narayana|Max|Manipal|AIIMS|CMC|Peerless|AMRI|Woodlands|Medica|Desun|Rabindranath|Ruby|Gleneagles|Sankara|KIMS|Yashoda|Aster)[^\n,]{0,60}(?:Hospital|Hospitals|Institute|Medical\s*Centre|Clinic)?/i);
    if (hosp) out.hospitalName = cleanVal(hosp[0]).toUpperCase();
    const doc = text.match(/(?:Dr\.?\s+[A-Z][a-zA-Z.\s]{2,40})/);
    if (doc) out.doctorName = cleanVal(doc[0]).toUpperCase();
    const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (email) out.hospitalEmail = email[0].toUpperCase();
    const phone = text.match(/(?:\+?91[\-\s]?)?[6-9]\d{9}|\+?91[\-\s]?\d{2,4}[\-\s]?\d{6,8}/);
    if (phone) out.hospitalPhone = phone[0].replace(/[^0-9]/g, '');
    const diag = text.match(/(?:Diagnosis|Illness|Suffering\s*from|Treatment\s*for|Department)\s*[:\-]\s*([^\n]{3,70})/i);
    if (diag) out.illness = cleanVal(diag[1]).toUpperCase();
    return out;
  }

  function inferMissionFromBgdId(textOrId) {
    if (!textOrId) return '';
    const m = String(textOrId).toUpperCase().match(/\bBGD([A-Z]{2})[A-Z0-9]{4,14}\b/) ||
              String(textOrId).toUpperCase().match(/\bBGD([SDCKR])[A-Z0-9]{5,14}\b/);
    if (!m) return '';
    const code = m[1];
    const twoMap = {
      RV: 'BANGLADESH-RAJSHAHI', RA: 'BANGLADESH-RAJSHAHI', RB: 'BANGLADESH-RAJSHAHI',
      SV: 'BANGLADESH-SYLHET', SB: 'BANGLADESH-SYLHET', SY: 'BANGLADESH-SYLHET',
      DW: 'BANGLADESH-DHAKA', DV: 'BANGLADESH-DHAKA', DH: 'BANGLADESH-DHAKA', DB: 'BANGLADESH-DHAKA',
      CH: 'BANGLADESH-CHITTAGONG', CG: 'BANGLADESH-CHITTAGONG', CV: 'BANGLADESH-CHITTAGONG', CB: 'BANGLADESH-CHITTAGONG',
      KH: 'BANGLADESH-KHULNA', KV: 'BANGLADESH-KHULNA', KB: 'BANGLADESH-KHULNA'
    };
    const oneMap = {
      R: 'BANGLADESH-RAJSHAHI',
      S: 'BANGLADESH-SYLHET',
      D: 'BANGLADESH-DHAKA',
      C: 'BANGLADESH-CHITTAGONG',
      K: 'BANGLADESH-KHULNA'
    };
    return twoMap[code] || oneMap[code[0]] || '';
  }

  function getDisplayName(profile) {
    const full = [profile.givenName, profile.surname].filter(Boolean).join(' ').trim();
    return full || profile.passportNumber || 'Unnamed Applicant';
  }

  global.VisaParser = {
    createEmptyProfile,
    parseVisaText,
    parseMedicalInvitationText,
    inferMissionFromBgdId,
    getDisplayName,
    normalizeDate
  };
})(typeof window !== 'undefined' ? window : globalThis);
