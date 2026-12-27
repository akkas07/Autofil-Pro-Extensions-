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

  async function extractPassportWithGemini(base64Image, mimeType, apiKey) {
    if (!apiKey) throw new Error('NO_API_KEY');
    const prompt = `You are an expert OCR extractor for Bangladesh e-Passports / MRP Passports used in Indian Visa applications.
Important rules for Bangladesh Passports:
- "Personal No." is the National ID ("nationalId").
- "Place of Birth" (e.g. MOULVIBAZAR, SUNAMGANJ, DHAKA) is "birthPlace".
- "Issuing Authority" (e.g. DIP/DHAKA) -> strip "DIP/" and set "passportIssuePlace" to the city name (e.g. "DHAKA").
- Convert all dates (e.g. "09 AUG 1978", "21 JAN 2024") into strict "DD/MM/YYYY" format.
Extract every visible field and return ONLY a valid JSON object (no markdown) with these exact keys (use "" if not visible):
{
  "surname": "", "givenName": "", "gender": "MALE or FEMALE", "dob": "DD/MM/YYYY",
  "birthPlace": "", "birthCountry": "BANGLADESH", "nationality": "BANGLADESH", "nationalId": "",
  "passportNumber": "", "passportIssuePlace": "", "passportIssueDate": "DD/MM/YYYY", "passportExpiryDate": "DD/MM/YYYY",
  "fatherName": "", "motherName": "", "spouseName": "",
  "presentHouse": "", "presentCity": "", "presentDistrict": "", "presentPostal": "", "presentMobile": "",
  "permHouse": "", "permCity": "", "permState": ""
}`;
    return callGeminiJson(prompt, mimeType, base64Image, apiKey);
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
