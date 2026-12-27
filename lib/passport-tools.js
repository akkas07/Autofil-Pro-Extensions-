/**
 * Passport Vision OCR + Native BGD PDF AI Extractor (Optional Free Gemini API Key) + Photo Resizer
 */
(function (global) {
  'use strict';

  function resizeApplicantPhoto(file, size = 350) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read photo file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file'));
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, size, size);
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = Math.max(0, (img.height - minSide) * 0.25);
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.9));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function preparePassportImage(file, maxDim = 1400) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read passport file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid passport image'));
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          resolve({ dataUrl, base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function extractPassportWithGemini(base64Data, mimeType, apiKey) {
    if (!apiKey) throw new Error('NO_API_KEY');
    const prompt = `You are an expert OCR extractor for Bangladesh e-Passports / MRP Passports (single image OR multi-page PDF) used in Indian Visa applications.
Important rules for Bangladesh Passports:
- If the PDF has multiple passports (e.g., an older expired passport on a later page), extract the NEWEST/CURRENT passport on Page 1.
- Bio page: "Personal No." is "nationalId". "Place of Birth" (e.g. DHAKA, MUNSHIGANJ, CHATTOGRAM, MOULVIBAZAR) is "birthPlace". "Issuing Authority" (e.g. DIP/DHAKA) -> strip "DIP/" and set "passportIssuePlace" to city (e.g. "DHAKA").
- Top "PERSONAL DATA AND EMERGENCY CONTACT" page:
  - Extract "Father's Name", "Mother's Name", "Spouse's Name" (if Spouse's Name has a real name -> maritalStatus="0", otherwise "1").
  - Split "Permanent Address" cleanly into permHouse (max 35 chars), permCity (max 35 chars), permState (district, e.g. MUNSHIGANJ, CHATTOGRAM).
  - Use "Emergency Contact" -> refHomeName, refHomeAddr1, refHomeAddr2, refHomePhone (strip "+880" to "01XXXXXXXXX" for presentPhone & refHomePhone, and 10-digit "1XXXXXXXXX" for presentMobile). Also split Emergency Contact Address into presentHouse, presentCity, presentDistrict, presentPostal (4-digit BD postcode).
  - Set fatherBirthPlace & motherBirthPlace to permState or birthPlace.
  - Set indianMission from district: CHATTOGRAM/CHITTAGONG->"BANGLADESH-CHITTAGONG", SYLHET/MOULVIBAZAR/SUNAMGANJ/HABIGANJ->"BANGLADESH-SYLHET", KHULNA/JESSORE/SATKHIRA->"BANGLADESH-KHULNA", RAJSHAHI/BOGURA/RANGPUR/PABNA->"BANGLADESH-RAJSHAHI", otherwise "BANGLADESH-DHAKA".
- If later pages show previous Indian Visa sticker(s), extract the MOST RECENT Indian Visa into visitedIndiaBefore="YES", prevVisaNo, prevVisaType ("TOURIST VISA" for T, "MEDICAL ATTENDANT VISA" for MED-2, "MEDICAL VISA" for MED), prevVisaPlace ("DHAKA"), prevVisaIssueDate ("DD/MM/YYYY"), and list all foreign countries with visas/stamps in countriesVisited10Yrs (e.g. "INDIA, CHINA").
- Convert ALL dates (e.g. "07 JUL 1999", "28 DEC 2022") into strict "DD/MM/YYYY" format.
Return ONLY a valid JSON object (no markdown) with these exact keys (use "" if not visible):
{
  "surname": "", "givenName": "", "gender": "MALE or FEMALE", "dob": "DD/MM/YYYY",
  "birthPlace": "", "birthCountry": "BANGLADESH", "nationality": "BANGLADESH", "nationalId": "",
  "passportNumber": "", "passportIssuePlace": "", "passportIssueDate": "DD/MM/YYYY", "passportExpiryDate": "DD/MM/YYYY",
  "fatherName": "", "fatherBirthPlace": "", "motherName": "", "motherBirthPlace": "",
  "maritalStatus": "0 or 1", "spouseName": "", "spouseBirthPlace": "",
  "presentHouse": "", "presentCity": "", "presentDistrict": "", "presentPostal": "", "presentPhone": "", "presentMobile": "",
  "permHouse": "", "permCity": "", "permState": "",
  "refHomeName": "", "refHomeAddr1": "", "refHomeAddr2": "", "refHomePhone": "",
  "indianMission": "", "visitedIndiaBefore": "NO or YES", "prevVisaNo": "", "prevVisaType": "", "prevVisaPlace": "", "prevVisaIssueDate": "", "countriesVisited10Yrs": ""
}`;
    return callGeminiJson(prompt, mimeType, base64Data, apiKey);
  }

  /**
   * Native PDF A-to-Z Extraction using Gemini 2.0 Flash (reads ANY BGD PDF — even scanned or CID fonts!)
   */
  async function extractBgdPdfWithGemini(base64Pdf, apiKey) {
    if (!apiKey) throw new Error('NO_API_KEY');
    const prompt = `You are an expert data extractor for Government of India Regular Visa Application PDFs (BGD Application PDF).
Read EVERY SINGLE FIELD from this PDF from A to Z and return ONLY a valid JSON object (no markdown, no explanation) with these exact keys. Use "" only if a field is genuinely blank/absent in the PDF:
{
  "sourceApplicationId": "",
  "surname": "", "givenName": "", "gender": "MALE or FEMALE", "dob": "DD/MM/YYYY",
  "birthPlace": "", "birthCountry": "BANGLADESH", "nationalId": "", "religion": "",
  "visibleMark": "", "education": "", "nationality": "BANGLADESH", "nationalityBy": "BY BIRTH",
  "passportNumber": "", "passportIssuePlace": "", "passportIssueDate": "DD/MM/YYYY", "passportExpiryDate": "DD/MM/YYYY",
  "presentHouse": "", "presentCity": "", "presentDistrict": "", "presentCountry": "BANGLADESH",
  "presentPostal": "", "presentPhone": "", "isdCode": "880", "presentMobile": "", "email": "",
  "permHouse": "", "permCity": "", "permState": "",
  "fatherName": "", "fatherNationality": "BANGLADESH", "fatherBirthPlace": "",
  "motherName": "", "motherNationality": "BANGLADESH", "motherBirthPlace": "",
  "maritalStatus": "0 for Married or 1 for Single", "spouseName": "", "spouseBirthPlace": "", "pakistanHeritage": "NO or YES",
  "occupation": "", "employerName": "", "designation": "", "employerAddress": "", "employerPhone": "",
  "medInvitationNo": "", "hospitalName": "", "hospitalAddress": "", "doctorName": "", "hospitalPhone": "", "hospitalEmail": "", "illness": "",
  "patientName": "", "patientDob": "", "patientNationality": "", "patientPassportNo": "", "patientApplicationId": "",
  "indianMission": "", "visaType": "", "visaPurpose": "", "visaDurationMonths": "",
  "expectedArrivalDate": "DD/MM/YYYY", "noOfEntries": "MULTIPLE or DOUBLE or SINGLE",
  "portOfArrival": "", "portOfExit": "", "placesToVisit": "",
  "prevStayAddr1": "", "prevStayAddr2": "", "prevStayAddr3": "", "prevVisitCities": "",
  "prevVisaNo": "", "prevVisaType": "", "prevVisaPlace": "", "prevVisaIssueDate": "",
  "visaRefused": "", "countriesVisited10Yrs": "",
  "refIndiaName": "", "refIndiaAddr1": "", "refIndiaAddr2": "", "refIndiaState": "", "refIndiaDistrict": "", "refIndiaPhone": "",
  "refHomeName": "", "refHomeAddr1": "", "refHomeAddr2": "", "refHomePhone": ""
}`;
    return callGeminiJson(prompt, 'application/pdf', base64Pdf, apiKey);
  }

  async function callGeminiJson(prompt, mimeType, base64Data, apiKey) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64Data } }
          ]
        }],
        generationConfig: { temperature: 0.05 }
      })
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini API Error (${res.status}): ${errText.slice(0, 140)}`);
    }
    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Could not parse AI JSON response');
    const parsed = JSON.parse(jsonMatch[0]);
    let count = 0;
    for (const k of Object.keys(parsed)) {
      if (parsed[k] !== undefined && parsed[k] !== null && String(parsed[k]).trim() !== '') count++;
    }
    return { fields: parsed, extractedCount: count };
  }

  global.PassportTools = {
    resizeApplicantPhoto,
    preparePassportImage,
    extractPassportWithGemini,
    extractBgdPdfWithGemini
  };
})(typeof window !== 'undefined' ? window : globalThis);
