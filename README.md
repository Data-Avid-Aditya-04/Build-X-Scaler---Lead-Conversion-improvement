# Scaler AI Builder: Build and Prep

## What I built

A single Google Apps Script web app that covers both drop-off moments in the brief. Before the call, it generates a short WhatsApp briefing for the BDA, written like a teammate texting, with the lead's likely motivation, two or three talking angles tied to that specific person, expected pushback with one-line handles, and a suggested opener. After the call, it takes the lead's profile plus either a pasted transcript or an uploaded call recording (transcribed via Deepgram), pulls out the questions the BDA dodged, and builds a branded 2 to 3 page PDF that answers each one using only verified facts I compiled from scaler.com and official Scaler brochures. Anything outside that fact base gets an honest "the team will confirm within 24 hours" instead of a made-up answer. Every lead-facing send passes an Approve, Edit, or Skip gate in the UI; nothing fires automatically. Content generation runs on Gemini with an automatic Groq fallback so a rate limit never breaks a demo. A Google Sheet doubles as the ops log and the BDA directory: every nudge, PDF, approval decision and event is a timestamped row, and BDAs with their numbers and style notes can be added straight into the sheet like a mini CRM.

## One failure I found

On audio input, my pipeline flattens the Deepgram output into plain text without speaker labels. On one test recording the extractor attributed a BDA line to the lead and the PDF answered a question the lead never asked. Transcript mode is unaffected. Fix: use per-speaker segments.

## Scale plan

At 100,000 leads a month, two things break first. Apps Script itself: quotas cap URL fetches and execution time per day, and the synchronous generate-then-send flow cannot queue or retry. I would move the pipeline to a proper backend with a job queue, keeping Sheets only as a reporting mirror. Second, WhatsApp economics and compliance: the Twilio sandbox becomes a registered WABA with approved templates, per-conversation pricing, and opt-in tracking, because at that volume deliverability and template rejections, not model quality, become the bottleneck. LLM cost stays manageable; the free-tier models get swapped for a paid tier with caching.
