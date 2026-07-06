/**
 * Scaler AI Builder - Build & Prep
 * Backend: WhatsApp (Twilio), AI (Gemini + Groq fallback), grounded content,
 * PDF engine (HTML -> Doc -> PDF), Deepgram audio, Sheets ops log + BDA directory.
 * House rule: no em dashes or en dashes anywhere in any output.
 */

// ==================== CONFIG ====================
function getProp(key) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  if (!v) throw new Error('Missing Script Property: ' + key);
  return v;
}

// Strips em dashes and en dashes from ALL AI output. House rule.
function sanitizeDashes_(s) {
  return String(s || '').replace(/\u2014/g, '-').replace(/\u2013/g, '-');
}

// ==================== WEB APP ENTRY ====================
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Scaler AI Builder')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ==================== WHATSAPP (Twilio) ====================
function sendWhatsApp(to, body, mediaUrl) {
  var sid = getProp('TWILIO_SID');
  var token = getProp('TWILIO_TOKEN');
  var from = getProp('TWILIO_WHATSAPP_FROM');
  var payload = { From: from, To: 'whatsapp:' + normalizePhone_(to), Body: body };
  if (mediaUrl) payload.MediaUrl = mediaUrl;
  var res = UrlFetchApp.fetch(
    'https://api.twilio.com/2010-04-01/Accounts/' + sid + '/Messages.json',
    { method: 'post', payload: payload,
      headers: { Authorization: 'Basic ' + Utilities.base64Encode(sid + ':' + token) },
      muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('Twilio error ' + res.getResponseCode() + ': ' + res.getContentText());
  return JSON.parse(res.getContentText());
}

function normalizePhone_(raw) {
  var p = String(raw).replace(/[^\d+]/g, '');
  if (p.charAt(0) !== '+') p = '+' + p;
  return p;
}

// ==================== GROUNDING ====================
var SCALER_FACTS =
'VERIFIED SCALER FACTS (sources: scaler.com and official Scaler brochures, July 2026). Use ONLY these facts about Scaler. Anything not listed: the honest answer is the team will confirm and get back.\n' +
'\n' +
'== ONLINE PROGRAMS ==\n' +
'1. Modern Software & AI Engineering (Scaler Academy): 12 months. DSA, system design, full stack, AI engineering. AI built into every module. Live sessions, lifetime access to recordings, continuous curriculum updates free. In-house coding platform and AI mock interviews. Approx Rs 3.5L.\n' +
'2. Advanced AI & ML with Agentic AI: 12-15 months, Rs 3.99L. Python to Agentic AI: ML, deep learning, GenAI, LLMs, RAG pipelines, AI agents, fine-tuning, production deployment. 50+ assignments, production-deployed capstones. NSDC certification. No-ML on-ramp: 1 month Python + 2 months hands-on GenAI first.\n' +
'3. Data Science & ML: ~12 months. Excel, SQL, Python, statistics through ML and deep learning.\n' +
'4. DevOps & Cloud: ~9 months.\n' +
'5. IIT Roorkee AI Engineering Course: Rs 76,699 incl. taxes, 3 months, IIT Roorkee CEC certification. ML, DL, GenAI, LLMs, RAG, Agentic AI. Projects: RAG-powered support bot, fine-tuned domain model. EMI from Rs 8,303/month.\n' +
'\n' +
'== ON-CAMPUS ==\n' +
'- Scaler School of Technology: 4-year on-campus UG CS program, Bengaluru.\n' +
'- Scaler School of Business: 18-month PGP-MT (MBA-equivalent), Bengaluru. Live company projects (Mokobara APAC, FabInvest). Mentors include Rajan Anandan (ex-VP SEA Google), Saurabh Jain (CEO Stable Money), Bhavin Turakhia (CEO Zeta). Recruiters include Google, Amazon, Microsoft, Adobe, Flipkart, Goldman Sachs, 1200+ companies.\n' +
'\n' +
'== OUTCOMES (KPMG-Scaler commissioned report) ==\n' +
'- Mean post-course salary Rs 21.6 LPA; median Rs 17.5 LPA.\n' +
'- 93.5% placement rate among eligible learners. NOT a guarantee.\n' +
'- Senior ML engineers averaged ~150% hike post-upskilling.\n' +
'\n' +
'== INSTRUCTORS & MENTORSHIP ==\n' +
'- Live classes by industry instructors, including builders of products like Facebook Messenger and Uber.\n' +
'- 1:1 mentorship from practitioners at Google, Microsoft, Amazon.\n' +
'- 1,00,000+ alumni; 600+ employer partners; mock interviews; resume and LinkedIn support.\n' +
'\n' +
'== FINANCING ==\n' +
'- EMI 6-36 months. Down payment Rs 20,000. Merit scholarships up to Rs 25,000. 14-day refund policy. Optional pause up to 3 months.\n' +
'\n' +
'== HARD LIMITS ==\n' +
'- NO placement guarantee, ever.\n' +
'- Entrance test gates admission; frame it as a fit-check, free to attempt, prep support available.\n' +
'- Never invent module names, instructor names, alumni stories or statistics.';

// ==================== AI LAYER ====================
function callAI(systemPrompt, userPrompt) {
  var out;
  try { out = callGemini_(systemPrompt, userPrompt); }
  catch (e) { Logger.log('Gemini failed, using Groq: ' + e.message); out = callGroq_(systemPrompt, userPrompt); }
  return sanitizeDashes_(out);
}

function callGemini_(systemPrompt, userPrompt) {
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + getProp('GEMINI_KEY');
  var res = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json',
    payload: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.8, maxOutputTokens: 8192 }
    }),
    muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('Gemini ' + res.getResponseCode() + ': ' + res.getContentText());
  var d = JSON.parse(res.getContentText());
  var t = d.candidates && d.candidates[0] && d.candidates[0].content &&
          d.candidates[0].content.parts && d.candidates[0].content.parts[0] &&
          d.candidates[0].content.parts[0].text;
  if (!t) throw new Error('Gemini empty response');
  return t;
}

function callGroq_(systemPrompt, userPrompt) {
  var res = UrlFetchApp.fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + getProp('GROQ_KEY') },
    payload: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
      temperature: 0.8, max_tokens: 8000
    }),
    muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('Groq ' + res.getResponseCode() + ': ' + res.getContentText());
  return JSON.parse(res.getContentText()).choices[0].message.content;
}

function parseAiJson_(text) {
  var clean = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  var s = clean.indexOf('{'), e = clean.lastIndexOf('}');
  if (s === -1 || e === -1) throw new Error('AI did not return JSON');
  return JSON.parse(clean.substring(s, e + 1));
}

// ==================== 1) PRE-SALES NUDGE ====================
function generateNudge(leadProfile, bda) {
  var bdaContext = bda && bda.name
    ? 'You are texting ' + bda.name + ' (use their first name once, naturally).' +
      (bda.notes ? ' Their style notes: ' + bda.notes + '.' : '')
    : 'You do not know the BDA name. Do NOT invent one and NEVER write a placeholder like [BDA Name] or [Name]. Just start with the brief itself.';

  var system =
'You are a senior teammate on the Scaler sales floor pinging a BDA on WhatsApp 2 minutes before their call. ' + bdaContext + '\n\n' +
SCALER_FACTS + '\n\n' +
'VOICE RULES - these matter more than anything:\n' +
'- Write EXACTLY like a sharp colleague texts: contractions, short punchy lines, natural rhythm. Think "quick one before you dial" not "briefing document".\n' +
'- BANNED: section headers in caps, asterisk-bold labels like *WHO* or *ANGLES*, numbered lists with bold lead-ins, the words "persona" and "leverage", any placeholder in square brackets, em dashes, en dashes. Use commas or plain hyphens only.\n' +
'- Allowed structure: short paragraphs separated by blank lines. You may use 2-4 plain dashes (-) for quick points. Max 2 emojis total, only if natural.\n' +
'- Under 170 words.\n' +
'- Weave in naturally: who this person is in one breath, what is really driving them, 2-3 things that will land in the conversation (each tied to something specific about THIS lead), what pushback to expect and the one-liner for it, and a suggested opening line in quotes that sounds human.\n' +
'- Mark guesses honestly and casually: "my guess:", "not sure but", "no info on".\n' +
'- Scaler claims only from the verified facts. Missing a fact? The move is: tell them you will confirm and circle back.\n' +
'- Never promise placement. 93.5% is "among eligible learners", say it that way.';
  return callAI(system, 'The lead:\n' + leadProfile + '\n\nWrite the WhatsApp message to the BDA now.');
}

// ==================== 2) POST-CALL PDF ====================
function generatePdfContent(leadProfile, transcript) {
  var system =
'You write hyper-personalised post-call PDF content for a Scaler lead, plus a short WhatsApp covering note. Goal: enough genuine trust that this specific person books the entrance test.\n\n' +
SCALER_FACTS + '\n\n' +
'RULES:\n' +
'- Find the lead OPEN questions in the transcript (the ones the BDA dodged or answered thinly). Answer each specifically with evidence from verified facts only.\n' +
'- Write to the person, in second person, using their name and their own words from the call. Warm, direct, zero marketing-speak.\n' +
'- Never use em dashes or en dashes anywhere. Commas or plain hyphens only.\n' +
'- Unanswerable from verified facts? Say plainly the team will confirm within 24 hours. Never fabricate.\n' +
'- Never promise placement.\n' +
'- Structure and tone must fit the person: ROI math for a salary-driven engineer, peer-calibre and technical depth for a senior engineer, reassurance plus family framing for a nervous fresher. Two different leads PDFs must read nothing alike.\n' +
'- The covering_message must sound like the BDA personally texting after the call: casual, references one real moment from the call, under 50 words, no placeholders, no "Dear".\n' +
'- Pick accent from: #0B6E4F, #1D4ED8, #B45309, #7C3AED, whichever fits the person.\n\n' +
'Respond ONLY with valid JSON, no markdown:\n' +
'{\n' +
' "lead_name": "", "headline": "personal, addressed to the lead", "sub_headline": "",\n' +
' "intro": "2-3 sentences referencing their actual call",\n' +
' "questions": [ { "q": "their question in their words", "a": "specific grounded answer, 3-5 sentences" } ],\n' +
' "roadmap_title": "", "roadmap": [ { "milestone": "", "detail": "tied to their background" } ],\n' +
' "why_scaler": [ "3-4 bullets framed for THIS lead only" ],\n' +
' "next_step": "entrance test as natural next step, low pressure",\n' +
' "covering_message": "", "accent": "#0B6E4F"\n' +
'}';
  return parseAiJson_(callAI(system, 'LEAD PROFILE:\n' + leadProfile + '\n\nCALL TRANSCRIPT:\n' + transcript + '\n\nGenerate the JSON.'));
}

function buildPdfHtml_(c) {
  var accent = c.accent || '#0B6E4F';
  function esc(s) { return sanitizeDashes_(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  var qHtml = (c.questions || []).map(function(x) {
    return '<table width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0;"><tr>' +
      '<td style="border-left:5px solid ' + accent + '; padding:10px 14px; background:#F4F6F5;">' +
      '<p style="margin:0; font-size:13pt; color:' + accent + ';"><b>' + esc(x.q) + '</b></p>' +
      '<p style="margin:6px 0 0 0; font-size:11pt; color:#222;">' + esc(x.a) + '</p></td></tr></table>';
  }).join('');
  var rHtml = (c.roadmap || []).map(function(x, i) {
    return '<p style="margin:8px 0; font-size:11pt;"><span style="color:' + accent + '; font-weight:bold;">' +
      (i + 1) + '. ' + esc(x.milestone) + '</span> - ' + esc(x.detail) + '</p>';
  }).join('');
  var wHtml = (c.why_scaler || []).map(function(x) {
    return '<p style="margin:6px 0; font-size:11pt;">&#10003;&nbsp; ' + esc(x) + '</p>';
  }).join('');
  return '<html><body style="font-family: Georgia, serif; color:#1a1a1a; margin:0;">' +
    '<table width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:' + accent + '; padding:26px 30px;">' +
    '<p style="margin:0; color:#ffffff; font-size:10pt; letter-spacing:2px;">SCALER &nbsp;|&nbsp; PREPARED FOR ' + esc(c.lead_name).toUpperCase() + '</p>' +
    '<p style="margin:10px 0 0 0; color:#ffffff; font-size:22pt; font-weight:bold;">' + esc(c.headline) + '</p>' +
    '<p style="margin:6px 0 0 0; color:#e8f5ee; font-size:12pt;">' + esc(c.sub_headline) + '</p></td></tr></table>' +
    '<div style="padding:22px 30px;">' +
    '<p style="font-size:11.5pt;">' + esc(c.intro) + '</p>' +
    '<p style="font-size:15pt; color:' + accent + '; margin-top:22px;"><b>Your questions, answered</b></p>' + qHtml +
    '<p style="font-size:15pt; color:' + accent + '; margin-top:22px;"><b>' + esc(c.roadmap_title) + '</b></p>' + rHtml +
    '<p style="font-size:15pt; color:' + accent + '; margin-top:22px;"><b>Why Scaler, for you specifically</b></p>' + wHtml +
    '<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr><td style="background:#F4F6F5; border:1px solid ' + accent + '; padding:14px 18px;">' +
    '<p style="margin:0; font-size:12pt; color:' + accent + ';"><b>Your next step</b></p>' +
    '<p style="margin:6px 0 0 0; font-size:11pt;">' + esc(c.next_step) + '</p></td></tr></table>' +
    '<p style="font-size:9pt; color:#777; margin-top:26px;">Prepared personally after our call. Numbers cited are from the KPMG-Scaler commissioned outcomes report and scaler.com. Anything we could not verify, we have said so honestly.</p>' +
    '</div></body></html>';
}

function createPdf_(html, fileName) {
  var blob = Utilities.newBlob(html, 'text/html', fileName + '.html');
  var docFile = Drive.Files.create({ name: fileName, mimeType: 'application/vnd.google-apps.document' }, blob);
  var pdfBlob = DriveApp.getFileById(docFile.id).getAs('application/pdf').setName(fileName + '.pdf');
  var pdfFile = DriveApp.createFile(pdfBlob);
  pdfFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  DriveApp.getFileById(docFile.id).setTrashed(true);
  return {
    fileId: pdfFile.getId(),
    viewUrl: 'https://drive.google.com/file/d/' + pdfFile.getId() + '/view',
    mediaUrl: 'https://drive.google.com/uc?export=download&id=' + pdfFile.getId()
  };
}

// ==================== 3) AUDIO (Deepgram) ====================
function transcribeAudio(base64Audio, mimeType) {
  var bytes = Utilities.base64Decode(base64Audio);
  var res = UrlFetchApp.fetch('https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&punctuate=true&diarize=true', {
    method: 'post', contentType: mimeType || 'audio/mpeg',
    headers: { Authorization: 'Token ' + getProp('DEEPGRAM_KEY') },
    payload: bytes, muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('Deepgram ' + res.getResponseCode() + ': ' + res.getContentText());
  var d = JSON.parse(res.getContentText());
  var alt = d.results && d.results.channels && d.results.channels[0] &&
            d.results.channels[0].alternatives && d.results.channels[0].alternatives[0];
  if (!alt || !alt.transcript) throw new Error('Deepgram returned no transcript');
  return alt.transcript;
}

// ==================== SHEETS: OPS LOG + BDA DIRECTORY ====================
function getOpsSheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('OPS_SHEET_ID');
  var ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('Scaler AI Builder - Ops Log');
    props.setProperty('OPS_SHEET_ID', ss.getId());
    var first = true;
    [
      ['Leads',  ['Timestamp', 'Lead Name', 'Profile Summary', 'Input Mode', 'Status']],
      ['Nudges', ['Timestamp', 'Lead Name', 'BDA', 'Nudge Text', 'Sent To', 'Status']],
      ['PDFs',   ['Timestamp', 'Lead Name', 'PDF Link', 'Approval', 'Sent To', 'Status']],
      ['Events', ['Timestamp', 'Event', 'Details']]
    ].forEach(function(t) {
      var sh = first ? ss.getSheets()[0].setName(t[0]) : ss.insertSheet(t[0]);
      first = false;
      sh.appendRow(t[1]);
      sh.getRange(1, 1, 1, t[1].length).setFontWeight('bold').setBackground('#0B6E4F').setFontColor('#ffffff');
      sh.setFrozenRows(1);
    });
  }
  if (!ss.getSheetByName('BDAs')) {
    var b = ss.insertSheet('BDAs');
    b.appendRow(['Name', 'WhatsApp (with country code)', 'Style notes (optional)']);
    b.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#0B6E4F').setFontColor('#ffffff');
    b.setFrozenRows(1);
    b.appendRow(['Priya', '', 'Warm, likes Hindi-English mix, always names one specific thing about the lead']);
  }
  return ss;
}

function logToSheet(tab, row) {
  try { getOpsSheet_().getSheetByName(tab).appendRow([new Date()].concat(row)); }
  catch (e) { Logger.log('Sheet log failed (non-fatal): ' + e.message); }
}

function getBdas_() {
  var sh = getOpsSheet_().getSheetByName('BDAs');
  var vals = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    if (vals[i][0]) out.push({ name: String(vals[i][0]), phone: String(vals[i][1] || ''), notes: String(vals[i][2] || '') });
  }
  return out;
}

// ==================== SERVER API ====================
function apiSaveOnboarding(phone) {
  PropertiesService.getScriptProperties().setProperty('EVALUATOR_PHONE', normalizePhone_(phone));
  logToSheet('Events', ['onboarding', 'Evaluator phone saved']);
  return { ok: true, phone: normalizePhone_(phone) };
}

function apiGetOnboarding() {
  return {
    phone: PropertiesService.getScriptProperties().getProperty('EVALUATOR_PHONE') || '',
    bdas: getBdas_(),
    sheetUrl: getOpsSheet_().getUrl()
  };
}

function apiSendNudge(leadName, leadProfile, bdaName) {
  var bdas = getBdas_();
  var bda = null;
  for (var i = 0; i < bdas.length; i++) if (bdas[i].name === bdaName) bda = bdas[i];
  var phone = (bda && bda.phone) ? bda.phone : getProp('EVALUATOR_PHONE');
  var nudge = generateNudge(leadProfile, bda);
  sendWhatsApp(phone, nudge);
  logToSheet('Leads', [leadName, leadProfile.substring(0, 120), 'structured', 'nudge_sent']);
  logToSheet('Nudges', [leadName, bda ? bda.name : '-', nudge, phone, 'sent']);
  return { ok: true, nudge: nudge };
}

function apiGeneratePdf(leadName, leadProfile, transcript) {
  var content = generatePdfContent(leadProfile, transcript);
  var pdf = createPdf_(buildPdfHtml_(content), 'Scaler - ' + (content.lead_name || leadName));
  logToSheet('PDFs', [content.lead_name || leadName, pdf.viewUrl, 'pending_approval', '', 'preview_ready']);
  return { ok: true, leadName: content.lead_name || leadName,
    viewUrl: pdf.viewUrl, mediaUrl: pdf.mediaUrl,
    coveringMessage: sanitizeDashes_(content.covering_message || '') };
}

function apiTranscribe(base64Audio, mimeType) {
  var transcript = transcribeAudio(base64Audio, mimeType);
  logToSheet('Events', ['audio_transcribed', transcript.substring(0, 150)]);
  return { ok: true, transcript: transcript };
}

function apiApproveSend(leadName, mediaUrl, viewUrl, coveringMessage) {
  var phone = getProp('EVALUATOR_PHONE');
  sendWhatsApp(phone, sanitizeDashes_(coveringMessage), mediaUrl);
  logToSheet('PDFs', [leadName, viewUrl, 'APPROVED', phone, 'sent']);
  return { ok: true };
}

function apiSkip(leadName, viewUrl) {
  logToSheet('PDFs', [leadName, viewUrl, 'SKIPPED', '', 'not_sent']);
  return { ok: true };
}

// ==================== TESTS ====================
function testWhatsApp() {
  var myNumber = '+917052203560';
  Logger.log(sendWhatsApp(myNumber, 'Scaler AI Builder is wired up. Plumbing works.'));
}

function testPdf() {
  PropertiesService.getScriptProperties().setProperty('EVALUATOR_PHONE', '+917052203560');
  var r = apiGeneratePdf('Rohan Sharma',
    'Name: Rohan Sharma. Software Engineer at TCS, 4 YoE, banking clients. B.Tech CSE VIT Vellore 2020. AWS SA cert. Intent: product company, AI engineering roles. Current: 14 LPA.',
    'BDA: Rohan, what is bringing you to Scaler? Rohan: I have been at TCS 4 years, banking projects. I want a product company and I keep seeing AI engineering roles, wondering if I am too late. Rohan: Why should I pay 3.5L when Andrew Ng has the same stuff free on Coursera? BDA: Let me get back to you. Rohan: Realistically what salary jump does someone like me get? Going 14 LPA to 16 at another service company, the math does not work. BDA: We have data, I will share. Rohan: I want to build real LLM applications. RAG, agents, evals. Is your program on that or theoretical ML? BDA: We will cover everything.');
  Logger.log('PDF: ' + r.viewUrl);
  Logger.log(apiApproveSend(r.leadName, r.mediaUrl, r.viewUrl, r.coveringMessage));
}
