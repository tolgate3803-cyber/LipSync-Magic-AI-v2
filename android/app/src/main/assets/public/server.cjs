var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_express = __toESM(require("express"), 1);
var import_path = __toESM(require("path"), 1);
var import_dotenv = __toESM(require("dotenv"), 1);
var import_vite = require("vite");
var import_genai = require("@google/genai");
var import_xlsx = __toESM(require("xlsx"), 1);
import_dotenv.default.config();
var app = (0, import_express.default)();
var PORT = 3e3;
app.use(import_express.default.json({ limit: "50mb" }));
app.use(import_express.default.urlencoded({ limit: "50mb", extended: true }));
var ai = new import_genai.GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build"
    }
  }
});
async function generateContentWithFallback(params) {
  const models = ["gemini-2.5-flash", "gemini-3.5-flash", "gemini-3.8-flash"];
  let lastError = null;
  for (const model of models) {
    try {
      console.log(`[Gemini] Attempting generateContent with model: ${model}`);
      const response = await ai.models.generateContent({
        ...params,
        model
      });
      console.log(`[Gemini] Success with model: ${model}`);
      return response;
    } catch (err) {
      console.warn(`[Gemini] Model ${model} failed:`, err.message || err);
      lastError = err;
    }
  }
  throw lastError;
}
function formatGeminiError(error) {
  const errMsg = error.message || String(error);
  if (errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED") || errMsg.includes("Quota exceeded") || errMsg.includes("quota")) {
    return "Google AI Studio API \uD638\uCD9C \uD55C\uB3C4 \uCD08\uACFC (RESOURCE_EXHAUSTED)\n\n\uD604\uC7AC \uC0AC\uC6A9 \uC911\uC778 AI Studio API\uC758 \uC77C\uC77C/\uBD84\uB2F9 \uC774\uBBF8\uC9C0 \uC0DD\uC131 \uBC0F \uD14D\uC2A4\uD2B8 \uBD84\uC11D \uD638\uCD9C \uD55C\uB3C4\uAC00 \uCD08\uACFC\uB418\uC5C8\uAC70\uB098, \uBB34\uB8CC \uACC4\uC815 \uC774\uBBF8\uC9C0 \uC0DD\uC131 \uC81C\uD55C(0\uD68C)\uC73C\uB85C \uC778\uD574 \uC791\uB3D9\uC774 \uBD88\uAC00\uB2A5\uD569\uB2C8\uB2E4.\n\n\u{1F4A1} \uD574\uACB0 \uBC29\uBC95:\n1. Google AI Studio (ai.google.dev) \uC124\uC815\uC5D0\uC11C '\uACB0\uC81C(Billing)'\uB97C \uD65C\uC131\uD654(\uC720\uB8CC \uD50C\uB79C \uC804\uD658 \uBC0F \uCE74\uB4DC \uB4F1\uB85D)\uD558\uBA74 \uC989\uC2DC \uC81C\uD55C \uC5C6\uC774 \uC774\uBBF8\uC9C0 \uC0DD\uC131 \uAE30\uB2A5\uC774 \uD65C\uC131\uD654\uB429\uB2C8\uB2E4.\n2. \uC7A0\uC2DC \uD6C4(\uC218 \uBD84 \uD6C4) \uB2E4\uC2DC \uC2E4\uD589\uD558\uC2DC\uAC70\uB098, \uB2E4\uB978 \uC2DC\uAC04\uB300\uC5D0 \uC774\uC6A9\uD574 \uC8FC\uC138\uC694.";
  }
  if (errMsg.includes("API_KEY_INVALID") || errMsg.includes("API key not valid") || errMsg.includes("API_KEY")) {
    return "API \uD0A4\uAC00 \uC62C\uBC14\uB974\uC9C0 \uC54A\uAC70\uB098 \uC124\uC815\uB418\uC9C0 \uC54A\uC558\uC2B5\uB2C8\uB2E4. \uD658\uACBD \uBCC0\uC218 GEMINI_API_KEY\uB97C \uD655\uC778\uD574 \uC8FC\uC138\uC694.";
  }
  try {
    if (errMsg.trim().startsWith("{")) {
      const parsed = JSON.parse(errMsg);
      if (parsed.error && parsed.error.message) {
        return parsed.error.message;
      }
    }
  } catch (e) {
  }
  return errMsg;
}
app.post("/api/analyze-building", async (req, res) => {
  try {
    const { base64Image } = req.body;
    if (!base64Image) {
      return res.status(400).json({ error: "Image data is required" });
    }
    let mimeType = "image/png";
    const mimeMatch = base64Image.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
    if (mimeMatch) {
      mimeType = mimeMatch[1];
    }
    const base64Data = base64Image.split(",")[1] || base64Image;
    const response = await generateContentWithFallback({
      contents: [
        {
          inlineData: {
            data: base64Data,
            mimeType
          }
        },
        {
          text: `You are an expert world-class architect and construction estimating AI. 
Look at this photo of a completed building/structure. 
Based on its design, shape, style, and visible features, imagine and plan its corresponding blueprints:
1. \uD3C9\uBA74\uB3C4 (Floor Plan) Spec/Details: Describe the imagined interior layouts, rooms, levels, pool decks, terraces, and dimensions.
2. \uC785\uBA74\uB3C4 (Elevation) Spec/Details: Describe the structural exterior materials, finishes, framing types, window models (e.g., Al curtain wall), and styling.
3. \uACC4\uD1B5\uB3C4 (Schematic/Utility) Spec/Details: Describe the utility systems (electrical, HVAC, water piping, pool circulation, safety sensors).
4. Default dimensions (estimated Width, Length, and Height of this structure in meters).

Return ONLY a JSON object matching this schema (with detailed, professional Korean text, and numeric meters):
{
  "floorPlan": "string (markdown-formatted, extremely detailed, beautiful Korean description of the floor plan)",
  "elevation": "string (markdown-formatted, extremely detailed, beautiful Korean description of the exterior/elevation finishes)",
  "schematic": "string (markdown-formatted, extremely detailed, beautiful Korean description of piping/HVAC/pool circulation schematics)",
  "defaultWidth": number,
  "defaultLength": number,
  "defaultHeight": number
}`
        }
      ],
      config: {
        responseMimeType: "application/json"
      }
    });
    const text = response.text || "{}";
    const cleanedJson = text.replace(/```json/g, "").replace(/```/g, "").trim();
    const result = JSON.parse(cleanedJson);
    res.json(result);
  } catch (error) {
    console.error("Building analysis API error:", error);
    res.status(500).json({ error: formatGeminiError(error) });
  }
});
app.post("/api/generate-quote", async (req, res) => {
  try {
    const { base64Image, floorPlan, elevation, schematic, width, length, height } = req.body;
    if (!base64Image) {
      return res.status(400).json({ error: "Image data is required" });
    }
    let mimeType = "image/png";
    const mimeMatch = base64Image.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
    if (mimeMatch) {
      mimeType = mimeMatch[1];
    }
    const base64Data = base64Image.split(",")[1] || base64Image;
    const area = width * length;
    const volume = area * height;
    const response = await generateContentWithFallback({
      contents: [
        {
          inlineData: {
            data: base64Data,
            mimeType
          }
        },
        {
          text: `You are an expert construction estimating AI. 
We have a building with the following imagined specifications:
- Floor Plan Spec: ${floorPlan}
- Elevation Spec: ${elevation}
- Schematic Spec: ${schematic}

The human user has customized the building dimensions as:
- \uAC00\uB85C (Width): ${width} meters
- \uC138\uB85C (Length/Depth): ${length} meters
- \uB192\uC774 (Height): ${height} meters
Calculated Floor Area: ${area} sqm, Building Volume: ${volume} cubic meters.

Calculate a realistic, detailed construction cost estimate (materials, framing, finishes, HVAC, pools, installation, and labor) based strictly on these customized dimensions!
For example, concrete structure volume, curtain-wall glass area, swimming pool capacity, electrical wiring runs, and HVAC capacity should scale proportionally with the width, length, and height.

Provide 5 to 8 of the most relevant, high-fidelity quote line items in Korean.
Return ONLY a JSON array of items without any wrapping markdown blocks (no \`\`\`json etc.). The response must be a valid parsable JSON array containing objects matching this schema:
[
  {
    "name": "\uD488\uBA85 (Korean, e.g. '\uACE8\uC870 \uACF5\uC0AC \uBC0F \uCF58\uD06C\uB9AC\uD2B8 \uD0C0\uC124', '\uC678\uBCBD \uC804\uBA74 \uAC15\uD654\uC720\uB9AC \uB9C8\uAC10')",
    "spec": "\uADDC\uACA9 \uBC0F \uC0C1\uC138 \uC0B0\uCD9C \uADFC\uAC70 (Korean, e.g. '\uAC00\uB85C x \uC138\uB85C x \uB192\uC774 \uBE44\uB840 \uC0B0\uCD9C, \uC57D 2,400\u33A5')",
    "quantity": number,
    "price": number
  }
]`
        }
      ],
      config: {
        responseMimeType: "application/json"
      }
    });
    const text = response.text || "[]";
    const cleanedJson = text.replace(/```json/g, "").replace(/```/g, "").trim();
    const result = JSON.parse(cleanedJson);
    res.json(result);
  } catch (error) {
    console.error("Quote generation API error:", error);
    res.status(500).json({ error: error.message || "Failed to generate quote" });
  }
});
app.post("/api/generate-text-quote", async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "\uC124\uACC4 \uBC0F \uACAC\uC801 \uC124\uBA85 \uD14D\uC2A4\uD2B8\uAC00 \uD544\uC694\uD569\uB2C8\uB2E4." });
    }
    const currentYear = (/* @__PURE__ */ new Date()).getFullYear();
    const response = await generateContentWithFallback({
      contents: [
        {
          text: `You are an expert construction estimator, quantity surveyor, and civil engineer specializing in South Korean Government Standard construction pricing systems (\uC815\uBD80\uACE0\uC2DC\uAC00 \uD45C\uC900\uD488\uC148 \uBC0F \uC870\uB2EC\uCCAD \uAC00\uACA9\uACE0\uC2DC).
The user wants to generate a detailed, professional-grade construction cost estimate based on this description: "${prompt}"

You MUST output a JSON object containing two main keys: "items" and "buildingInfo".
The "items" key must contain an array of objects representing detailed line items.
The "buildingInfo" key must contain an object representing the estimated basic building parameters based on the description.

Your JSON output MUST match this exact schema:
{
  "items": [
    {
      "category": "\uD1A0\uBAA9\uACF5\uC0AC" | "\uAE30\uCD08\uACF5\uC0AC" | "\uBC29\uC218\uACF5\uC0AC" | "\uCE78\uB9C9\uC774\uACF5\uC0AC" | "\uCC3D\uD638\uACF5\uC0AC" | "\uAE30\uACC4\uBC0F\uBC30\uAD00\uACF5\uC0AC" | "\uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC",
      "name": "\uD488\uBA85 \uBC0F \uC138\uBD80 \uD56D\uBAA9 (e.g., '\uACE0\uAC15\uB3C4 \uCCA0\uADFC SD400 D16', '\uB808\uBBF8\uCF58 25-24-150', '\uD615\uD2C0\uBAA9\uACF5 (\uACE0\uAE09\uAE30\uC220\uC790)', '\uBC29\uC218\uACF5 (\uC778\uB825\uD488\uC148)', '\uCCA0\uADFC \uCE78\uB9C9\uC774 \uBCBD\uCCB4', '\uACF5\uC870\uC124\uBE44 \uBC30\uAD00\uACF5\uC0AC', '\uC2DC\uC2A4\uD15C \uC54C\uB8E8\uBBF8\uB284 \uB2E8\uC5F4\uC774\uC911\uCC3D', '\uBC29\uD654\uBB38 \uD3EC\uD568 \uB3C4\uC5B4\uC124\uCE58')",
      "spec": "\uADDC\uACA9 \uBC0F \uC0B0\uCD9C \uADFC\uAC70 (e.g., '\uBB3C\uB7C9 45.5\uD1A4, \uC815\uBD80 \uD488\uC148 \uB300\uC785 \uC0B0\uCD9C', '2026\uB144 \uD45C\uC900\uD488\uC148 \uAE30\uC900', '2027\uB144 \uC815\uBD80\uACE0\uC2DC \uD488\uC148 \uBCC0\uB3D9 \uB2E8\uAC00 \uBC18\uC601 (+8.5% \uC778\uC0C1)')",
      "quantity": number,
      "price": number (the unit price of this item in Korean Won),
      "laborCost": number (the portion of the unit price that represents LABOR cost, used to calculate insurance and tool loss. If the item is purely material or machinery, laborCost is 0. Else, it must be the labor cost portion in Won)
    }
  ],
  "buildingInfo": {
    "buildingName": "string (A suitable representative name for the building, e.g., '\uB300\uBC15 \uD0C0\uC6CC' or '\uC131\uB3D9\uAD6C \uADFC\uB9B0\uC0C1\uAC00')",
    "buildingUsage": "string (e.g., '\uADFC\uB9B0\uC0DD\uD65C\uC2DC\uC124', '\uC8FC\uC0C1\uBCF5\uD569', '\uB2E8\uB3C5\uC8FC\uD0DD', '\uC624\uD53C\uC2A4\uD154')",
    "buildingStructure": "string (e.g., '\uCCA0\uADFC\uCF58\uD06C\uB9AC\uD2B8', '\uCCA0\uACE8\uC870', '\uBAA9\uAD6C\uC870')",
    "landArea": number (Land Area in sqm, estimated logically from description. If not clear, default to buildingArea * 2),
    "buildingArea": number (Building Area in sqm, e.g., if user specified 100\uD3C9, return 330. Else calculate logically),
    "floorsAbove": number (Integer, number of floors above ground. Default to 1),
    "floorsBelow": number (Integer, number of floors below ground. Default to 0),
    "buildingHeight": number (Float, estimated height of the building in meters. Typically floorsAbove * floorHeight),
    "floorHeight": number (Float, height of each floor in meters, e.g., 2.5 or 3.0),
    "waterLevel": number (Float, ground water level GL - meters, default 5.0),
    "excavationDepth": number (Float, excavation depth in meters, e.g., floorsBelow * floorHeight + 1.5, default 0 if no basement),
    "foundationThickness": number (Integer, foundation thickness in mm, default 1200),
    "roofType": "string (e.g., '\uC2A4\uD328\uB2C8\uC26C \uAE30\uC640 \uB9C8\uAC10', '\uD3C9\uC9C0\uBD95 \uC6B0\uB808\uD0C4 \uBC29\uC218', '\uC9D5\uD06C\uD310\uB12C \uB9C8\uAC10')",
    "roofArea": number (Float, roof area in sqm, typically buildingArea * 1.1)
  }
}

Additional Guidelines:
1. Divide the build strictly into these 7 processes/categories in "items":
   - "\uD1A0\uBAA9\uACF5\uC0AC" (\uD130\uD30C\uAE30, \uC0AC\uD1A0\uCC98\uB9AC, \uC794\uD1A0\uCC98\uB9AC \uB4F1)
   - "\uAE30\uCD08\uACF5\uC0AC" (\uC9C0\uD558 \uBC0F \uC9C0\uC0C1 \uAE30\uB465\uACE8\uC870 \uCCA0\uADFC \uCF58\uD06C\uB9AC\uD2B8 \uACF5\uC0AC. 1\uCE35 \uC62C\uB77C\uAC08 \uB54C\uB9C8\uB2E4 \uBC14\uB2E5\uCCA0\uADFC \uCF58\uD06C\uB9AC\uD2B8 \uD0C0\uC124 \uACFC\uC815 \uC0B0\uCD9C. \uB9CC\uC57D \uAE30\uCD08\uCE7C\uB7FC\uC744 H\uBE54\uC73C\uB85C \uC124\uACC4\uD558\uBA74 \uB530\uB85C \uBCF5\uC7A1\uD55C \uACE8\uC870\uACF5\uC0AC \uC5C6\uC774 \uAE30\uCD08\uBE54 \uBCF4\uAC15\uC73C\uB85C \uB300\uC785\uB41C\uB2E4\uB294 \uC5D4\uC9C0\uB2C8\uC5B4\uB9C1 \uD2B9\uC9D5 \uACE0\uB824!)
   - "\uBC29\uC218\uACF5\uC0AC" (\uCD5C\uC0C1\uCE35 \uC625\uC0C1 \uC2A4\uB77C\uBE0C \uBC0F \uAC01\uCE35 \uC625\uC0C1 \uC6B0\uB808\uD0C4 \uBC29\uC218 \uACF5\uC0AC \uD544\uC218 \uD3EC\uD568)
   - "\uCE78\uB9C9\uC774\uACF5\uC0AC" (\uAC74\uBB3C \uCE78\uB9C9\uC774\uACF5\uC0AC - \uCCA0\uADFC \uCF58\uD06C\uB9AC\uD2B8 \uBC0F \uAC00\uC124 \uD30C\uD2F0\uC158)
   - "\uCC3D\uD638\uACF5\uC0AC" (\uBC29\uD654\uBB38 \uD3EC\uD568 \uBC0F \uACE0\uC131\uB2A5 \uC774\uC911\uCC3D)
   - "\uAE30\uACC4\uBC0F\uBC30\uAD00\uACF5\uC0AC" (\uAE30\uACC4\uC2E4, \uACF5\uC870\uC2E4, \uB0C9\uAC01\uD0D1\uC5D0\uC11C \uB0C9\uC628\uC218 \uBC30\uAD00 \uBC0F \uC704\uC0DD\uBC30\uAD00\uACF5\uC0AC)
   - "\uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC" (\uAC01 \uD638\uC2E4 \uB9C8\uBB34\uB9AC \uB9C8\uAC10 \uBC0F \uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC)

2. Scale the quantities realistically based on the user's prompt (e.g., 100\uD3C9 \uBC14\uB2E5\uBA74\uC801, \uC9C0\uD558 2\uCE35, \uC9C0\uC0C1 10\uCE35 is a very large commercial/residential building, so the concrete, steel, labor, and machinery must scale appropriately to hundreds of tons of steel, thousands of m\xB3 of concrete, hundreds of worker man-days, etc.).
3. The current calendar year is ${currentYear}. If the current year is 2027 or later, you MUST scale all unit prices and laborCosts by an official construction cost index coefficient of 1.085 (8.5% increase per year from the 2026 baseline).
4. In the "spec" field, mention whether it is calculated using the "2026\uB144 \uD45C\uC900\uD488\uC148 \uAE30\uC900" or "2027\uB144 \uC815\uBD80\uACE0\uC2DC \uD488\uC148 \uBCC0\uB3D9 \uB2E8\uAC00 \uBC18\uC601 (+8.5% \uC778\uC0C1)" based on the year (${currentYear}).
5. Ensure the output is ONLY a raw valid JSON object, without any markdown block formatting (do not wrap with \`\`\`json or \`\`\`).
`
        }
      ],
      config: {
        responseMimeType: "application/json"
      }
    });
    const text = response.text || "{}";
    const cleanedJson = text.replace(/```json/g, "").replace(/```/g, "").trim();
    const result = JSON.parse(cleanedJson);
    res.json(result);
  } catch (error) {
    console.error("Text quote generation API error:", error);
    res.status(500).json({ error: error.message || "Failed to generate detailed quote from text" });
  }
});
app.post("/api/detect-mouth", async (req, res) => {
  try {
    const { base64Image } = req.body;
    if (!base64Image) {
      return res.status(400).json({ error: "Image data is required" });
    }
    let mimeType = "image/png";
    const mimeMatch = base64Image.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
    if (mimeMatch) {
      mimeType = mimeMatch[1];
    }
    const base64Data = base64Image.split(",")[1] || base64Image;
    const response = await generateContentWithFallback({
      contents: [
        {
          inlineData: {
            data: base64Data,
            mimeType
          }
        },
        {
          text: `Find the center of the person's mouth in this image. Also estimate the exact width and height of the mouth opening/lips area relative to the image size. Return ONLY a JSON object like {"x": number, "y": number, "width_percent": number, "height_percent": number} where values are percentages (0-100). Accuracy is critical for realistic lip sync.`
        }
      ],
      config: {
        responseMimeType: "application/json"
      }
    });
    const text = response.text || "{}";
    const cleanedJson = text.replace(/```json/g, "").replace(/```/g, "").trim();
    const result = JSON.parse(cleanedJson);
    res.json(result);
  } catch (error) {
    console.error("Mouth detection API error:", error);
    res.status(500).json({ error: error.message || "Failed to detect mouth" });
  }
});
app.post("/api/generate-voice", async (req, res) => {
  try {
    const { gender, voiceAge, narrationText } = req.body;
    if (!narrationText) {
      return res.status(400).json({ error: "Narration text is required" });
    }
    let voiceDescription = `Generate a clear, expressive ${gender} voice of a person in their ${voiceAge}s.`;
    if (gender === "male" && voiceAge === 40) {
      voiceDescription = `Generate a 40-year-old male voice with a soft, warm, and slightly breathy timbre. 
The tone should be stable and mid-high range, with a clean, organized phonation and a hint of nasal quality to convey deep emotion. 
Use subtle, silver-lining vibrato on long notes. 
Start calmly and whisper-like, then gradually increase dynamics and passion as the text progresses, capturing an atmospheric, emotional ballad-singer's sensitivity.`;
    } else if (gender === "female") {
      voiceDescription = `Generate a clear, expressive female voice of a person in their ${voiceAge}s with a warm and natural tone.`;
    }
    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-tts-preview",
      contents: [
        { parts: [{ text: `${voiceDescription} Read this text: ${narrationText}` }] }
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: gender === "male" ? "Charon" : "Kore" }
          }
        }
      }
    });
    const part = response.candidates?.[0]?.content?.parts?.[0];
    const base64Audio = part?.inlineData?.data;
    if (!base64Audio) {
      return res.status(500).json({ error: "No audio generated from Gemini" });
    }
    res.json({ base64Audio });
  } catch (error) {
    console.error("Voice generation API error:", error);
    res.status(500).json({ error: error.message || "Failed to generate voice" });
  }
});
app.post("/api/youtube/generate", async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "Topic prompt is required" });
    }
    console.log(`[YouTube Auto] Request received for topic: "${prompt}"`);
    const storyboardResponse = await generateContentWithFallback({
      contents: [
        {
          text: `You are an expert YouTube Shorts Automation Producer and Architectural Visualizer. 
Based on the user's request: "${prompt}", create a high-impact, viral YouTube Shorts automation script.
Since this is an architectural/construction automation platform, make sure the scenes focus on stunning premium architectural designs, exterior 3D renderings, and spatial planning.
Structure the video into 4 sequential logical scenes (each 4-6 seconds, total around 15-22 seconds, optimized for Shorts).

Return ONLY a JSON object matching this schema:
{
  "title": "A viral, highly clickable title in Korean with emojis",
  "description": "Engaging description in Korean with keywords, chapters, and emojis",
  "hashtags": ["list", "of", "relevant", "tags"],
  "scenes": [
    {
      "sceneNumber": 1,
      "visualKeyword": "3 to 4 English search terms representing a premium, striking aesthetic, e.g. 'luxury bedroom dawn morning' or 'minimalist gold concrete mansion'",
      "visualDescription": "A highly detailed, professional English text-to-image prompt to generate a stunning 9:16 vertical 3D exterior or interior rendering of this architectural scene, including specific materials, lighting, weather, and camera angle. Keep it descriptive, photorealistic, and under 250 characters.",
      "narration": "A crisp, engaging Korean narration script (approx. 20-35 characters, easily readable in 4-5 seconds)",
      "subtitles": "Short, punchy caption text in Korean that fits on one or two lines",
      "duration": 5
    }
  ]
}`
        }
      ],
      config: {
        responseMimeType: "application/json"
      }
    });
    const storyboardText = storyboardResponse.text || "{}";
    const cleanedJson = storyboardText.replace(/```json/g, "").replace(/```/g, "").trim();
    const project = JSON.parse(cleanedJson);
    const scenesWithAudio = await Promise.all(
      project.scenes.map(async (scene) => {
        let voiceBase64 = null;
        try {
          const ttsResponse = await ai.models.generateContent({
            model: "gemini-3.1-flash-tts-preview",
            contents: [
              { parts: [{ text: `Read with an engaging, clear tone: ${scene.narration}` }] }
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: "Zephyr" }
                }
              }
            }
          });
          voiceBase64 = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
        } catch (ttsErr) {
          console.error(`Failed to generate TTS for scene ${scene.sceneNumber}:`, ttsErr);
        }
        const imagePrompt = `A stunning, high-precision professional 3D architectural rendering or high-end cinematic shot for: ${scene.visualDescription || scene.visualKeyword}. Vertical 9:16 perspective, extremely photorealistic, masterfully styled, modern luxury architectural design, perfect ambient lighting, 8k resolution, crisp details.`;
        const imageUrl = await generateImageWithFallback(imagePrompt, "9:16", "rendering");
        return {
          ...scene,
          imageUrl,
          voiceBase64
        };
      })
    );
    project.scenes = scenesWithAudio;
    console.log(`[YouTube Auto] Successfully generated video project with 3D AI rendered scenes: "${project.title}"`);
    res.json(project);
  } catch (error) {
    console.error("YouTube Shorts generation error:", error);
    res.status(500).json({ error: error.message || "Failed to generate YouTube Shorts automation project" });
  }
});
app.post("/api/youtube/creator-optimize", async (req, res) => {
  try {
    const { sheetData, userCommand } = req.body;
    if (!sheetData || !userCommand) {
      return res.status(400).json({ error: "sheetData and userCommand are required" });
    }
    console.log(`[YouTube Creator] Received spreadsheet command: "${userCommand}"`);
    const geminiPrompt = `
      You are an expert YouTube Creator Data Analyst and Spreadsheet Automation Engineer.
      The user wants to run this command on their YouTube Creator data: "${userCommand}".

      Here is the current spreadsheet data representing their channel metrics:
      ${JSON.stringify(sheetData, null, 2)}

      Tasks:
      1. Interpret the user's natural language command (e.g., add columns, calculate averages, add rows, highlight cells, compute custom formulas).
      2. Produce an updated list of spreadsheet rows (sheetData). Keep the same format but apply the requested operations. If they request averages or sums, you can append a row with "id: 'avg'" or "id: 'total'". If they ask for new columns like ROI or valuation, calculate and add them to each row. Ensure numbers are computed accurately.
      3. Write a concise, highly professional explanation in Korean of the changes made and the channel performance insights. This explanation MUST be written as a manual/report in Korean, and MUST be strictly under 900 characters (\uD55C\uAE00 900\uC790 \uC774\uB0B4).

      Return ONLY a JSON object matching this schema:
      {
        "updatedSheetData": [...],
        "koreanExplanation": "..."
      }
    `;
    const response = await generateContentWithFallback({
      contents: [{ text: geminiPrompt }],
      config: { responseMimeType: "application/json" }
    });
    const text = response.text || "";
    const cleanText = text.replace(/```json/g, "").replace(/```/g, "").trim();
    const result = JSON.parse(cleanText);
    res.json(result);
  } catch (error) {
    console.error("YouTube Creator optimization error:", error);
    res.status(500).json({ error: error.message || "Failed to process spreadsheet automation" });
  }
});
app.post("/api/download-excel", (req, res) => {
  try {
    let payload = req.body;
    if (req.body.data) {
      try {
        payload = JSON.parse(req.body.data);
      } catch (e) {
        console.warn("Failed to parse stringified form data parameter, utilizing raw body.", e);
      }
    }
    const {
      estimateItems,
      softCostItems,
      estimateTitle,
      clientName,
      buildingWidth = 20,
      buildingLength = 15,
      buildingHeight = 8,
      selectedScope = "all",
      // 'all' | 'earthwork' | 'foundation' | 'roof' | 'interior' | 'mechanical' | 'plumbing'
      includeVAT = true,
      // Master inputs from request
      buildingName,
      buildingUsage = "\uC8FC\uC0C1\uBCF5\uD569",
      buildingStructure = "\uCCA0\uADFC\uCF58\uD06C\uB9AC\uD2B8",
      landArea: rawLandArea,
      buildingArea: rawBuildingArea,
      floorsAbove: rawFloorsAbove,
      floorsBelow: rawFloorsBelow,
      buildingHeightMaster: rawBuildingHeightMaster,
      floorHeight: rawFloorHeight,
      waterLevel: rawWaterLevel,
      excavationDepth: rawExcavationDepth,
      foundationThickness: rawFoundationThickness,
      roofType: rawRoofType,
      roofArea: rawRoofArea
    } = payload;
    const getColLetter = (colIdx) => {
      return String.fromCharCode(65 + colIdx);
    };
    const widthNum = parseFloat(buildingWidth) || 20;
    const lengthNum = parseFloat(buildingLength) || 15;
    const heightNum = parseFloat(buildingHeight) || 8;
    const floorsAbove = rawFloorsAbove !== void 0 && !isNaN(parseInt(rawFloorsAbove)) ? parseInt(rawFloorsAbove) : Math.max(1, Math.round(heightNum / 3));
    const floorsBelow = rawFloorsBelow !== void 0 && !isNaN(parseInt(rawFloorsBelow)) ? parseInt(rawFloorsBelow) : 1;
    const landArea = rawLandArea !== void 0 && !isNaN(parseInt(rawLandArea)) ? parseInt(rawLandArea) : Math.round(widthNum * lengthNum * 2.5);
    const buildingArea = rawBuildingArea !== void 0 && !isNaN(parseInt(rawBuildingArea)) ? parseInt(rawBuildingArea) : Math.round(widthNum * lengthNum);
    const totalFloorArea = buildingArea * (floorsAbove + floorsBelow);
    const roofArea = rawRoofArea !== void 0 && !isNaN(parseInt(rawRoofArea)) ? parseInt(rawRoofArea) : Math.round(buildingArea * 1.15);
    const bHeightMaster = rawBuildingHeightMaster !== void 0 && !isNaN(parseFloat(rawBuildingHeightMaster)) ? parseFloat(rawBuildingHeightMaster) : heightNum;
    const fHeight = rawFloorHeight !== void 0 && !isNaN(parseFloat(rawFloorHeight)) ? parseFloat(rawFloorHeight) : 2.5;
    const wLevel = rawWaterLevel !== void 0 && !isNaN(parseFloat(rawWaterLevel)) ? parseFloat(rawWaterLevel) : 5;
    const exDepth = rawExcavationDepth !== void 0 && !isNaN(parseFloat(rawExcavationDepth)) ? parseFloat(rawExcavationDepth) : 7;
    const fThickness = rawFoundationThickness !== void 0 && !isNaN(parseInt(rawFoundationThickness)) ? parseInt(rawFoundationThickness) : 1200;
    const rType = rawRoofType || "\uC2A4\uD328\uB2C8\uC26C \uAE30\uC640 \uB9C8\uAC10";
    const hasCustomItems = Array.isArray(estimateItems) && estimateItems.length > 0;
    const earthworkCustom = hasCustomItems ? estimateItems.filter((item) => item.category === "\uD1A0\uBAA9\uACF5\uC0AC") : [];
    const foundationCustom = hasCustomItems ? estimateItems.filter((item) => item.category === "\uAE30\uCD08\uACF5\uC0AC") : [];
    const waterproofingCustom = hasCustomItems ? estimateItems.filter((item) => item.category === "\uBC29\uC218\uACF5\uC0AC") : [];
    const partitioningCustom = hasCustomItems ? estimateItems.filter((item) => item.category === "\uCE78\uB9C9\uC774\uACF5\uC0AC") : [];
    const windowsCustom = hasCustomItems ? estimateItems.filter((item) => item.category === "\uCC3D\uD638\uACF5\uC0AC") : [];
    const mechanicalPlumbingCustom = hasCustomItems ? estimateItems.filter((item) => item.category === "\uAE30\uACC4\uBC0F\uBC30\uAD00\uACF5\uC0AC") : [];
    const interiorCustom = hasCustomItems ? estimateItems.filter((item) => item.category === "\uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC") : [];
    const earthworkItems = [
      { code: "A-01", unit: "\u33A5", qtyFormula: "('\uC785\uB825\uC815\uBCF4'!C11*1.3)*'\uC785\uB825\uC815\uBCF4'!C22", defaultQty: 240, desc: "\uD1A0\uBAA9 \uD130\uD30C\uAE30 \uBC0F \uAE30\uCD08 \uAD74\uCC29\uACF5\uC0AC" },
      { code: "A-02", unit: "\u33A5", qtyFormula: "(('\uC785\uB825\uC815\uBCF4'!C11*1.3)*'\uC785\uB825\uC815\uBCF4'!C22)*1.25", defaultQty: 300, desc: "\uC794\uD1A0 \uCC98\uB9AC \uBC0F \uC0AC\uD1A0" },
      { code: "A-03", unit: "\u33A5", qtyFormula: "(('\uC785\uB825\uC815\uBCF4'!C11*1.3)*'\uC785\uB825\uC815\uBCF4'!C22)*0.4", defaultQty: 96, desc: "\uB418\uBA54\uC6B0\uAE30 \uBC0F \uD759\uB9C9\uC774" }
    ];
    const foundationItems = [
      { code: "B-01", unit: "ton", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C11*0.05", defaultQty: 10, desc: "\uCCA0\uACE8 \uCEEC\uB7FC \uBC0F H\uBE54 \uBCF4\uAC15" },
      { code: "B-02", unit: "\u33A5", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C11*('\uC785\uB825\uC815\uBCF4'!C26/1000)*1.05", defaultQty: 120, desc: "\uC2DC\uBA58\uD2B8 \uBC0F \uB808\uBBF8\uCF58 \uD0C0\uC124" },
      { code: "B-03", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C11*1.8", defaultQty: 360, desc: "\uBAA9\uC7AC \uAC70\uD478\uC9D1 \uBC0F \uAC70\uD478\uC9D1 \uBAA9\uACF5" },
      { code: "B-04", unit: "ton", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C11*0.08", defaultQty: 15, desc: "\uACE0\uAC15\uB3C4 \uAD6C\uC870\uC6A9 \uCCA0\uADFC D16 \uAC00\uACF5\uBC30\uADFC" }
    ];
    const waterproofingItems = [
      { code: "C-01", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C30", defaultQty: 230, desc: "\uC2A4\uD328\uB2C8\uC26C \uC810\uD1A0 \uAE30\uC640" },
      { code: "C-02", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C30", defaultQty: 230, desc: "\uC9C0\uBD95 \uBC29\uC218 \uC2DC\uD2B8 \uBC0F \uD569\uD310" },
      { code: "C-03", unit: "\uC778", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C30*0.05", defaultQty: 12, desc: "\uC9C0\uBD95 \uAE30\uC640\uACF5 \uB178\uBB34 \uD22C\uC785" },
      { code: "C-04", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C11*1.1", defaultQty: 230, desc: "\uCD5C\uC0C1\uCE35 \uC625\uC0C1 \uC6B0\uB808\uD0C4 3\uD68C \uB3C4\uD3EC \uBC29\uC218" },
      { code: "C-05", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*0.3", defaultQty: 150, desc: "\uAC01 \uCE35 \uC2E4\uB0B4 \uC561\uCCB4 \uBC0F \uC2DC\uD2B8 \uBC29\uC218" }
    ];
    const partitioningItems = [
      { code: "D-01", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*1.8", defaultQty: 900, desc: "\uCCA0\uADFC \uCF58\uD06C\uB9AC\uD2B8 \uCE78\uB9C9\uC774 \uBCBD\uCCB4 \uC2DC\uACF5" },
      { code: "D-02", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*1.1", defaultQty: 550, desc: "\uACBD\uB7C9 \uCCA0\uACE8\uD2C0 \uBCBD\uCCB4 \uC870\uB9BD \uBC0F \uAC00\uC124" },
      { code: "D-03", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*0.4", defaultQty: 200, desc: "\uC870\uC801 \uC313\uAE30 \uBC0F \uB2E8\uC5F4 \uCDA9\uC9C4\uC7AC \uC0BD\uC785" }
    ];
    const windowsItems = [
      { code: "E-01", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*0.5", defaultQty: 180, desc: "\uC678\uBCBD \uCE58\uC7A5 \uC138\uB77C\uBBF9 \uC0AC\uC774\uB529 \uB9C8\uAC10" },
      { code: "E-02", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*0.4", defaultQty: 180, desc: "\uC678\uBCBD \uACE0\uB2E8\uC5F4 \uBCF5\uD569 \uD328\uB110 \uC2DC\uACF5" },
      { code: "E-03", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*0.6", defaultQty: 180, desc: "\uC678\uBCBD \uBE44\uACC4 \uC870\uB9BD \uBC0F \uC548\uC804\uB9DD \uC124\uCE58" },
      { code: "E-04", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*0.18", defaultQty: 180, desc: "\uC2DC\uC2A4\uD15C \uC54C\uB8E8\uBBF8\uB284 \uC774\uC911 \uB2E8\uC5F4 \uC720\uB9AC\uCC3D" },
      { code: "E-05", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*0.12", defaultQty: 120, desc: "\uAC15\uD654\uC720\uB9AC \uBC0F \uACE0\uC815 \uB2E8\uC5F4 \uCC3D\uD2C0" },
      { code: "E-06", unit: "\uC138\uD2B8", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C13*4", defaultQty: 40, desc: "\uD604\uAD00 \uB2E8\uC5F4 \uBC29\uD654 \uB3C4\uC5B4 \uC2DC\uACF5" }
    ];
    const mechanicalPlumbingItems = [
      { code: "F-01", unit: "\uB300", qtyFormula: "IF('\uC785\uB825\uC815\uBCF4'!C12>1000, 2, 1)", defaultQty: 1, desc: "\uAE30\uACC4\uC2E4 \uBC0F \uACF5\uC870\uC2E4 \uACF5\uC870\uAE30 AHU" },
      { code: "F-02", unit: "\uB300", qtyFormula: "1", defaultQty: 1, desc: "\uC625\uC0C1\uD615 \uB0C9\uAC01\uD0D1 cooling tower" },
      { code: "F-03", unit: "m", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*0.8", defaultQty: 400, desc: "\uACF5\uC870 \uB355\uD2B8 \uBC0F \uAE30\uACC4 \uD658\uAE30 \uBC30\uAD00" },
      { code: "F-04", unit: "m", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*1.2", defaultQty: 600, desc: "\uC218\uB3C4 \uACF5\uAE09\uC6A9 \uB3D9\uD30C\uC774\uD504 \uBC30\uAD00" },
      { code: "F-05", unit: "m", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*1.0", defaultQty: 400, desc: "\uBC30\uAD00 \uBCF4\uC628\uC7AC \uBC0F \uC18C\uC74C \uB9C8\uAC10" },
      { code: "F-06", unit: "\uC2DD", qtyFormula: "1", defaultQty: 1, desc: "\uBC38\uBE0C\uB958 \uBC0F \uC704\uC0DD \uC124\uBE44 \uC18C\uD488" }
    ];
    const interiorItems = [
      { code: "G-01", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*2.2", defaultQty: 1100, desc: "\uC11D\uACE0\uBCF4\uB4DC \uB4DC\uB77C\uC774\uC6D4 \uBC0F \uBCBD\uCCB4" },
      { code: "G-02", unit: "\u33A1", qtyFormula: "'\uC785\uB825\uC815\uBCF4'!C12*0.85", defaultQty: 425, desc: "\uB9C8\uB8E8 \uBC0F \uCE5C\uD658\uACBD \uBC14\uB2E5\uC7AC" },
      { code: "G-03", unit: "\uC2DD", qtyFormula: "1", defaultQty: 1, desc: "LED \uBBF8\uC801 \uC870\uBA85 \uBC0F \uC778\uD14C\uB9AC\uC5B4 \uB9C8\uAC10" }
    ];
    const softCostTotalRow = 5 + (Array.isArray(softCostItems) && softCostItems.length > 0 ? softCostItems.length : 5);
    const dashboardWorksheet = {};
    dashboardWorksheet["A1"] = { t: "s", v: "\uAC74\uCD95 \uACF5\uC0AC \uC885\uD569 \uC0B0\uCD9C \uB300\uC2DC\uBCF4\uB4DC" };
    dashboardWorksheet["A2"] = { t: "s", v: "\u203B \uBAA8\uB4E0 \uACF5\uC815\uC758 \uC0B0\uCD9C \uACB0\uACFC\uB97C \uD55C\uB208\uC5D0 \uD655\uC778\uD560 \uC218 \uC788\uB294 \uC790\uB3D9 \uC815\uC0B0\uC11C\uC785\uB2C8\uB2E4" };
    dashboardWorksheet["A4"] = { t: "s", v: "[ \uD504\uB85C\uC81D\uD2B8 \uAE30\uBCF8 \uC815\uBCF4 ]" };
    const projectHeaders = ["\uD56D\uBAA9", "\uB0B4\uC6A9", "\uD56D\uBAA9", "\uB0B4\uC6A9", "", "\uC0B0\uCD9C \uC9C0\uD45C", "\uAC12", "\uB2E8\uC704"];
    projectHeaders.forEach((h, colIdx) => {
      if (h) {
        dashboardWorksheet[getColLetter(colIdx) + "5"] = { t: "s", v: h };
      }
    });
    dashboardWorksheet["A6"] = { t: "s", v: "\uAC74\uBB3C\uBA85" };
    dashboardWorksheet["B6"] = { f: "'\uC785\uB825\uC815\uBCF4'!C5" };
    dashboardWorksheet["C6"] = { t: "s", v: "\uAC74\uBB3C\uC6A9\uB3C4" };
    dashboardWorksheet["D6"] = { f: "'\uC785\uB825\uC815\uBCF4'!C6" };
    dashboardWorksheet["F6"] = { t: "s", v: "\uAC74\uBB3C\uAC00\uB85C\uD3ED" };
    dashboardWorksheet["G6"] = { f: "'\uC785\uB825\uC815\uBCF4'!C15" };
    dashboardWorksheet["H6"] = { t: "s", v: "m" };
    dashboardWorksheet["A7"] = { t: "s", v: "\uAC74\uCD95\uAD6C\uC870" };
    dashboardWorksheet["B7"] = { f: "'\uC785\uB825\uC815\uBCF4'!C7" };
    dashboardWorksheet["C7"] = { t: "s", v: "\uC5F0\uBA74\uC801" };
    dashboardWorksheet["D7"] = { f: "'\uC785\uB825\uC815\uBCF4'!C12" };
    dashboardWorksheet["F7"] = { t: "s", v: "\uAC74\uBB3C\uC138\uB85C\uAE4A\uC774" };
    dashboardWorksheet["G7"] = { f: "'\uC785\uB825\uC815\uBCF4'!C16" };
    dashboardWorksheet["H7"] = { t: "s", v: "m" };
    dashboardWorksheet["A8"] = { t: "s", v: "\uC9C0\uC0C1\uCE35\uC218" };
    dashboardWorksheet["B8"] = { f: "'\uC785\uB825\uC815\uBCF4'!C13" };
    dashboardWorksheet["C8"] = { t: "s", v: "\uC9C0\uD558\uCE35\uC218" };
    dashboardWorksheet["D8"] = { f: "'\uC785\uB825\uC815\uBCF4'!C14" };
    dashboardWorksheet["F8"] = { t: "s", v: "\uAC74\uBB3C\uC804\uCCB4\uB192\uC774" };
    dashboardWorksheet["G8"] = { f: "'\uC785\uB825\uC815\uBCF4'!C17" };
    dashboardWorksheet["H8"] = { t: "s", v: "m" };
    dashboardWorksheet["A9"] = { t: "s", v: "\uACF5\uC0AC\uC9C0\uC5ED" };
    dashboardWorksheet["B9"] = { f: "'\uC785\uB825\uC815\uBCF4'!C32" };
    dashboardWorksheet["C9"] = { t: "s", v: "\uC0B0\uCD9C\uAE30\uC900\uC77C" };
    dashboardWorksheet["D9"] = { f: "'\uC785\uB825\uC815\uBCF4'!C33" };
    dashboardWorksheet["F9"] = { t: "s", v: "\uC9C0\uBD95 \uCD1D\uBA74\uC801" };
    dashboardWorksheet["G9"] = { f: "'\uC785\uB825\uC815\uBCF4'!C30" };
    dashboardWorksheet["H9"] = { t: "s", v: "\u33A1" };
    dashboardWorksheet["F10"] = { t: "s", v: "\uC2A4\uCE94\uD544\uD130 \uBC94\uC704" };
    dashboardWorksheet["G10"] = { t: "s", v: selectedScope === "all" ? "\uC804\uCCB4 \uACF5\uC815 (\uC885\uD569)" : selectedScope };
    dashboardWorksheet["H10"] = { t: "s", v: "\uD544\uD130\uB9C1\uC801\uC6A9" };
    dashboardWorksheet["A12"] = { t: "s", v: "[ \uACF5\uC815\uBCC4 \uACF5\uC0AC\uBE44 \uC694\uC57D ]" };
    const costHeaders = ["\uBC88\uD638", "\uACF5\uC815\uBA85", "\uC790\uC7AC\uBE44", "\uC7A5\uBE44\uBE44", "\uC778\uB825\uBE44", "\uC18C\uACC4", "\uBE44\uACE0"];
    costHeaders.forEach((h, colIdx) => {
      dashboardWorksheet[getColLetter(colIdx) + "13"] = { t: "s", v: h };
    });
    dashboardWorksheet["A14"] = { t: "n", v: 1 };
    dashboardWorksheet["B14"] = { t: "s", v: "1.\uD1A0\uBAA9\uACF5\uC0AC" };
    dashboardWorksheet["C14"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E5:E7, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!F5:F7)" };
    dashboardWorksheet["D14"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E5:E7, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!H5:H7)" };
    dashboardWorksheet["E14"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E5:E7, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!G5:G7)" };
    dashboardWorksheet["F14"] = { f: "C14+D14+E14" };
    dashboardWorksheet["G14"] = { t: "s", v: "\uD1A0\uBAA9\uACF5\uC0AC\uB3C4\uBA74 \uAE30\uBC18 \uD130\uD30C\uAE30 \uBC0F \uC0AC\uD1A0" };
    dashboardWorksheet["A15"] = { t: "n", v: 2 };
    dashboardWorksheet["B15"] = { t: "s", v: "2.\uAE30\uCD08\uACF5\uC0AC" };
    dashboardWorksheet["C15"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E8:E13, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!F8:F13)" };
    dashboardWorksheet["D15"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E8:E13, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!H8:H13)" };
    dashboardWorksheet["E15"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E8:E13, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!G8:G13)" };
    dashboardWorksheet["F15"] = { f: "C15+D15+E15" };
    dashboardWorksheet["G15"] = { t: "s", v: "\uC9C0\uD558\uCE35 \uBC0F \uC9C0\uC0C1\uCE35 \uAD6C\uC870 \uACE8\uC870 \uACF5\uC0AC" };
    dashboardWorksheet["A16"] = { t: "n", v: 3 };
    dashboardWorksheet["B16"] = { t: "s", v: "3.\uBC29\uC218\uACF5\uC0AC" };
    dashboardWorksheet["C16"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E14:E16, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!F14:F16)" };
    dashboardWorksheet["D16"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E14:E16, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!H14:H16)" };
    dashboardWorksheet["E16"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E14:E16, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!G14:G16)" };
    dashboardWorksheet["F16"] = { f: "C16+D16+E16" };
    dashboardWorksheet["G16"] = { t: "s", v: "\uAC01\uCE35 \uC2E4\uB0B4 \uBC29\uC218 \uBC0F \uCD5C\uC0C1\uCE35 \uC625\uC0C1 \uC6B0\uB808\uD0C4 \uBC29\uC218" };
    dashboardWorksheet["A17"] = { t: "n", v: 4 };
    dashboardWorksheet["B17"] = { t: "s", v: "4.\uCE78\uB9C9\uC774\uACF5\uC0AC" };
    dashboardWorksheet["C17"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E17:E19, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!F17:F19)" };
    dashboardWorksheet["D17"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E17:E19, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!H17:H19)" };
    dashboardWorksheet["E17"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E17:E19, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!G17:G19)" };
    dashboardWorksheet["F17"] = { f: "C17+D17+E17" };
    dashboardWorksheet["G17"] = { t: "s", v: "\uCCA0\uADFC \uCF58\uD06C\uB9AC\uD2B8 \uBC0F \uAC00\uC124 \uCE78\uB9C9\uC774 \uBCBD\uCCB4" };
    dashboardWorksheet["A18"] = { t: "n", v: 5 };
    dashboardWorksheet["B18"] = { t: "s", v: "5.\uCC3D\uD638\uACF5\uC0AC" };
    dashboardWorksheet["C18"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E20:E23, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!F20:F23)" };
    dashboardWorksheet["D18"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E20:E23, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!H20:H23)" };
    dashboardWorksheet["E18"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E20:E23, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!G20:G23)" };
    dashboardWorksheet["F18"] = { f: "C18+D18+E18" };
    dashboardWorksheet["G18"] = { t: "s", v: "\uC2DC\uC2A4\uD15C \uC774\uC911\uCC3D \uBC0F \uBC29\uD654\uBB38 \uC124\uCE58" };
    dashboardWorksheet["A19"] = { t: "n", v: 6 };
    dashboardWorksheet["B19"] = { t: "s", v: "6.\uAE30\uACC4\uBC0F\uBC30\uAD00\uACF5\uC0AC" };
    dashboardWorksheet["C19"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E24:E27, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!F24:F27)" };
    dashboardWorksheet["D19"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E24:E27, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!H24:H27)" };
    dashboardWorksheet["E19"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E24:E27, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!G24:G27)" };
    dashboardWorksheet["F19"] = { f: "C19+D19+E19" };
    dashboardWorksheet["G19"] = { t: "s", v: "\uACF5\uC870\uC2E4, \uAE30\uACC4\uC2E4, \uB0C9\uAC01\uD0D1 \uBC0F \uC704\uC0DD\uBC30\uAD00" };
    dashboardWorksheet["A20"] = { t: "n", v: 7 };
    dashboardWorksheet["B20"] = { t: "s", v: "7.\uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC" };
    dashboardWorksheet["C20"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E28:E30, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!F28:F30)" };
    dashboardWorksheet["D20"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E28:E30, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!H28:H30)" };
    dashboardWorksheet["E20"] = { f: "SUMPRODUCT('\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!E28:E30, '\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!G28:G30)" };
    dashboardWorksheet["F20"] = { f: "C20+D20+E20" };
    dashboardWorksheet["G20"] = { t: "s", v: "\uAC01 \uD638\uC2E4 \uB0B4\uBD80 \uC778\uD14C\uB9AC\uC5B4 \uBC0F \uBC14\uB2E5/\uC870\uBA85 \uB9C8\uAC10" };
    dashboardWorksheet["A21"] = { t: "s", v: "\uC18C\uACC4" };
    dashboardWorksheet["C21"] = { f: "SUM(C14:C20)" };
    dashboardWorksheet["D21"] = { f: "SUM(D14:D20)" };
    dashboardWorksheet["E21"] = { f: "SUM(E14:E20)" };
    dashboardWorksheet["F21"] = { f: "SUM(F14:F20)" };
    dashboardWorksheet["A24"] = { t: "s", v: "[ \uBE44\uBAA9\uBCC4 \uC9D1\uACC4 ]" };
    const breakHeaders = ["\uBE44\uBAA9", "\uAE08\uC561", "\uAD6C\uC131\uBE44(%)", "\uBE44\uACE0"];
    breakHeaders.forEach((h, colIdx) => {
      dashboardWorksheet[getColLetter(colIdx + 1) + "25"] = { t: "s", v: h };
    });
    dashboardWorksheet["B26"] = { t: "s", v: "\uC790\uC7AC\uBE44" };
    dashboardWorksheet["C26"] = { f: "C21" };
    dashboardWorksheet["D26"] = { f: "C26/$C$29*100" };
    dashboardWorksheet["E26"] = { t: "s", v: "\uC790\uC7AC \uC18C\uC694 \uBE44\uC6A9 \uC18C\uACC4" };
    dashboardWorksheet["B27"] = { t: "s", v: "\uC7A5\uBE44\uBE44" };
    dashboardWorksheet["C27"] = { f: "D21" };
    dashboardWorksheet["D27"] = { f: "C27/$C$29*100" };
    dashboardWorksheet["E27"] = { t: "s", v: "\uC911\uC7A5\uBE44 \uAC00\uB3D9 \uBE44\uC6A9 \uC18C\uACC4" };
    dashboardWorksheet["B28"] = { t: "s", v: "\uC778\uB825\uBE44" };
    dashboardWorksheet["C28"] = { f: "E21" };
    dashboardWorksheet["D28"] = { f: "C28/$C$29*100" };
    dashboardWorksheet["E28"] = { t: "s", v: "\uAE30\uB2A5\uACF5 \uBC0F \uC77C\uBC18 \uB178\uB3D9\uBE44" };
    dashboardWorksheet["B29"] = { t: "s", v: "\uD569\uACC4" };
    dashboardWorksheet["C29"] = { f: "SUM(C26:C28)" };
    dashboardWorksheet["D29"] = { f: "SUM(D26:D28)" };
    dashboardWorksheet["E29"] = { t: "s", v: "100.00%" };
    dashboardWorksheet["A31"] = { t: "s", v: "[ \uAC04\uC811\uBE44 \uBC0F \uCD5C\uC885 \uACF5\uC0AC\uBE44 ]" };
    const finalHeaders = ["\uD56D\uBAA9", "\uC694\uC728(%)", "\uAE08\uC561", "\uBE44\uACE0"];
    finalHeaders.forEach((h, colIdx) => {
      dashboardWorksheet[getColLetter(colIdx + 1) + "32"] = { t: "s", v: h };
    });
    dashboardWorksheet["B33"] = { t: "s", v: "\uC9C1\uC811\uACF5\uC0AC\uBE44" };
    dashboardWorksheet["D33"] = { f: "F21" };
    dashboardWorksheet["E33"] = { t: "s", v: "\uACF5\uC815\uBCC4 \uCD1D\uC9C1\uC811\uACF5\uC0AC\uBE44 \uD569\uACC4" };
    dashboardWorksheet["B34"] = { t: "s", v: "4\uB300\uBCF4\uD5D8\uB8CC (\uB178\uBB34\uBE44\uC758 8.5%)" };
    dashboardWorksheet["D34"] = { f: "'\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!I35" };
    dashboardWorksheet["E34"] = { t: "s", v: "\uB178\uBB34\uBE44\uC758 8.5% \uC790\uB3D9 \uBC18\uC601" };
    dashboardWorksheet["B35"] = { t: "s", v: "\uACF5\uAD6C\uC190\uB8CC (\uB178\uBB34\uBE44\uC758 3.0%)" };
    dashboardWorksheet["D35"] = { f: "'\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0'!I34" };
    dashboardWorksheet["E35"] = { t: "s", v: "\uC18C\uD615 \uC804\uB3D9 \uACF5\uAD6C \uAC10\uAC00\uC18C\uBAA8\uBE44" };
    dashboardWorksheet["B36"] = { t: "s", v: "\uC77C\uBC18\uAD00\uB9AC\uBE44" };
    dashboardWorksheet["C36"] = { t: "n", v: 5 };
    dashboardWorksheet["D36"] = { f: "D33*C36/100" };
    dashboardWorksheet["E36"] = { t: "s", v: "\uAC04\uC811 \uC6B4\uC601 \uBC0F \uC77C\uBC18 \uC6B4\uC601\uBE44" };
    dashboardWorksheet["B37"] = { t: "s", v: "\uC774\uC724" };
    dashboardWorksheet["C37"] = { t: "n", v: 10 };
    dashboardWorksheet["D37"] = { f: "(D33+D34+D35+D36)*C37/100" };
    dashboardWorksheet["E37"] = { t: "s", v: "\uC2DC\uACF5\uC0AC \uC801\uC815\uC774\uC724 \uBCF4\uC7A5" };
    dashboardWorksheet["B38"] = { t: "s", v: "\uBD80\uAC00\uAC00\uCE58\uC138 (VAT)" };
    dashboardWorksheet["C38"] = { t: "n", v: 10 };
    dashboardWorksheet["D38"] = { f: includeVAT ? "(D33+D34+D35+D36+D37)*C38/100" : "0" };
    dashboardWorksheet["E38"] = { t: "s", v: "\uBD80\uAC00\uAC00\uCE58\uC138 10% \uC790\uB3D9 \uBC18\uC601" };
    dashboardWorksheet["B39"] = { t: "s", v: "\u2460 \uC21C\uC218 \uACF5\uC0AC\uBE44 \uC608\uC815\uAE08\uC561" };
    dashboardWorksheet["D39"] = { f: "D33+D34+D35+D36+D37+D38" };
    dashboardWorksheet["E39"] = { t: "s", v: "\uCD5C\uC885 \uC0B0\uCD9C \uACF5\uC0AC\uBE44 \uCD1D\uD569" };
    dashboardWorksheet["B40"] = { t: "s", v: "\u2461 \uBD80\uB300\uBE44\uC6A9 \uBC0F \uC81C\uC138\uACF5\uACFC\uAE08 \uD569\uACC4" };
    dashboardWorksheet["D40"] = { f: `'8.\uBD80\uB300\uBE44\uC6A9 \uBC0F \uC81C\uC138\uACF5\uACFC\uAE08'!G${softCostTotalRow}` };
    dashboardWorksheet["E40"] = { t: "s", v: "\uC778\uD5C8\uAC00\uBE44, \uC124\uACC4/\uAC10\uB9AC\uBE44, \uC608\uBE44\uBE44 \uB4F1 \uBD80\uB300\uBE44\uC6A9" };
    dashboardWorksheet["B42"] = { t: "s", v: "\u{1F3E2} \uC885\uD569 \uCD1D \uC0AC\uC5C5 \uBE44\uC6A9 (\u2460 + \u2461)" };
    dashboardWorksheet["D42"] = { f: "D39+D40" };
    dashboardWorksheet["E42"] = { t: "s", v: "\uC21C\uC218\uACF5\uC0AC\uBE44 + \uBD80\uB300\uBE44\uC6A9 \uC885\uD569 \uD569\uACC4" };
    dashboardWorksheet["A44"] = { t: "s", v: "[ \uACF5\uC0AC \uAE30\uAC04 \uCD94\uC815 ]" };
    const schedHeaders = ["\uACF5\uC815", "\uC608\uC0C1\uC77C\uC218(\uC77C)", "\uBE44\uACE0"];
    schedHeaders.forEach((h, colIdx) => {
      dashboardWorksheet[getColLetter(colIdx + 1) + "45"] = { t: "s", v: h };
    });
    dashboardWorksheet["B46"] = { t: "s", v: "\uD1A0\uBAA9 \uBC0F \uAE30\uCD08\uACF5\uC0AC" };
    dashboardWorksheet["C46"] = { t: "n", v: selectedScope === "all" || selectedScope === "earthwork" || selectedScope === "foundation" ? 18 : 0 };
    dashboardWorksheet["D46"] = { t: "s", v: "\uAD74\uC0AD\uAE30 \uC6B4\uBC18 \uBC0F \uCF58\uD06C\uB9AC\uD2B8 \uC591\uC0DD \uD3EC\uD568" };
    dashboardWorksheet["B47"] = { t: "s", v: "\uC9C0\uBD95, \uC678\uBCBD \uBC0F \uCC3D\uD638\uB9C8\uAC10" };
    dashboardWorksheet["C47"] = { t: "n", v: selectedScope === "all" || selectedScope === "roof" || selectedScope === "exterior" || selectedScope === "windows" ? 25 : 0 };
    dashboardWorksheet["D47"] = { t: "s", v: "\uAE30\uC640 \uC62C\uB9AC\uAE30, \uC138\uB77C\uBBF9 \uC0AC\uC774\uB529 \uBC0F \uCC3D\uD638 \uAE00\uB808\uC774\uC9D5 \uB9C8\uAC10" };
    dashboardWorksheet["B48"] = { t: "s", v: "\uC778\uD14C\uB9AC\uC5B4 \uBC0F \uAE30\uACC4\uC124\uBE44" };
    dashboardWorksheet["C48"] = { t: "n", v: selectedScope === "all" || selectedScope === "interior" || selectedScope === "mechanical" || selectedScope === "plumbing" ? 35 : 0 };
    dashboardWorksheet["D48"] = { t: "s", v: "\uC2E4\uB0B4 \uBCF4\uB4DC \uC2DC\uACF5 \uBC0F \uBC30\uAD00 \uAE30\uACC4 \uC870\uC728" };
    dashboardWorksheet["B49"] = { t: "s", v: "\uCD1D \uACF5\uC0AC\uAE30\uAC04" };
    dashboardWorksheet["C49"] = { f: "SUM(C46:C48)" };
    dashboardWorksheet["D49"] = { t: "s", v: "\uAE30\uC0C1 \uC774\uBCC0 \uC5C6\uC744 \uC2DC \uC608\uC0C1 \uC21C\uC218 \uACF5\uAE30" };
    dashboardWorksheet["!ref"] = "A1:H50";
    dashboardWorksheet["!cols"] = [
      { wch: 15 },
      // A
      { wch: 25 },
      // B
      { wch: 15 },
      // C
      { wch: 18 },
      // D
      { wch: 8 },
      // E
      { wch: 18 },
      // F
      { wch: 18 },
      // G
      { wch: 8 }
      // H
    ];
    const inputWorksheet = {};
    inputWorksheet["A1"] = { t: "s", v: "\uC124\uACC4 \uAE30\uBCF8 \uC785\uB825 \uC815\uBCF4" };
    inputWorksheet["A2"] = { t: "s", v: "\u203B \uC218\uCE58(mm)\uB97C \uC9C1\uC811 \uAE30\uC785\uD558\uBA74 \uC885\uD569\uB300\uC2DC\uBCF4\uB4DC\uC640 \uACF5\uC815\uBCC4 \uC0B0\uCD9C\uC11C\uAC00 \uC5F0\uB3D9 \uBCC0\uACBD\uB429\uB2C8\uB2E4" };
    inputWorksheet["A4"] = { t: "s", v: "[1. \uD504\uB85C\uC81D\uD2B8 \uAC1C\uC694]" };
    const outlineHeaders = ["\uAD6C\uBD84", "\uC785\uB825 \uB370\uC774\uD130", "\uB2E8\uC704/\uBE44\uACE0"];
    outlineHeaders.forEach((h, colIdx) => {
      inputWorksheet[getColLetter(colIdx + 1) + "4"] = { t: "s", v: h };
    });
    inputWorksheet["B5"] = { t: "s", v: "\uAC74\uBB3C\uBA85" };
    inputWorksheet["C5"] = { t: "s", v: buildingName || (clientName ? `${clientName} \uBE4C\uB529` : "\uC624\uB85C\uB77C\uD06C\uB77C\uC6B4") };
    inputWorksheet["D5"] = { t: "s", v: "\uC9C0\uC815\uB41C \uAC74\uCD95 \uBA85\uCE6D" };
    inputWorksheet["B6"] = { t: "s", v: "\uAC74\uBB3C \uC6A9\uB3C4" };
    inputWorksheet["C6"] = { t: "s", v: buildingUsage };
    inputWorksheet["D6"] = { t: "s", v: "\uC8FC\uC0C1\uBCF5\uD569 / \uB2E8\uB3C5 / \uADFC\uB9B0\uC0DD\uD65C" };
    inputWorksheet["B7"] = { t: "s", v: "\uAC74\uCD95 \uAD6C\uC870" };
    inputWorksheet["C7"] = { t: "s", v: buildingStructure };
    inputWorksheet["D7"] = { t: "s", v: "RC / \uBAA9\uAD6C\uC870 / \uC2A4\uD2F8\uD558\uC6B0\uC2A4" };
    inputWorksheet["A9"] = { t: "s", v: "[2. \uAC74\uCD95\uBB3C \uC0C1\uC138 \uC81C\uC6D0]" };
    inputWorksheet["B10"] = { t: "s", v: "\uB300\uC9C0\uBA74\uC801" };
    inputWorksheet["C10"] = { t: "n", v: landArea };
    inputWorksheet["D10"] = { t: "s", v: "\u33A1" };
    inputWorksheet["B11"] = { t: "s", v: "\uAC74\uCD95\uBA74\uC801" };
    inputWorksheet["C11"] = { t: "n", v: buildingArea };
    inputWorksheet["D11"] = { t: "s", v: "\u33A1" };
    inputWorksheet["B12"] = { t: "s", v: "\uC5F0\uBA74\uC801" };
    inputWorksheet["C12"] = { t: "n", v: totalFloorArea, f: "C11*(C13+C14)" };
    inputWorksheet["D12"] = { t: "s", v: "\u33A1" };
    inputWorksheet["B13"] = { t: "s", v: "\uC9C0\uC0C1 \uCE35\uC218" };
    inputWorksheet["C13"] = { t: "n", v: floorsAbove };
    inputWorksheet["D13"] = { t: "s", v: "\uCE35" };
    inputWorksheet["B14"] = { t: "s", v: "\uC9C0\uD558 \uCE35\uC218" };
    inputWorksheet["C14"] = { t: "n", v: floorsBelow };
    inputWorksheet["D14"] = { t: "s", v: "\uCE35" };
    inputWorksheet["B15"] = { t: "s", v: "\uAC00\uB85C(Width) \uC81C\uC6D0" };
    inputWorksheet["C15"] = { t: "n", v: widthNum };
    inputWorksheet["D15"] = { t: "s", v: "m" };
    inputWorksheet["B16"] = { t: "s", v: "\uC138\uB85C(Length) \uC81C\uC6D0" };
    inputWorksheet["C16"] = { t: "n", v: lengthNum };
    inputWorksheet["D16"] = { t: "s", v: "m" };
    inputWorksheet["B17"] = { t: "s", v: "\uB192\uC774(Height) \uC81C\uC6D0" };
    inputWorksheet["C17"] = { t: "n", v: bHeightMaster };
    inputWorksheet["D17"] = { t: "s", v: "m" };
    inputWorksheet["A19"] = { t: "s", v: "[3. \uD1A0\uACF5 \uC870\uAC74]" };
    inputWorksheet["B20"] = { t: "s", v: "\uD1A0\uC9C8" };
    inputWorksheet["C20"] = { t: "s", v: "\uBCF4\uD1B5\uD1A0" };
    inputWorksheet["D20"] = { t: "s", v: "\uACBD\uC9C8\uD1A0 / \uC5F0\uC554 / \uBCF4\uD1B5\uD1A0" };
    inputWorksheet["B21"] = { t: "s", v: "\uC9C0\uD558\uC218\uC704" };
    inputWorksheet["C21"] = { t: "n", v: wLevel };
    inputWorksheet["D21"] = { t: "s", v: "GL - m" };
    inputWorksheet["B22"] = { t: "s", v: "\uAD74\uCC29 \uAE4A\uC774" };
    inputWorksheet["C22"] = { t: "n", v: exDepth };
    inputWorksheet["D22"] = { t: "s", v: "m" };
    inputWorksheet["A24"] = { t: "s", v: "[4. \uAE30\uCD08 \uC870\uAC74]" };
    inputWorksheet["B25"] = { t: "s", v: "\uAE30\uCD08 \uD615\uC2DD" };
    inputWorksheet["C25"] = { t: "s", v: "\uC628\uD1B5\uAE30\uCD08 (\uB9E4\uD2B8\uAE30\uCD08)" };
    inputWorksheet["D25"] = { t: "s", v: "\uC628\uD1B5 / \uC904\uAE30\uCD08 / \uD30C\uC77C\uC9C0\uC815" };
    inputWorksheet["B26"] = { t: "s", v: "\uAE30\uCD08 \uD310\uB450\uAED8" };
    inputWorksheet["C26"] = { t: "n", v: fThickness };
    inputWorksheet["D26"] = { t: "s", v: "mm" };
    inputWorksheet["A28"] = { t: "s", v: "[5. \uC9C0\uBD95 \uC870\uAC74]" };
    inputWorksheet["B29"] = { t: "s", v: "\uC9C0\uBD95 \uD615\uD0DC" };
    inputWorksheet["C29"] = { t: "s", v: rType };
    inputWorksheet["D29"] = { t: "s", v: "\uD3C9\uC9C0\uBD95 / \uAE30\uC640 / \uC9D5\uD06C" };
    inputWorksheet["B30"] = { t: "s", v: "\uC9C0\uBD95 \uBA74\uC801" };
    inputWorksheet["C30"] = { t: "n", v: roofArea };
    inputWorksheet["D30"] = { t: "s", v: "\u33A1" };
    inputWorksheet["A31"] = { t: "s", v: "[6. \uAE30\uD0C0 \uC870\uAC74]" };
    inputWorksheet["B32"] = { t: "s", v: "\uACF5\uC0AC\uC9C0\uC5ED" };
    inputWorksheet["C32"] = { t: "s", v: "\uC11C\uC6B8/\uC218\uB3C4\uAD8C" };
    inputWorksheet["D32"] = { t: "s", v: "\uC9C0\uC5ED\uD560\uC99D \uAE30\uC900" };
    inputWorksheet["B33"] = { t: "s", v: "\uC0B0\uCD9C\uAE30\uC900\uC77C" };
    inputWorksheet["C33"] = { t: "s", v: (/* @__PURE__ */ new Date()).toISOString().split("T")[0] };
    inputWorksheet["D33"] = { t: "s", v: "\uBB3C\uAC00 \uC9C0\uC218 \uC801\uC6A9\uC77C" };
    inputWorksheet["!ref"] = "A1:D34";
    inputWorksheet["!cols"] = [
      { wch: 18 },
      // A
      { wch: 18 },
      // B
      { wch: 28 },
      // C
      { wch: 30 }
      // D
    ];
    const dbWorksheet = {};
    dbWorksheet["A1"] = { t: "s", v: "\uACF5\uC885\uBCC4 \uB2E8\uAC00 \uC77C\uB78C \uB370\uC774\uD130\uBCA0\uC774\uC2A4" };
    dbWorksheet["A2"] = { t: "s", v: "\u203B \uB2E8\uAC00\uB294 2026-2027\uB144 \uD45C\uC900\uD488\uC148 \uBCF4\uC815\uB2E8\uAC00\uC774\uBA70, \uC790\uC720\uB86D\uAC8C \uC218\uC815 \uAC00\uB2A5\uD569\uB2C8\uB2E4" };
    const dbHeaders = ["\uCF54\uB4DC", "\uACF5\uC885\uBA85", "\uB2E8\uC704", "\uC790\uC7AC\uB2E8\uAC00(\uC6D0)", "\uB178\uBB34\uB2E8\uAC00(\uC6D0)", "\uC7A5\uBE44\uB2E8\uAC00(\uC6D0)"];
    dbHeaders.forEach((h, idx) => {
      dbWorksheet[getColLetter(idx) + "2"] = { t: "s", v: h };
    });
    const dbData = [
      // 1. 토목공사 (A)
      ["A-01", "\uD1A0\uBAA9 \uD130\uD30C\uAE30 \uBC0F \uAE30\uCD08 \uAD74\uCC29\uACF5\uC0AC", "\u33A5", 0, 18e3, 25e3],
      ["A-02", "\uC794\uD1A0 \uCC98\uB9AC \uBC0F \uC0AC\uD1A0", "\u33A5", 0, 8e3, 32e3],
      ["A-03", "\uB418\uBA54\uC6B0\uAE30 \uBC0F \uD759\uB9C9\uC774", "\u33A5", 0, 12e3, 18e3],
      // 2. 기초공사 (B)
      ["B-01", "\uCCA0\uACE8 \uCEEC\uB7FC \uBC0F H\uBE54 \uBCF4\uAC15", "ton", 12e5, 45e4, 15e4],
      ["B-02", "\uC2DC\uBA58\uD2B8 \uBC0F \uB808\uBBF8\uCF58 \uD0C0\uC124", "\u33A5", 13e4, 18e4, 3e4],
      ["B-03", "\uBAA9\uC7AC \uAC70\uD478\uC9D1 \uBC0F \uAC70\uD478\uC9D1 \uBAA9\uACF5", "\u33A1", 18e3, 25e4, 2e4],
      ["B-04", "\uACE0\uAC15\uB3C4 \uAD6C\uC870\uC6A9 \uCCA0\uADFC D16 \uAC00\uACF5\uBC30\uADFC", "ton", 11e5, 35e4, 8e4],
      // 3. 방수공사 (C)
      ["C-01", "\uC2A4\uD328\uB2C8\uC26C \uC810\uD1A0 \uAE30\uC640", "\u33A1", 45e3, 0, 5e3],
      ["C-02", "\uC9C0\uBD95 \uBC29\uC218 \uC2DC\uD2B8 \uBC0F \uD569\uD310", "\u33A1", 12e3, 0, 2e3],
      ["C-03", "\uC9C0\uBD95 \uAE30\uC640\uACF5 \uB178\uBB34 \uD22C\uC785", "\uC778", 0, 29e4, 15e3],
      ["C-04", "\uCD5C\uC0C1\uCE35 \uC625\uC0C1 \uC6B0\uB808\uD0C4 3\uD68C \uB3C4\uD3EC \uBC29\uC218", "\u33A1", 38e3, 22e3, 3e3],
      ["C-05", "\uAC01 \uCE35 \uC2E4\uB0B4 \uC561\uCCB4 \uBC0F \uC2DC\uD2B8 \uBC29\uC218", "\u33A1", 15e3, 18e3, 2e3],
      // 4. 칸막이공사 (D)
      ["D-01", "\uCCA0\uADFC \uCF58\uD06C\uB9AC\uD2B8 \uCE78\uB9C9\uC774 \uBCBD\uCCB4 \uC2DC\uACF5", "\u33A1", 45e3, 85e3, 1e4],
      ["D-02", "\uACBD\uB7C9 \uCCA0\uACE8\uD2C0 \uBCBD\uCCB4 \uC870\uB9BD \uBC0F \uAC00\uC124", "\u33A1", 18e3, 25e3, 3e3],
      ["D-03", "\uC870\uC801 \uC313\uAE30 \uBC0F \uB2E8\uC5F4 \uCDA9\uC9C4\uC7AC \uC0BD\uC785", "\u33A1", 22e3, 65e3, 5e3],
      // 5. 창호공사 (E)
      ["E-01", "\uC678\uBCBD \uCE58\uC7A5 \uC138\uB77C\uBBF9 \uC0AC\uC774\uB529 \uB9C8\uAC10", "\u33A1", 65e3, 45e3, 1e4],
      ["E-02", "\uC678\uBCBD \uACE0\uB2E8\uC5F4 \uBCF5\uD569 \uD328\uB110 \uC2DC\uACF5", "\u33A1", 85e3, 5e4, 15e3],
      ["E-03", "\uC678\uBCBD \uBE44\uACC4 \uC870\uB9BD \uBC0F \uC548\uC804\uB9DD \uC124\uCE58", "\u33A1", 8e3, 12e3, 2e3],
      ["E-04", "\uC2DC\uC2A4\uD15C \uC54C\uB8E8\uBBF8\uB284 \uC774\uC911 \uB2E8\uC5F4 \uC720\uB9AC\uCC3D", "\u33A1", 21e4, 85e3, 25e3],
      ["E-05", "\uAC15\uD654\uC720\uB9AC \uBC0F \uACE0\uC815 \uB2E8\uC5F4 \uCC3D\uD2C0", "\u33A1", 14e4, 6e4, 15e3],
      ["E-06", "\uD604\uAD00 \uB2E8\uC5F4 \uBC29\uD654 \uB3C4\uC5B4 \uC2DC\uACF5", "\uC138\uD2B8", 45e4, 12e4, 4e4],
      // 6. 기계및배관공사 (F)
      ["F-01", "\uAE30\uACC4\uC2E4 \uBC0F \uACF5\uC870\uC2E4 \uACF5\uC870\uAE30 AHU", "\uB300", 85e5, 15e5, 8e5],
      ["F-02", "\uC625\uC0C1\uD615 \uB0C9\uAC01\uD0D1 cooling tower", "\uB300", 12e6, 25e5, 15e5],
      ["F-03", "\uACF5\uC870 \uB355\uD2B8 \uBC0F \uAE30\uACC4 \uD658\uAE30 \uBC30\uAD00", "m", 45e3, 3e4, 5e3],
      ["F-04", "\uC218\uB3C4 \uACF5\uAE09\uC6A9 \uB3D9\uD30C\uC774\uD504 \uBC30\uAD00", "m", 18e3, 2e4, 3e3],
      ["F-05", "\uBC30\uAD00 \uBCF4\uC628\uC7AC \uBC0F \uC18C\uC74C \uB9C8\uAC10", "m", 3500, 0, 500],
      ["F-06", "\uBC38\uBE0C\uB958 \uBC0F \uC704\uC0DD \uC124\uBE44 \uC18C\uD488", "\uC2DD", 85e4, 45e4, 1e5],
      // 7. 인테리어공사 (G)
      ["G-01", "\uC11D\uACE0\uBCF4\uB4DC \uB4DC\uB77C\uC774\uC6D4 \uBC0F \uBCBD\uCCB4", "\u33A1", 8500, 45e3, 3e3],
      ["G-02", "\uB9C8\uB8E8 \uBC0F \uCE5C\uD658\uACBD \uBC14\uB2E5\uC7AC", "\u33A1", 32e3, 65e3, 4e3],
      ["G-03", "LED \uBBF8\uC801 \uC870\uBA85 \uBC0F \uC778\uD14C\uB9AC\uC5B4 \uB9C8\uAC10", "\uC2DD", 15e5, 85e4, 15e4]
    ];
    dbData.forEach((row, rowIdx) => {
      row.forEach((val, colIdx) => {
        const addr = getColLetter(colIdx) + (rowIdx + 3);
        if (typeof val === "number") {
          dbWorksheet[addr] = { t: "n", v: val };
        } else {
          dbWorksheet[addr] = { t: "s", v: val };
        }
      });
    });
    dbWorksheet["!ref"] = `A1:F${dbData.length + 3}`;
    dbWorksheet["!cols"] = [
      { wch: 10 },
      // 코드
      { wch: 35 },
      // 공종명
      { wch: 8 },
      // 단위
      { wch: 18 },
      // 자재단가
      { wch: 18 },
      // 노무단가
      { wch: 18 }
      // 장비단가
    ];
    const buildDynamicProcessSheet = (sheetTitle, customItems, fallbackItems, scopeKey) => {
      const ws = {};
      ws["A1"] = { t: "s", v: sheetTitle };
      if (customItems.length > 0) {
        ws["A2"] = { t: "s", v: "\u203B \uD654\uBA74\uC5D0\uC11C \uC9C1\uC811 \uD3B8\uC9D1\uD558\uAC70\uB098 AI\uAC00 \uC0B0\uCD9C\uD55C \uC2E4\uC81C \uC138\uBD80 \uACAC\uC801 \uD56D\uBAA9\uC785\uB2C8\uB2E4." };
      } else {
        ws["A2"] = { t: "s", v: "\u203B \uB2E8\uAC00\uD45C DB\uC758 \uB2E8\uAC00\uB97C \uC2E4\uC2DC\uAC04 VLOOKUP\uC73C\uB85C \uC870\uD68C\uD558\uC5EC \uAE08\uC561\uC744 \uC790\uB3D9 \uC0B0\uC815\uD569\uB2C8\uB2E4." };
      }
      const headers = [
        "\uACF5\uC815\uCF54\uB4DC",
        "\uD488\uBA85 (Item)",
        "\uADDC\uACA9 \uBC0F \uBE44\uACE0",
        "\uC218\uB7C9",
        "\uC790\uC7AC\uBE44",
        "\uB178\uBB34\uBE44",
        "\uC7A5\uBE44\uBE44",
        "\uC9C1\uC811\uACF5\uC0AC\uBE44",
        "4\uB300\uBCF4\uD5D8\uB8CC (8.5%)",
        "\uACF5\uAD6C\uC190\uB8CC (3.0%)",
        "\uBD80\uAC00\uC138 (10.0%)",
        "\uCD5C\uC885 \uD569\uACC4"
      ];
      headers.forEach((h, colIdx) => {
        ws[getColLetter(colIdx) + "4"] = { t: "s", v: h };
      });
      const isScopeMatch = selectedScope === "all" || selectedScope === scopeKey;
      if (customItems.length > 0) {
        customItems.forEach((item, idx) => {
          const rowNum = 5 + idx;
          const totalUnit = typeof item.price === "number" ? item.price : 0;
          let laborUnit = 0;
          if (typeof item.laborCost === "number") {
            laborUnit = item.laborCost;
          } else {
            const laborKeywords = ["\uC778\uBD80", "\uBAA9\uACF5", "\uCCA0\uADFC\uACF5", "\uC791\uC5C5", "\uC778\uC6D0", "\uD488", "\uB178\uBB34\uBE44", "\uACF5\uC218", "\uACF5", "\uAE30\uB2A5\uACF5", "\uC778\uB825", "\uD0C0\uC124", "\uC2DC\uACF5", "\uB9C8\uAC10", "\uBC29\uC218\uACF5", "\uBC30\uAD00\uACF5"];
            const isLabor = laborKeywords.some((keyword) => (item.name || "").includes(keyword) || (item.spec || "").includes(keyword));
            laborUnit = isLabor ? totalUnit : 0;
          }
          const remainingUnit = Math.max(0, totalUnit - laborUnit);
          let machineryUnit = 0;
          if (typeof item.equipmentCost === "number") {
            machineryUnit = item.equipmentCost;
          } else {
            const machineKeywords = ["\uB364\uD504", "\uAD74\uCC29", "\uC7A5\uBE44", "\uD3EC\uD06C\uB808\uC778", "\uD06C\uB808\uC778", "\uD2B8\uB7ED", "\uC911\uC7A5\uBE44", "\uBBF9\uC11C", "\uD38C\uD504\uCE74", "\uD56D\uD0C0\uAE30"];
            const isMachine = machineKeywords.some((keyword) => (item.name || "").includes(keyword));
            machineryUnit = isMachine ? remainingUnit : 0;
          }
          const materialUnit = Math.max(0, totalUnit - laborUnit - machineryUnit);
          ws["A" + rowNum] = { t: "s", v: `${scopeKey.toUpperCase().substring(0, 1)}-${String(idx + 1).padStart(2, "0")}` };
          ws["B" + rowNum] = { t: "s", v: item.name || "" };
          ws["C" + rowNum] = { t: "s", v: item.spec || "" };
          if (isScopeMatch) {
            if (item.id === "c1") ws["D" + rowNum] = { f: "ROUND(('\uC785\uB825\uC815\uBCF4'!C11*1.3)*'\uC785\uB825\uC815\uBCF4'!C22, 0)" };
            else if (item.id === "c2") ws["D" + rowNum] = { f: "ROUND((('\uC785\uB825\uC815\uBCF4'!C11*1.3)*'\uC785\uB825\uC815\uBCF4'!C22)*1.25, 0)" };
            else if (item.id === "c3") ws["D" + rowNum] = { f: "ROUND((('\uC785\uB825\uC815\uBCF4'!C11*1.3)*'\uC785\uB825\uC815\uBCF4'!C22)*0.4, 0)" };
            else if (item.id === "c4") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C11*0.05, 0)" };
            else if (item.id === "c5") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C11*('\uC785\uB825\uC815\uBCF4'!C26/1000)*1.05, 0)" };
            else if (item.id === "c6") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C11*1.8, 0)" };
            else if (item.id === "c7") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C11*0.08, 0)" };
            else if (item.id === "c8") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C30, 0)" };
            else if (item.id === "c9") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C30, 0)" };
            else if (item.id === "c10") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C30*0.05, 0)" };
            else if (item.id === "c11") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C11*1.1, 0)" };
            else if (item.id === "c12") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.3, 0)" };
            else if (item.id === "c13") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*1.8, 0)" };
            else if (item.id === "c14") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.5, 0)" };
            else if (item.id === "c15") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.4, 0)" };
            else if (item.id === "c16") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.6, 0)" };
            else if (item.id === "c17") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.18, 0)" };
            else if (item.id === "c18") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.12, 0)" };
            else if (item.id === "c19") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C13*4, 0)" };
            else if (item.id === "c20") ws["D" + rowNum] = { f: "IF('\uC785\uB825\uC815\uBCF4'!C12>1000, 2, 1)" };
            else if (item.id === "c21") ws["D" + rowNum] = { t: "n", v: 1 };
            else if (item.id === "c22") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.8, 0)" };
            else if (item.id === "c23") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*1.2, 0)" };
            else if (item.id === "c24") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*1.0, 0)" };
            else if (item.id === "c25") ws["D" + rowNum] = { t: "n", v: 1 };
            else if (item.id === "c26") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*2.2, 0)" };
            else if (item.id === "c27") ws["D" + rowNum] = { f: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.85, 0)" };
            else if (item.id === "c28") ws["D" + rowNum] = { t: "n", v: 1 };
            else {
              const qty = typeof item.quantity === "number" ? item.quantity : 1;
              ws["D" + rowNum] = { t: "n", v: qty };
            }
          } else {
            ws["D" + rowNum] = { t: "n", v: 0 };
          }
          ws["E" + rowNum] = { f: `D${rowNum}*${materialUnit}` };
          ws["F" + rowNum] = { f: `D${rowNum}*${laborUnit}` };
          ws["G" + rowNum] = { f: `D${rowNum}*${machineryUnit}` };
          ws["H" + rowNum] = { f: `SUM(E${rowNum}:G${rowNum})` };
          ws["I" + rowNum] = { f: `F${rowNum}*0.085` };
          ws["J" + rowNum] = { f: `F${rowNum}*0.03` };
          const vatRate = includeVAT ? "0.1" : "0";
          ws["K" + rowNum] = { f: `(H${rowNum}+I${rowNum}+J${rowNum})*${vatRate}` };
          ws["L" + rowNum] = { f: `H${rowNum}+I${rowNum}+J${rowNum}+K${rowNum}` };
        });
        const totalRow = 5 + customItems.length;
        ws["A" + totalRow] = { t: "s", v: "\uD569\uACC4" };
        ws["E" + totalRow] = { f: `SUM(E5:E${totalRow - 1})` };
        ws["F" + totalRow] = { f: `SUM(F5:F${totalRow - 1})` };
        ws["G" + totalRow] = { f: `SUM(G5:G${totalRow - 1})` };
        ws["H" + totalRow] = { f: `SUM(H5:H${totalRow - 1})` };
        ws["I" + totalRow] = { f: `SUM(I5:I${totalRow - 1})` };
        ws["J" + totalRow] = { f: `SUM(J5:J${totalRow - 1})` };
        ws["K" + totalRow] = { f: `SUM(K5:K${totalRow - 1})` };
        ws["L" + totalRow] = { f: `SUM(L5:L${totalRow - 1})` };
        ws["!ref"] = `A1:L${totalRow}`;
      } else {
        fallbackItems.forEach((item, idx) => {
          const rowNum = 5 + idx;
          ws["A" + rowNum] = { t: "s", v: item.code };
          ws["B" + rowNum] = { f: `IFERROR(VLOOKUP(A${rowNum}, \uB2E8\uAC00\uD45C!$A$3:$F$50, 2, FALSE), "")` };
          ws["C" + rowNum] = { t: "s", v: item.unit };
          if (isScopeMatch) {
            ws["D" + rowNum] = { f: item.qtyFormula };
          } else {
            ws["D" + rowNum] = { t: "n", v: 0 };
          }
          ws["E" + rowNum] = { f: `D${rowNum}*IFERROR(VLOOKUP(A${rowNum}, \uB2E8\uAC00\uD45C!$A$3:$F$50, 4, FALSE), 0)` };
          ws["F" + rowNum] = { f: `D${rowNum}*IFERROR(VLOOKUP(A${rowNum}, \uB2E8\uAC00\uD45C!$A$3:$F$50, 5, FALSE), 0)` };
          ws["G" + rowNum] = { f: `D${rowNum}*IFERROR(VLOOKUP(A${rowNum}, \uB2E8\uAC00\uD45C!$A$3:$F$50, 6, FALSE), 0)` };
          ws["H" + rowNum] = { f: `SUM(E${rowNum}:G${rowNum})` };
          ws["I" + rowNum] = { f: `F${rowNum}*0.085` };
          ws["J" + rowNum] = { f: `F${rowNum}*0.03` };
          const vatRate = includeVAT ? "0.1" : "0";
          ws["K" + rowNum] = { f: `(H${rowNum}+I${rowNum}+J${rowNum})*${vatRate}` };
          ws["L" + rowNum] = { f: `H${rowNum}+I${rowNum}+J${rowNum}+K${rowNum}` };
        });
        const totalRow = 5 + fallbackItems.length;
        ws["A" + totalRow] = { t: "s", v: "\uD569\uACC4" };
        ws["E" + totalRow] = { f: `SUM(E5:E${totalRow - 1})` };
        ws["F" + totalRow] = { f: `SUM(F5:F${totalRow - 1})` };
        ws["G" + totalRow] = { f: `SUM(G5:G${totalRow - 1})` };
        ws["H" + totalRow] = { f: `SUM(H5:H${totalRow - 1})` };
        ws["I" + totalRow] = { f: `SUM(I5:I${totalRow - 1})` };
        ws["J" + totalRow] = { f: `SUM(J5:J${totalRow - 1})` };
        ws["K" + totalRow] = { f: `SUM(K5:K${totalRow - 1})` };
        ws["L" + totalRow] = { f: `SUM(L5:L${totalRow - 1})` };
        ws["!ref"] = `A1:L${totalRow}`;
      }
      ws["!cols"] = [
        { wch: 12 },
        // A (코드)
        { wch: 30 },
        // B (공종명)
        { wch: 25 },
        // C (규격)
        { wch: 12 },
        // D (수량)
        { wch: 15 },
        // E (자재비)
        { wch: 15 },
        // F (노무비)
        { wch: 15 },
        // G (장비비)
        { wch: 15 },
        // H (직접공사비)
        { wch: 15 },
        // I (4대보험)
        { wch: 15 },
        // J (공구손료)
        { wch: 15 },
        // K (부가세)
        { wch: 18 }
        // L (최종 합계)
      ];
      return ws;
    };
    const buildVBAConstructionSheet = () => {
      const ws = {};
      ws["A1"] = { t: "s", v: "\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0" };
      ws["A2"] = { t: "s", v: "\u203B \uBAA8\uB4E0 \uC785\uB825 \uC815\uBCF4\uC640 \uB2E8\uAC00\uAC00 \uC790\uB3D9\uC73C\uB85C \uC2E4\uC2DC\uAC04 \uACC4\uC0B0\uB418\uB294 \uBA54\uC778 \uC0B0\uCD9C \uC2DC\uD2B8\uC785\uB2C8\uB2E4" };
      const vbaHeaders = ["No", "\uACF5\uC815 \uBD84\uB958", "\uD488\uBA85 (Item)", "\uADDC\uACA9 / \uBE44\uACE0", "\uC218\uB7C9", "\uC790\uC7AC\uBE44 \uB2E8\uAC00", "\uC778\uAC74\uBE44 \uB2E8\uAC00 (\uC6D0)", "\uC7A5\uBE44\uBE44 \uB2E8\uAC00 (\uC6D0)", "\uC18C\uACC4 (\uC6D0)"];
      vbaHeaders.forEach((h, colIdx) => {
        ws[getColLetter(colIdx) + "4"] = { t: "s", v: h };
      });
      const items = [
        { no: 1, cat: "\uD1A0\uBAA9\uACF5\uC0AC", name: "\uC9C0\uD558\uCE35 \uD130\uD30C\uAE30 (\uC77C\uBC18\uD1A0)", spec: "\uD45C\uC900\uD488\uC148 \uAE30\uC900, \uAD74\uCC29 \uC5F0\uB3D9", qtyF: "ROUND(('\uC785\uB825\uC815\uBCF4'!C11*1.3)*'\uC785\uB825\uC815\uBCF4'!C22, 0)", mP: 0, lP: 5e4, eP: 5e4 },
        { no: 2, cat: "\uD1A0\uBAA9\uACF5\uC0AC", name: "\uC0AC\uD1A0\uCC98\uB9AC \uBC0F \uC6B4\uBC18 (\uD3C9\uADE0\uAC70\uB9AC)", spec: "\uD45C\uC900\uD488\uC148 \uAE30\uC900, \uC6B4\uBC18 \uD3EC\uD568", qtyF: "ROUND((('\uC785\uB825\uC815\uBCF4'!C11*1.3)*'\uC785\uB825\uC815\uBCF4'!C22)*1.25, 0)", mP: 0, lP: 3e4, eP: 3e4 },
        { no: 3, cat: "\uD1A0\uBAA9\uACF5\uC0AC", name: "\uD759\uB9C9\uC774 \uAC00\uC2DC\uC124 \uBC0F \uC9C0\uBC18 \uBCF4\uAC15", spec: "H-Pile \uBC0F \uD1A0\uB958\uD310 \uC124\uCE58 \uACF5\uBC95", qtyF: "ROUND((('\uC785\uB825\uC815\uBCF4'!C11*1.3)*'\uC785\uB825\uC815\uBCF4'!C22)*0.4, 0)", mP: 12e4, lP: 65e3, eP: 45e3 },
        { no: 4, cat: "\uAE30\uCD08\uACF5\uC0AC", name: "\uD30C\uC77C \uAE30\uCD08 \uC9C0\uC815 \uBC0F \uD56D\uD0C0 \uACF5\uC0AC", spec: "\uACE0\uAC15\uB3C4 PHC \uD30C\uC77C \uB9E4\uC785", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C11*0.05, 0)", mP: 35e4, lP: 15e4, eP: 1e5 },
        { no: 5, cat: "\uAE30\uCD08\uACF5\uC0AC", name: "\uACE0\uAC15\uB3C4 \uB808\uBBF8\uCF58 (\uADDC\uACA9 25-24-150)", spec: "\uADDC\uACA9 25-24-150, \uD0C0\uC124\uBE44 \uD3EC\uD568", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C11*('\uC785\uB825\uC815\uBCF4'!C26/1000)*1.05, 0)", mP: 125e3, lP: 45e3, eP: 15e3 },
        { no: 6, cat: "\uAE30\uCD08\uACF5\uC0AC", name: "HD \uACE0\uC7A5\uB825 \uCCA0\uADFC (\uADDC\uACA9 D10~D22)", spec: "\uAC00\uACF5\uC870\uB9BD \uBC30\uADFC \uACF5\uC815 \uD3EC\uD568", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C11*1.8, 0)", mP: 115e4, lP: 35e4, eP: 5e4 },
        { no: 7, cat: "\uAE30\uCD08\uACF5\uC0AC", name: "\uC720\uB85C\uD3FC \uAC70\uD478\uC9D1 \uC124\uCE58 \uBC0F \uD574\uCCB4", spec: "\uAC15\uC7AC \uAC70\uD478\uC9D1 \uC815\uBC00 \uAC00\uC124", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C11*0.08, 0)", mP: 45e3, lP: 32e3, eP: 5e3 },
        { no: 8, cat: "\uAE30\uCD08\uACF5\uC0AC", name: "\uAD6C\uC870\uBB3C \uBB34\uC218\uCD95 \uBAB0\uD0C8 \uC2DC\uACF5", spec: "\uACE0\uAC15\uB3C4 \uBB34\uC218\uCD95 \uC2DC\uBA58\uD2B8 \uCDA9\uC804", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C30, 0)", mP: 15e3, lP: 8e3, eP: 2e3 },
        { no: 9, cat: "\uAE30\uCD08\uACF5\uC0AC", name: "\uB370\uD06C\uD50C\uB808\uC774\uD2B8 \uBC0F \uC2AC\uB798\uBE0C \uB9C8\uAC10", spec: "\uC77C\uCCB4\uD615 \uC2AC\uB798\uBE0C \uAC15\uD310 \uC124\uCE58", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C30, 0)", mP: 55e3, lP: 25e3, eP: 5e3 },
        { no: 10, cat: "\uBC29\uC218\uACF5\uC0AC", name: "\uC9C0\uD558\uCE35 \uC5D0\uD3ED\uC2DC \uBC29\uC218 \uBC0F \uADE0\uC5F4 \uBCF4\uAC15", spec: "\uC8FC\uCC28\uC7A5 \uBC14\uB2E5 \uC5D0\uD3ED\uC2DC \uCF54\uD305", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C30*0.05, 0)", mP: 28e3, lP: 15e3, eP: 2e3 },
        { no: 11, cat: "\uBC29\uC218\uACF5\uC0AC", name: "\uC6B0\uB808\uD0C4 \uC625\uC0C1 \uB3C4\uB9C9\uBC29\uC218 (\uB450\uAED8 3mm)", spec: "\uB178\uCD9C\uD615 3\uCF54\uD2B8 \uBC29\uC218 \uC2DC\uACF5", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C11*1.1, 0)", mP: 42e3, lP: 24e3, eP: 4e3 },
        { no: 12, cat: "\uBC29\uC218\uACF5\uC0AC", name: "\uC2E4\uB0B4 \uC695\uC2E4/\uBC1C\uCF54\uB2C8 \uC561\uCCB4\uBC29\uC218", spec: "\uC2DC\uBA58\uD2B8 \uC561\uCCB4\uBC29\uC218 \uBC0F \uBCF4\uD638\uBAB0\uD0C8", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.3, 0)", mP: 18e3, lP: 12e3, eP: 1e3 },
        { no: 13, cat: "\uCE78\uB9C9\uC774\uACF5\uC0AC", name: "ALC \uBE14\uB85D \uBC0F \uC870\uC801\uBCBD\uCCB4 \uC124\uCE58", spec: "\uBC29\uC74C \uB2E8\uC5F4\uD615 \uCE5C\uD658\uACBD \uC11D\uC7AC \uBE14\uB85D", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*1.8, 0)", mP: 38e3, lP: 32e3, eP: 5e3 },
        { no: 14, cat: "\uCE78\uB9C9\uC774\uACF5\uC0AC", name: "\uACBD\uB7C9 \uAE30\uD310 \uC0CC\uB4DC\uC704\uCE58 \uD310\uB12C \uACA9\uBCBD", spec: "\uBA54\uD0C8 \uB2E8\uC5F4 \uBCF5\uD569 \uD310\uB12C \uCE78\uB9C9\uC774", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.5, 0)", mP: 45e3, lP: 22e3, eP: 3e3 },
        { no: 15, cat: "\uCE78\uB9C9\uC774\uACF5\uC0AC", name: "\uC11D\uACE0\uBCF4\uB4DC \uAC00\uC124 \uCE78\uB9C9\uC774 \uB9C8\uAC10", spec: "\uC591\uBA74 \uC11D\uACE0\uBCF4\uB4DC \uACBD\uB7C9 \uCCA0\uACE8 \uCE78\uB9C9\uC774", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.4, 0)", mP: 25e3, lP: 18e3, eP: 2e3 },
        { no: 16, cat: "\uCC3D\uD638\uACF5\uC0AC", name: "\uC54C\uB8E8\uBBF8\uB284 \uC2DC\uC2A4\uD15C \uC774\uC911\uCC3D\uD638", spec: "\uAE30\uBC00\uC131 1\uB4F1\uAE09 \uBCF5\uCE35 \uC720\uB9AC \uCC3D\uD638", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.6, 0)", mP: 48e4, lP: 12e4, eP: 3e4 },
        { no: 17, cat: "\uCC3D\uD638\uACF5\uC0AC", name: "\uC544\uD30C\uD2B8\uD615 \uD604\uAD00 \uC138\uB300\uBC29\uD654\uBB38", spec: "\uAC11\uC885 \uB0B4\uD654 \uBC29\uD654\uBB38 \uC644\uC81C\uD488 \uC138\uD2B8", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.18, 0)", mP: 65e4, lP: 15e4, eP: 2e4 },
        { no: 18, cat: "\uCC3D\uD638\uACF5\uC0AC", name: "\uACE0\uC7A5\uB825 \uAC15\uD654 \uC720\uB9AC \uC790\uB3D9\uBB38", spec: "\uBE4C\uB529 \uBA54\uC778 \uB85C\uBE44 \uD504\uB808\uC784 \uC790\uB3D9\uBB38", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.12, 0)", mP: 24e5, lP: 5e5, eP: 1e5 },
        { no: 19, cat: "\uCC3D\uD638\uACF5\uC0AC", name: "\uB0B4\uBD80 \uBAA9\uBB38 \uBC0F \uD569\uC131\uC218\uC9C0 \uBAB0\uB529\uBB38", spec: "ABS \uBC29\uC218 \uC131\uD615 \uBB38\uC9DD \uBC0F \uB3C4\uC5B4\uB77D", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C13*4, 0)", mP: 25e4, lP: 8e4, eP: 1e4 },
        { no: 20, cat: "\uAE30\uACC4\uBC0F\uBC30\uAD00\uACF5\uC0AC", name: "\uC18C\uBC29 \uC124\uBE44\uC6A9 \uBC30\uAD00 \uBC0F \uC2A4\uD504\uB9C1\uD074\uB7EC", spec: "\uC18C\uBC29 \uC778\uD5C8\uAC00 \uAE30\uC900 \uC0B4\uC218 \uBC30\uAD00", qtyF: "IF('\uC785\uB825\uC815\uBCF4'!C12>1000, 2, 1)", mP: 18e6, lP: 12e6, eP: 2e6 },
        { no: 21, cat: "\uAE30\uACC4\uBC0F\uBC30\uAD00\uACF5\uC0AC", name: "\uB300\uC6A9\uB7C9 \uB0C9\uB09C\uBC29 \uACF5\uC870\uC6A9 FCU \uAE30\uAE30", spec: "\uCC9C\uC7A5 \uCE74\uC138\uD2B8\uD615 4WAY \uB0C9\uB09C\uBC29 FCU", qtyF: "1", mP: 45e6, lP: 25e6, eP: 5e6 },
        { no: 22, cat: "\uAE30\uACC4\uBC0F\uBC30\uAD00\uACF5\uC0AC", name: "\uAE09\uC218/\uBC30\uC218 \uC704\uC0DD \uBC30\uAD00 \uBC0F \uC704\uC0DD\uAE30\uAE30", spec: "\uC218\uC804 \uB300\uBCC0\uAE30 \uC138\uBA74\uB300 \uBC30\uAD00 \uD3EC\uD568", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*0.8, 0)", mP: 38e3, lP: 28e3, eP: 4e3 },
        { no: 23, cat: "\uAE30\uACC4\uBC0F\uBC30\uAD00\uACF5\uC0AC", name: "\uC9C0\uD558 \uC8FC\uCC28\uC7A5 \uC81C\uC5F0 \uD32C \uBC0F \uB355\uD2B8 \uC124\uBE44", spec: "\uB300\uD615 \uBC30\uAE30\uC6A9 \uC81C\uC5F0 \uC1A1\uD48D\uAE30 \uBC0F \uB355\uD2B8", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*1.2, 0)", mP: 25e3, lP: 18e3, eP: 3e3 },
        { no: 24, cat: "\uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC", name: "\uC11D\uACE0\uBCF4\uB4DC \uB4DC\uB77C\uC774\uC6D4 \uBC0F \uBCBD\uCCB4", spec: "\uCE5C\uD658\uACBD \uACBD\uB7C9 \uBCBD\uCCB4 \uC11D\uACE0 \uBCF4\uB4DC \uB9C8\uAC10", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*1.0, 0)", mP: 14e3, lP: 11e3, eP: 1e3 },
        { no: 25, cat: "\uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC", name: "\uB9C8\uB8E8 \uBC0F \uCE5C\uD658\uACBD \uBC14\uB2E5\uC7AC", spec: "\uACE0\uAC15\uB3C4 \uAC15\uB9C8\uB8E8 \uB610\uB294 \uB300\uB9AC\uC11D \uD0C0\uC77C", qtyF: "1", mP: 22e6, lP: 15e6, eP: 3e6 },
        { no: 26, cat: "\uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC", name: "LED \uBBF8\uC801 \uC870\uBA85 \uBC0F \uC778\uD14C\uB9AC\uC5B4 \uB9C8\uAC10", spec: "\uC2E4\uB0B4 LED \uC6B0\uBB3C \uCC9C\uC7A5 \uBC0F \uC870\uBA85 \uC77C\uCCB4", qtyF: "ROUND('\uC785\uB825\uC815\uBCF4'!C12*2.2, 0)", mP: 15e3, lP: 11e3, eP: 2e3 }
      ];
      items.forEach((item, idx) => {
        const rowNum = 5 + idx;
        ws["A" + rowNum] = { t: "n", v: item.no };
        ws["B" + rowNum] = { t: "s", v: item.cat };
        ws["C" + rowNum] = { t: "s", v: item.name };
        ws["D" + rowNum] = { t: "s", v: item.spec };
        ws["E" + rowNum] = { f: item.qtyF };
        ws["F" + rowNum] = { t: "n", v: item.mP };
        ws["G" + rowNum] = { t: "n", v: item.lP };
        ws["H" + rowNum] = { t: "n", v: item.eP };
        ws["I" + rowNum] = { f: `E${rowNum}*(F${rowNum}+G${rowNum}+H${rowNum})` };
      });
      ws["B32"] = { t: "s", v: "\uC9C1\uC811\uACF5\uC0AC\uBE44 \uC18C\uACC4" };
      ws["I32"] = { f: "SUM(I5:I30)" };
      ws["B33"] = { t: "s", v: "\uC9C1\uC811\uB178\uBB34\uBE44 \uD569\uACC4" };
      ws["I33"] = { f: "SUMPRODUCT(E5:E30,G5:G30)" };
      ws["B34"] = { t: "s", v: "\uACF5\uAD6C\uC190\uB8CC (\uB178\uBB34\uBE44\uC758 3.0%)" };
      ws["I34"] = { f: "I33*0.03" };
      ws["B35"] = { t: "s", v: "4\uB300\uBCF4\uD5D8\uB8CC (\uB178\uBB34\uBE44\uC758 8.5%)" };
      ws["I35"] = { f: "I33*0.085" };
      ws["B36"] = { t: "s", v: "\uC77C\uBC18\uAD00\uB9AC\uBE44 (5.0%)" };
      ws["I36"] = { f: "I32*0.05" };
      ws["B37"] = { t: "s", v: "\uC774\uC724 (10.0%)" };
      ws["I37"] = { f: "(I32+I34+I35+I36)*0.10" };
      const vatRate = includeVAT ? "0.10" : "0.00";
      ws["B38"] = { t: "s", v: "\uBD80\uAC00\uAC00\uCE58\uC138 (10.0%)" };
      ws["I38"] = { f: `(I32+I34+I35+I36+I37)*${vatRate}` };
      ws["B39"] = { t: "s", v: "\uCD1D \uC21C\uC218 \uACF5\uC0AC\uBE44 \uC608\uC815\uAE08\uC561" };
      ws["I39"] = { f: "I32+I34+I35+I36+I37+I38" };
      ws["!ref"] = "A1:I39";
      ws["!cols"] = [
        { wch: 6 },
        // A (No)
        { wch: 15 },
        // B (공정 분류)
        { wch: 30 },
        // C (품명)
        { wch: 35 },
        // D (규격 / 비고)
        { wch: 12 },
        // E (수량)
        { wch: 15 },
        // F (자재단가)
        { wch: 15 },
        // G (인건비단가)
        { wch: 15 },
        // H (장비비단가)
        { wch: 18 }
        // I (소계)
      ];
      return ws;
    };
    const buildSoftCostSheet = (title, customSoftCosts) => {
      const ws = {};
      ws["A1"] = { t: "s", v: title };
      ws["A2"] = { t: "s", v: "\u203B \uAC74\uBB3C\uC744 \uC9C0\uC744 \uB54C \uBC1C\uC0DD\uD558\uB294 \uC124\uACC4\uBE44, \uAC10\uB9AC\uBE44, \uAC01\uC885 \uC778\uD5C8\uAC00\uC138\uAE08 \uBC0F \uC81C\uBE44\uC6A9 \uBAA9\uB85D\uC785\uB2C8\uB2E4" };
      const headers = ["\uCF54\uB4DC", "\uAD6C\uBD84 \uBD84\uB958", "\uBD80\uB300\uBE44\uC6A9 \uD56D\uBAA9\uBA85", "\uC0C1\uC138 \uC0AC\uC591 \uBC0F \uC0B0\uCD9C\uADFC\uAC70", "\uC218\uB7C9", "\uC608\uC0C1 \uBE44\uC6A9 \uB2E8\uAC00 (\uC6D0)", "\uC18C\uACC4 (\uC6D0)"];
      headers.forEach((h, colIdx) => {
        ws[getColLetter(colIdx) + "4"] = { t: "s", v: h };
      });
      const list = customSoftCosts && customSoftCosts.length > 0 ? customSoftCosts : [
        { name: "\uC124\uACC4\uBE44 \uBC0F \uC5D4\uC9C0\uB2C8\uC5B4\uB9C1", spec: "\uC9C0\uD5582\uCE35~\uC9C0\uC0C110\uCE35 (\uC57D 1,200\uD3C9 \uAE30\uC900)", quantity: 1, price: 32e7 },
        { name: "\uAC10\uB9AC\uBE44 (\uC0C1\uC8FC \uBC0F \uBE44\uC0C1\uC8FC)", spec: "\uACF5\uC0AC \uADDC\uBAA8 \uBC0F \uD604\uC7A5 \uC548\uC804 \uAC10\uB9AC\uBE44 \uC77C\uCCB4", quantity: 1, price: 18e7 },
        { name: "\uB300\uC9C0 \uC870\uC131 \uBC0F \uC778\uD5C8\uAC00 \uBE44\uC6A9", spec: "\uAC74\uCD95 \uC778\uAC00 \uD5C8\uAC00, \uD55C\uC804 \uBD88\uC785\uAE08 \uBC0F \uC0C1\uD558\uC218\uB3C4 \uC778\uC785\uBE44", quantity: 1, price: 95e6 },
        { name: "\uCDE8\uB4DD\uC138 \uBC0F \uC81C\uC138\uACF5\uACFC\uAE08", spec: "\uD1A0\uC9C0 \uBC0F \uBCF4\uC874 \uB4F1\uAE30 \uCDE8\uB4DD \uC81C\uC138\uACF5\uACFC\uAE08", quantity: 1, price: 21e7 },
        { name: "\uC608\uBE44\uBE44 (Contingency)", spec: "\uC124\uACC4 \uBCC0\uACBD \uBC0F \uC608\uC0C1\uCE58 \uBABB\uD55C \uCD94\uAC00 \uBE44\uC6A9 \uB300\uBE44 (3%)", quantity: 1, price: 245e6 }
      ];
      list.forEach((item, idx) => {
        const rowNum = 5 + idx;
        const qty = typeof item.quantity === "number" ? item.quantity : 1;
        const prc = typeof item.price === "number" ? item.price : 0;
        ws["A" + rowNum] = { t: "s", v: `SC-${String(idx + 1).padStart(2, "0")}` };
        ws["B" + rowNum] = { t: "s", v: "\uBD80\uB300\uBE44\uC6A9" };
        ws["C" + rowNum] = { t: "s", v: item.name || "" };
        ws["D" + rowNum] = { t: "s", v: item.spec || "" };
        ws["E" + rowNum] = { t: "n", v: qty };
        ws["F" + rowNum] = { t: "n", v: prc };
        ws["G" + rowNum] = { f: `E${rowNum}*F${rowNum}` };
      });
      const totalRow = 5 + list.length;
      ws["A" + totalRow] = { t: "s", v: "\uD569\uACC4" };
      ws["G" + totalRow] = { f: `SUM(G5:G${totalRow - 1})` };
      ws["!ref"] = `A1:G${totalRow}`;
      ws["!cols"] = [
        { wch: 12 },
        // A (코드)
        { wch: 15 },
        // B (구분 분류)
        { wch: 25 },
        // C (부대비용 항목명)
        { wch: 35 },
        // D (상세 사양 및 산출근거)
        { wch: 10 },
        // E (수량)
        { wch: 20 },
        // F (단가)
        { wch: 20 }
        // G (소계)
      ];
      return ws;
    };
    const earthworkWorksheet = buildDynamicProcessSheet("1. \uD1A0\uBAA9\uACF5\uC0AC \uC0C1\uC138 \uC0B0\uCD9C\uC11C", earthworkCustom, earthworkItems, "earthwork");
    const foundationWorksheet = buildDynamicProcessSheet("2. \uAE30\uCD08\uACF5\uC0AC \uC0C1\uC138 \uC0B0\uCD9C\uC11C", foundationCustom, foundationItems, "foundation");
    const waterproofingWorksheet = buildDynamicProcessSheet("3. \uBC29\uC218\uACF5\uC0AC \uC0C1\uC138 \uC0B0\uCD9C\uC11C", waterproofingCustom, waterproofingItems, "waterproofing");
    const partitioningWorksheet = buildDynamicProcessSheet("4. \uCE78\uB9C9\uC774\uACF5\uC0AC \uC0C1\uC138 \uC0B0\uCD9C\uC11C", partitioningCustom, partitioningItems, "partitioning");
    const windowsWorksheet = buildDynamicProcessSheet("5. \uCC3D\uD638\uACF5\uC0AC \uC0C1\uC138 \uC0B0\uCD9C\uC11C", windowsCustom, windowsItems, "windows");
    const mechanicalPlumbingWorksheet = buildDynamicProcessSheet("6. \uAE30\uACC4\uC124\uBE44 \uBC0F \uBC30\uAD00\uACF5\uC0AC \uC0C1\uC138 \uC0B0\uCD9C\uC11C", mechanicalPlumbingCustom, mechanicalPlumbingItems, "mechanical_plumbing");
    const interiorWorksheet = buildDynamicProcessSheet("7. \uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC \uC0C1\uC138 \uC0B0\uCD9C\uC11C", interiorCustom, interiorItems, "interior");
    const softCostWorksheet = buildSoftCostSheet("8. \uBD80\uB300\uBE44\uC6A9 \uBC0F \uC81C\uC138\uACF5\uACFC\uAE08 \uC0C1\uC138 \uB0B4\uC5ED\uC11C", softCostItems);
    const vbaConstructionWorksheet = buildVBAConstructionSheet();
    const workbook = import_xlsx.default.utils.book_new();
    import_xlsx.default.utils.book_append_sheet(workbook, dashboardWorksheet, "\uC885\uD569\uB300\uC2DC\uBCF4\uB4DC");
    import_xlsx.default.utils.book_append_sheet(workbook, inputWorksheet, "\uC785\uB825\uC815\uBCF4");
    import_xlsx.default.utils.book_append_sheet(workbook, dbWorksheet, "\uB2E8\uAC00\uD45C");
    import_xlsx.default.utils.book_append_sheet(workbook, vbaConstructionWorksheet, "\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0");
    import_xlsx.default.utils.book_append_sheet(workbook, earthworkWorksheet, "1.\uD1A0\uBAA9\uACF5\uC0AC");
    import_xlsx.default.utils.book_append_sheet(workbook, foundationWorksheet, "2.\uAE30\uCD08\uACF5\uC0AC");
    import_xlsx.default.utils.book_append_sheet(workbook, waterproofingWorksheet, "3.\uBC29\uC218\uACF5\uC0AC");
    import_xlsx.default.utils.book_append_sheet(workbook, partitioningWorksheet, "4.\uCE78\uB9C9\uC774\uACF5\uC0AC");
    import_xlsx.default.utils.book_append_sheet(workbook, windowsWorksheet, "5.\uCC3D\uD638\uACF5\uC0AC");
    import_xlsx.default.utils.book_append_sheet(workbook, mechanicalPlumbingWorksheet, "6.\uAE30\uACC4\uBC0F\uBC30\uAD00\uACF5\uC0AC");
    import_xlsx.default.utils.book_append_sheet(workbook, interiorWorksheet, "7.\uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC");
    import_xlsx.default.utils.book_append_sheet(workbook, softCostWorksheet, "8.\uBD80\uB300\uBE44\uC6A9 \uBC0F \uC81C\uC138\uACF5\uACFC\uAE08");
    for (const sheetName of workbook.SheetNames) {
      const ws = workbook.Sheets[sheetName];
      if (!ws) continue;
      for (const ref of Object.keys(ws)) {
        if (ref.startsWith("!")) continue;
        const cell = ws[ref];
        if (!cell) continue;
        if (cell.f && !cell.t) {
          cell.t = "n";
        }
        const match = ref.match(/^([A-Z]+)([0-9]+)$/);
        if (!match) continue;
        const colLetter = match[1];
        const rowNum = parseInt(match[2], 10);
        if (sheetName === "\uC885\uD569\uB300\uC2DC\uBCF4\uB4DC") {
          if (rowNum >= 14 && rowNum <= 21) {
            if (["C", "D", "E", "F"].includes(colLetter)) {
              cell.z = "#,##0";
            }
          } else if (rowNum >= 26 && rowNum <= 29) {
            if (colLetter === "C") {
              cell.z = "#,##0";
            } else if (colLetter === "D") {
              cell.z = '0.00"%"';
            }
          } else if (rowNum >= 33 && rowNum <= 42) {
            if (colLetter === "D") {
              cell.z = "#,##0";
            }
          }
        } else if (sheetName === "\uB2E8\uAC00\uD45C") {
          if (rowNum >= 3 && ["D", "E", "F"].includes(colLetter)) {
            cell.z = "#,##0";
          }
        } else if (sheetName === "\uAC74\uCD95\uACF5\uC0AC\uBE44\uC790\uB3D9\uACC4\uC0B0") {
          if (rowNum >= 5 && rowNum <= 30) {
            if (["F", "G", "H", "I"].includes(colLetter)) {
              cell.z = "#,##0";
            }
          } else if (rowNum >= 32 && rowNum <= 39) {
            if (colLetter === "I") {
              cell.z = "#,##0";
            }
          }
        } else if (sheetName.startsWith("1.") || sheetName.startsWith("2.") || sheetName.startsWith("3.") || sheetName.startsWith("4.") || sheetName.startsWith("5.") || sheetName.startsWith("6.") || sheetName.startsWith("7.")) {
          if (rowNum >= 5 && ["E", "F", "G", "H", "I", "J", "K", "L"].includes(colLetter)) {
            cell.z = "#,##0";
          }
        } else if (sheetName.startsWith("8.")) {
          if (rowNum >= 5 && ["F", "G"].includes(colLetter)) {
            cell.z = "#,##0";
          }
        }
      }
    }
    const buffer = import_xlsx.default.write(workbook, { type: "buffer", bookType: "xlsx" });
    const safeClientName = (clientName || "\uACAC\uC801\uC11C").replace(/[\s\/\\?*:[\]]/g, "_");
    const filename = `\uAC74\uCD95\uC790\uB3D9\uD504\uB85C\uADF8\uB7A8_${safeClientName}_${Date.now()}.xlsx`;
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(filename)}"`);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.send(buffer);
  } catch (error) {
    console.error("Excel generation error:", error);
    res.status(500).send("Excel generation failed.");
  }
});
app.post("/api/scan-blueprint", async (req, res) => {
  try {
    const { base64Image } = req.body;
    if (!base64Image) {
      return res.status(400).json({ error: "Image data is required" });
    }
    let mimeType = "image/png";
    const mimeMatch = base64Image.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
    if (mimeMatch) {
      mimeType = mimeMatch[1];
    }
    const base64Data = base64Image.split(",")[1] || base64Image;
    const response = await generateContentWithFallback({
      contents: [
        {
          inlineData: {
            data: base64Data,
            mimeType
          }
        },
        {
          text: `You are an expert construction blueprint scanner AI.
Look at this scanned construction drawing/blueprint/sketch.
Analyze its contents and determine which specific construction phase or category it belongs to:
- "earthwork": If it is a site plan, excavation, digging, soil, or civil works drawing (\uD1A0\uBAA9\uACF5\uC0AC).
- "foundation": If it shows concrete footings, steel rebar reinforcement, pillars, ground slab, columns, framing foundation structure (\uAE30\uCD08\uACF5\uC0AC).
- "roof": If it is a roof layout, roofing tiles, shingles, spanish clay tile, attic rafters, roof waterproofing drawing (\uC9C0\uBD95\uACF5\uC0AC).
- "interior": If it is an interior partition, drywall, flooring, gypsum boards, ceiling finish, lighting layout (\uC778\uD14C\uB9AC\uC5B4\uACF5\uC0AC).
- "mechanical": If it shows HVAC ducts, cooling towers, mechanical plant room, air handlers, ventilation systems (\uAE30\uACC4\uC124\uBE44\uACF5\uC0AC).
- "plumbing": If it is water piping, copper plumbing, drainage, valves, water supply lines (\uBC30\uAD00\uACF5\uC0AC).
- "exterior": If it shows exterior walls, facades, scaffolding, ceramic cladding, exterior panels, facade finishes (\uC678\uBCBD\uACF5\uC0AC).
- "windows": If it shows window panes, glazed doors, system double glazing, aluminum thermal frames, entrance glass doors (\uCC3D\uD638\uACF5\uC0AC).
- "all": If it shows a general whole-building facade, photo, rendering, or full schematic plan spanning all categories (\uC804\uCCB4\uACF5\uC815).

Provide:
1. "classification": One of the exact strings: "all" | "earthwork" | "foundation" | "roof" | "interior" | "mechanical" | "plumbing" | "exterior" | "windows"
2. "analysisReport": A markdown-formatted, beautifully structured analysis in Korean detailing what was detected in the blueprint (e.g., dimensions, materials, layout, or components), key estimating advice, and suggestions.

Return ONLY a JSON object matching this schema:
{
  "classification": "all" | "earthwork" | "foundation" | "roof" | "interior" | "mechanical" | "plumbing" | "exterior" | "windows",
  "analysisReport": "string (markdown in Korean)"
}`
        }
      ],
      config: {
        responseMimeType: "application/json"
      }
    });
    const text = response.text || "{}";
    const cleanedJson = text.replace(/```json/g, "").replace(/```/g, "").trim();
    const result = JSON.parse(cleanedJson);
    res.json(result);
  } catch (error) {
    console.error("Blueprint scan API error:", error);
    res.status(500).json({ error: formatGeminiError(error) });
  }
});
app.post("/api/convert-blueprint", async (req, res) => {
  try {
    const { mode, floorPlanImage, elevationImage, buildingImage, style = "modern", materials = "" } = req.body;
    if (mode === "blueprint-to-building") {
      if (!floorPlanImage && !elevationImage) {
        return res.status(400).json({ error: "\uD3C9\uBA74\uB3C4 \uB610\uB294 \uC785\uBA74\uB3C4 \uC774\uBBF8\uC9C0\uAC00 \uD544\uC694\uD569\uB2C8\uB2E4." });
      }
      const parts = [];
      if (floorPlanImage) {
        const fpMime = floorPlanImage.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/)?.[1] || "image/png";
        const fpData = floorPlanImage.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
        parts.push({
          inlineData: {
            mimeType: fpMime,
            data: fpData
          }
        });
      }
      if (elevationImage) {
        const elMime = elevationImage.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/)?.[1] || "image/png";
        const elData = elevationImage.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
        parts.push({
          inlineData: {
            mimeType: elMime,
            data: elData
          }
        });
      }
      parts.push({
        text: `You are an expert architectural AI renderer and professional design communicator. Analyze the uploaded blueprint(s) (Floor Plan and/or Elevation drawing).
Develop a highly descriptive architectural rendering prompt in English to generate a stunning, realistic, high-end 3D photo of the completed building.
Also, translate and compress this entire prompt and building concept into a professional Korean (\uD55C\uAD6D\uC5B4) instruction/explanation for YouTube creators, keeping it strictly under 900 characters (900\uC790 \uC774\uB0B4).

You MUST return a JSON object with this exact structure:
{
  "renderPrompt": "Stunning English rendering prompt describing style: '${style}', materials: '${materials}', photorealistic details, landscaping, and environment.",
  "renderPromptKorean": "\uC720\uD29C\uBE0C \uD06C\uB9AC\uC5D0\uC774\uD130\uC6A9 3D \uB3C4\uBA74 \uBCF5\uC6D0 \uD55C\uAE00 \uC124\uBA85\uC11C \uBC0F \uBA85\uB839\uBB38 (\uAC74\uCD95 \uB514\uC790\uC778, \uC790\uC7AC \uC694\uC57D, \uC2DC\uCCAD\uC790 \uC18C\uD1B5\uC6A9 \uC124\uBA85 \uD3EC\uD568, \uACF5\uBC31 \uD3EC\uD568 900\uC790 \uC774\uB0B4\uB85C \uD56D\uC0C1 \uC555\uCD95)"
}

Do NOT output markdown code blocks like \`\`\`json. Return ONLY the raw JSON string.`
      });
      const analysisResponse = await generateContentWithFallback({
        contents: { parts }
      });
      let renderPrompt = "";
      let renderPromptKorean = "";
      const rawText = analysisResponse.text?.trim() || "";
      console.log("[Blueprint API] Generated Raw Response:", rawText);
      try {
        const cleanedJson = rawText.replace(/```json/g, "").replace(/```/g, "").trim();
        const parsed = JSON.parse(cleanedJson);
        renderPrompt = parsed.renderPrompt || "";
        renderPromptKorean = parsed.renderPromptKorean || "";
      } catch (e) {
        renderPrompt = rawText || `A high-end modern 3D rendering of a building based on blueprints, architectural style: ${style}, materials: ${materials}, photorealistic, dramatic architectural lighting, sunny day.`;
        renderPromptKorean = `[AI \uB3C4\uBA74 \uBD84\uC11D \uBC0F \uBCF5\uC6D0 \uACB0\uACFC]
\uBCF8 \uB3C4\uBA74\uC740 ${style} \uC2A4\uD0C0\uC77C\uC744 \uBC14\uD0D5\uC73C\uB85C \uC124\uACC4\uB418\uC5C8\uC2B5\uB2C8\uB2E4. \uC0AC\uC6A9 \uAD8C\uC7A5 \uC790\uC7AC\uB85C\uB294 ${materials} \uB4F1\uC774 \uD3EC\uD568\uB418\uC5B4 \uC788\uC73C\uBA70, \uC785\uCCB4\uC801\uC778 3D \uB80C\uB354\uB9C1\uC744 \uD1B5\uD574 \uBAA8\uB358\uD558\uACE0 \uC138\uB828\uB41C \uC644\uC131 \uBAA8\uC2B5\uC744 \uD655\uC778\uD558\uC2E4 \uC218 \uC788\uC2B5\uB2C8\uB2E4. \uD06C\uB9AC\uC5D0\uC774\uD130\uB2D8\uAED8\uC11C\uB294 \uC774 \uB514\uC790\uC778 \uCF58\uC149\uD2B8\uB97C \uD65C\uC6A9\uD574 \uBA4B\uC9C4 \uACF5\uAC04\uC744 \uAC00\uC0C1 \uC124\uACC4\uD574\uBCF4\uC138\uC694.`;
      }
      if (!renderPromptKorean) {
        renderPromptKorean = `[AI \uB3C4\uBA74 \uBD84\uC11D \uBC0F \uBCF5\uC6D0 \uACB0\uACFC]
\uBCF8 \uB3C4\uBA74\uC740 ${style} \uC2A4\uD0C0\uC77C\uC744 \uBC14\uD0D5\uC73C\uB85C \uC124\uACC4\uB418\uC5C8\uC2B5\uB2C8\uB2E4. \uC0AC\uC6A9 \uAD8C\uC7A5 \uC790\uC7AC\uB85C\uB294 ${materials} \uB4F1\uC774 \uD3EC\uD568\uB418\uC5B4 \uC788\uC73C\uBA70, \uC785\uCCB4\uC801\uC778 3D \uB80C\uB354\uB9C1\uC744 \uD1B5\uD574 \uBAA8\uB358\uD558\uACE0 \uC138\uB828\uB41C \uC644\uC131 \uBAA8\uC2B5\uC744 \uD655\uC778\uD558\uC2E4 \uC218 \uC788\uC2B5\uB2C8\uB2E4. \uD06C\uB9AC\uC5D0\uC774\uD130\uB2D8\uAED8\uC11C\uB294 \uC774 \uB514\uC790\uC778 \uCF58\uC149\uD2B8\uB97C \uD65C\uC6A9\uD574 \uBA4B\uC9C4 \uACF5\uAC04\uC744 \uAC00\uC0C1 \uC124\uACC4\uD574\uBCF4\uC138\uC694.`;
      }
      if (renderPromptKorean.length > 900) {
        renderPromptKorean = renderPromptKorean.substring(0, 897) + "...";
      }
      const generatedBuildingBase64 = await generateImageWithFallback(renderPrompt, "16:9", "rendering", style, "\uC0C1\uC5C5\uC6A9 \uBE4C\uB529");
      return res.json({
        success: true,
        renderPrompt,
        renderPromptKorean,
        buildingImage: generatedBuildingBase64
      });
    } else if (mode === "building-to-blueprint") {
      if (!buildingImage) {
        return res.status(400).json({ error: "\uC644\uC131\uB41C \uAC74\uBB3C \uC804\uACBD \uC774\uBBF8\uC9C0\uAC00 \uD544\uC694\uD569\uB2C8\uB2E4." });
      }
      const bldMime = buildingImage.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/)?.[1] || "image/png";
      const bldData = buildingImage.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
      const analysisResponse = await generateContentWithFallback({
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: bldMime,
                data: bldData
              }
            },
            {
              text: `Analyze this architectural photo of a finished building. Describe its structure, number of levels/stories, facade, windows, shape, style, and outline layout very clearly.
You MUST write the final description in Korean (\uD55C\uAD6D\uC5B4). Keep it extremely professional, detailed yet compact, and strictly under 900 characters total (900\uC790 \uC774\uB0B4), so that a YouTube creator can understand and follow. DO NOT use English except for technical terms if absolutely necessary.`
            }
          ]
        }
      });
      const buildingDescription = analysisResponse.text?.trim() || "\uC644\uC131\uB41C \uD604\uB300\uC2DD \uAC74\uBB3C \uBD84\uC11D \uACB0\uACFC\uC785\uB2C8\uB2E4.";
      console.log("[Blueprint API] Building Description:", buildingDescription);
      const floorPlanPrompt = `A 2D high-precision detailed black and white formal architectural floor plan blueprint showing the layout of the rooms and walls. Clean flat 2D vector CAD style drawing, grid paper backdrop, architectural labels and measurement lines, clean and crisp draft lines, 2D orthographic plan perspective. STRICTLY NO hands, NO people, NO desks, NO pens, NO rollups, NO 3D angle. Only the flat blueprint drawing itself.`;
      const elevationPrompt = `A 2D high-precision detailed black and white architectural front elevation drawing (\uC785\uBA74\uB3C4) showing facade details, levels, doors, windows. Clean flat CAD design drafting lines, grid paper background, professional draft view. STRICTLY NO hands, NO people, NO desks, NO pens, NO rollups, NO 3D angle. Only the flat schematic drawing itself.`;
      const [generatedFloorPlan, generatedElevation] = await Promise.all([
        generateImageWithFallback(floorPlanPrompt, "4:3", "floorplan", "modern", "\uC0C1\uC5C5\uC6A9 \uBE4C\uB529"),
        generateImageWithFallback(elevationPrompt, "4:3", "elevation", "modern", "\uC0C1\uC5C5\uC6A9 \uBE4C\uB529")
      ]);
      return res.json({
        success: true,
        buildingDescription,
        floorPlanImage: generatedFloorPlan,
        elevationImage: generatedElevation
      });
    } else {
      return res.status(400).json({ error: "\uC62C\uBC14\uB974\uC9C0 \uC54A\uC740 \uBAA8\uB4DC \uC120\uD0DD\uC785\uB2C8\uB2E4." });
    }
  } catch (error) {
    console.error("[Blueprint API] Conversion error:", error);
    res.status(500).json({ error: formatGeminiError(error) });
  }
});
async function generateImageWithFallback(prompt, aspectRatio, fallbackType, style, bType) {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-lite-image",
      contents: { parts: [{ text: prompt }] },
      config: {
        imageConfig: {
          aspectRatio
        }
      }
    });
    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
  } catch (err) {
    console.warn(`[Gemini Image] Failed to generate image for prompt: "${prompt}". Error:`, err.message || err);
  }
  const s = (style || "modern").toLowerCase();
  const bt = (bType || "\uC0C1\uC5C5\uC6A9 \uBE4C\uB529").toLowerCase();
  if (fallbackType === "rendering") {
    if (bt.includes("\uC8FC\uD0DD") || bt.includes("\uBE4C\uB77C") || bt.includes("\uD558\uC6B0\uC2A4")) {
      if (s.includes("traditional") || s.includes("\uD55C\uC625")) {
        return "https://images.unsplash.com/photo-1548115184-bc62e3d6295b?auto=format&fit=crop&w=1200&q=80";
      }
      return "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80";
    }
    if (s.includes("industrial")) {
      return "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1200&q=80";
    }
    return "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1200&q=80";
  }
  if (fallbackType === "floorplan") {
    return "https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=1200&q=80";
  }
  return "https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1200&q=80";
}
app.post("/api/ai-build-generator", async (req, res) => {
  try {
    const { prompt, refImage } = req.body;
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "\uAC74\uCD95 \uC694\uCCAD \uD504\uB86C\uD504\uD2B8\uAC00 \uD544\uC694\uD569\uB2C8\uB2E4." });
    }
    console.log("[AI Build Generator] User Prompt:", prompt);
    if (refImage) {
      console.log("[AI Build Generator] Reference Image received (length):", refImage.length);
    }
    let imagePart = null;
    if (refImage && typeof refImage === "string" && refImage.startsWith("data:")) {
      const match = refImage.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        imagePart = {
          inlineData: {
            mimeType: match[1],
            data: match[2]
          }
        };
      }
    }
    let parsePrompt = `You are an expert architectural structure extractor.
Analyze this user's natural language request about a building they want to build:
"${prompt}"

${imagePart ? "An attached design reference photo is provided. Carefully analyze the visual design, shapes, materials, style (modern, classic, traditional Korean etc.), and overall aesthetic of this photo." : ""}

Extract the parameters and generate professional prompts into a JSON object matching this schema:
{
  "siteAreaPyeong": number (extracted site pyeong area, e.g. 200),
  "footprintAreaPyeong": number (extracted footprint pyeong area, e.g. 100),
  "floors": number (extracted number of stories, e.g. 10),
  "siteAreaSqm": number (convert pyeong to sqm by multiplying by 3.3058),
  "footprintAreaSqm": number (convert pyeong to sqm by multiplying by 3.3058),
  "totalFloorAreaSqm": number (footprintAreaSqm * floors),
  "buildingType": "\uC0C1\uC5C5\uC6A9 \uBE4C\uB529" | "\uB2E8\uB3C5 \uC8FC\uD0DD" | "\uC8FC\uC0C1\uBCF5\uD569" | "\uC624\uD53C\uC2A4\uD154" | "\uCC3D\uACE0" | "\uAE30\uD0C0",
  "architecturalStyle": "modern" | "classic" | "traditional Korean" | "futuristic" | "industrial",
  "renderingPrompt": "An incredibly rich, beautiful, English text-to-image prompt to generate a stunning 16:9 3D exterior rendering of this building. ${imagePart ? "Describe the facade materials, styles, windows, and design elements analyzed from the reference photo so the generator mimics its visual identity." : "Include lighting, weather, environmental landscaping, and specific style details."}",
  "floorPlanPrompt": "An incredibly detailed English prompt to generate a professional black-and-white 2D CAD floor plan blueprint (4:3 aspect ratio). Keep draft lines clean with grid backdrop and room labels. STRICTLY specify 2D flat layout directly on a solid background, and ABSOLUTELY NO hands, NO people, NO desks, NO 3D angles, NO pens, NO rollups.",
  "elevationPrompt": "An incredibly detailed English prompt to generate a professional black-and-white 2D CAD elevation blueprint showing levels and windows. STRICTLY specify 2D flat layout directly on a solid background, and ABSOLUTELY NO hands, NO people, NO desks, NO 3D angles, NO pens, NO rollups.",
  "explanation": "A professional Korean explanation summarizing the design concept, calculation of building coverage ratio (\uAC74\uD3D0\uC728 = footprintArea / siteArea * 100) and floor area ratio (\uC6A9\uC801\uB960 = totalFloorArea / siteArea * 100), and key structural/legal recommendations for this scale. Keep the entire explanation strictly under 900 Korean characters (900\uC790 \uC774\uB0B4) and extremely polished for YouTube creators to follow easily. ${imagePart ? "Explicitly mention how the reference photo design style was incorporated." : ""}"
}

Return ONLY this JSON object. No other text or markdown block wrappers.`;
    const parts = [];
    if (imagePart) {
      parts.push(imagePart);
    }
    parts.push({ text: parsePrompt });
    const analysisResponse = await generateContentWithFallback({
      contents: { parts },
      config: { responseMimeType: "application/json" }
    });
    const parsedJsonText = analysisResponse.text?.trim() || "{}";
    let parsedSpecs;
    try {
      parsedSpecs = JSON.parse(parsedJsonText);
    } catch (e) {
      console.error("[AI Build Generator] Failed to parse JSON response:", parsedJsonText);
      parsedSpecs = {
        siteAreaPyeong: 200,
        footprintAreaPyeong: 100,
        floors: 10,
        siteAreaSqm: 661.16,
        footprintAreaSqm: 330.58,
        totalFloorAreaSqm: 3305.8,
        buildingType: "\uC0C1\uC5C5\uC6A9 \uBE4C\uB529",
        architecturalStyle: "modern",
        renderingPrompt: "A high-end modern 10-story commercial building rendering, realistic, daytime, architectural photography, 16:9.",
        floorPlanPrompt: "Professional 2D black and white CAD floor plan blueprint of a building.",
        elevationPrompt: "Professional 2D black and white CAD elevation blueprint of a building.",
        explanation: "200\uD3C9 \uB300\uC9C0\uC5D0 \uBC14\uB2E5\uBA74\uC801 100\uD3C9, 10\uCE35 \uB192\uC774\uC758 \uC0C1\uAC00\uC6A9 \uBE4C\uB529 \uC124\uACC4\uC548\uC785\uB2C8\uB2E4. \uAC74\uD3D0\uC728 50% \uBC0F \uC6A9\uC801\uB960 500%\uB85C \uBC95\uC801 \uAE30\uC900\uC5D0 \uC900\uC218\uD558\uC5EC \uCD5C\uB300 \uD6A8\uC728\uC758 \uBA74\uC801\uC744 \uAD6C\uC0C1\uD558\uC600\uC2B5\uB2C8\uB2E4."
      };
    }
    console.log("[AI Build Generator] Parsed Specs:", parsedSpecs);
    const [buildingImage, floorPlanImage, elevationImage] = await Promise.all([
      generateImageWithFallback(parsedSpecs.renderingPrompt, "16:9", "rendering", parsedSpecs.architecturalStyle, parsedSpecs.buildingType),
      generateImageWithFallback(parsedSpecs.floorPlanPrompt, "4:3", "floorplan", parsedSpecs.architecturalStyle, parsedSpecs.buildingType),
      generateImageWithFallback(parsedSpecs.elevationPrompt, "4:3", "elevation", parsedSpecs.architecturalStyle, parsedSpecs.buildingType)
    ]);
    return res.json({
      success: true,
      parsedSpecs,
      buildingImage,
      floorPlanImage,
      elevationImage
    });
  } catch (error) {
    console.error("[AI Build Generator] Error:", error);
    res.status(500).json({ error: formatGeminiError(error) });
  }
});
app.post("/api/ai-render-orbit", async (req, res) => {
  try {
    const { buildingType, style, floors, yaw, pitch, materials } = req.body;
    let yawPhrase = "front perspective view";
    const normalizedYaw = (yaw % 360 + 360) % 360;
    if (normalizedYaw >= 22.5 && normalizedYaw < 67.5) {
      yawPhrase = "three-quarter right perspective angle view";
    } else if (normalizedYaw >= 67.5 && normalizedYaw < 112.5) {
      yawPhrase = "sharp right side profile view";
    } else if (normalizedYaw >= 112.5 && normalizedYaw < 157.5) {
      yawPhrase = "back right rear perspective view";
    } else if (normalizedYaw >= 157.5 && normalizedYaw < 202.5) {
      yawPhrase = "direct back rear view";
    } else if (normalizedYaw >= 202.5 && normalizedYaw < 247.5) {
      yawPhrase = "back left rear perspective view";
    } else if (normalizedYaw >= 247.5 && normalizedYaw < 292.5) {
      yawPhrase = "sharp left side profile view";
    } else if (normalizedYaw >= 292.5 && normalizedYaw < 337.5) {
      yawPhrase = "three-quarter left perspective angle view";
    }
    let pitchPhrase = "eye-level architectural photography from the ground";
    if (pitch > 8 && pitch <= 25) {
      pitchPhrase = "elevated aerial drone photography looking down";
    } else if (pitch > 25) {
      pitchPhrase = "high-angle birds-eye view architectural rendering looking down";
    } else if (pitch < -8) {
      pitchPhrase = "dramatic low-angle hero shot looking up";
    }
    const mat = materials || "modern glass, steel, architectural concrete";
    const prompt = `A premium 3D exterior architectural rendering of a ${floors || 5}-story ${buildingType || "commercial building"} in a ${style || "modern"} style. Viewed from a ${yawPhrase} at an ${pitchPhrase}. Features high-end materials like ${mat}. Professional architectural photography, beautiful exterior landscaping, photorealistic global illumination, 16:9 aspect ratio.`;
    console.log("[AI Render Orbit] Generated Prompt:", prompt);
    const imageUrl = await generateImageWithFallback(prompt, "16:9", "rendering", style, buildingType);
    return res.json({
      success: true,
      imageUrl,
      prompt
    });
  } catch (error) {
    console.error("[AI Render Orbit] Error:", error);
    res.status(500).json({ error: error.message || "Failed to render orbit" });
  }
});
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await (0, import_vite.createServer)({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = import_path.default.join(process.cwd(), "dist");
    app.use(import_express.default.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(import_path.default.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}
startServer();
//# sourceMappingURL=server.cjs.map
