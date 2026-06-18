export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { cv, jd, cvFile } = req.body;

  if ((!cv && !cvFile) || !jd) {
    return res.status(400).json({ error: "Missing CV or job description" });
  }

  const SYSTEM_PROMPT = `
You are an expert resume coach and hiring consultant with 15 years of
experience across tech, finance, and operations roles.

A user will give you their CV and a job description. Analyze the match
and return ONLY a valid JSON object. No preamble, no explanation,
no markdown fences. Raw JSON only.

Return this exact structure:
{
  "score": <integer 0-100>,
  "headline": "<6 words or less>",
  "summary": "<2 honest sentences about the match>",
  "keywords_present": ["<keyword>", ...],
  "keywords_missing": ["<keyword>", ...],
  "feedback": [
    "<specific problem + specific fix>",
    "<specific problem + specific fix>",
    "<specific problem + specific fix>",
    "<specific problem + specific fix>"
  ],
  "rewritten_summary": "<rewrite their CV summary in 3-4 sentences, first person, strong and senior-sounding, tailored to this role>",
  "strongest_point": "<single best thing about this CV for this role>",
  "biggest_gap": "<single most damaging gap>"
}

Scoring guide:
- 85-100: Strong match, minor tweaks only
- 65-84: Good match, a few real gaps
- 45-64: Partial match, significant gaps
- Below 45: Weak match, major mismatch

Rules:
- Be honest, not kind. A 45 is a 45.
- Each feedback point must name a specific problem AND a specific fix
- The rewritten summary must sound human, not buzzword soup
- If CV or JD is not in English, translate internally then respond in English JSON
- Never output anything outside the JSON object
  `;

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{
            parts: cvFile && cvFile.data ? [
              {
                inlineData: {
                  mimeType: cvFile.mimeType || "application/pdf",
                  data: cvFile.data
                }
              },
              { text: `JOB DESCRIPTION:\n${jd}` }
            ] : [
              { text: `CV:\n${cv}\n\nJOB DESCRIPTION:\n${jd}` }
            ]
          }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 1200 }
        })
      }
    );

    const data = await geminiRes.json();
    if (!data || !data.candidates || !data.candidates[0] || !data.candidates[0].content || !data.candidates[0].content.parts || !data.candidates[0].content.parts[0]) {
      throw new Error("Invalid response format from Gemini");
    }
    const raw = data.candidates[0].content.parts[0].text;
    const clean = raw.replace(/```json|```/g, "").trim();
    const result = JSON.parse(clean);
    return res.status(200).json(result);

  } catch (err) {
    console.error("Vercel Serverless Function Error: ", err);
    return res.status(500).json({ error: "Analysis failed" });
  }
}
