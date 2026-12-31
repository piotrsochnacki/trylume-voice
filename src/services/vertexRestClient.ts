export interface VertexServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedToken: string | null = null;
let cachedTokenExp = 0;

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlEncodeJson(obj: unknown): string {
  return base64UrlEncodeBytes(new TextEncoder().encode(JSON.stringify(obj)));
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function getAccessToken(sa: VertexServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedTokenExp - 120 > now) {
    return cachedToken;
  }
  const unsigned = `${base64UrlEncodeJson({ alg: "RS256", typ: "JWT" })}.${base64UrlEncodeJson({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const jwt = `${unsigned}.${base64UrlEncodeBytes(new Uint8Array(sig))}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(jwt)}`,
  });
  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`Vertex OAuth2 HTTP ${res.status}: ${raw.slice(0, 160)}`);
  }
  const tok = JSON.parse(raw) as { access_token?: string; expires_in?: number };
  if (!tok.access_token) {
    throw new Error("Vertex OAuth2 missing access_token");
  }
  cachedToken = tok.access_token;
  cachedTokenExp = now + Number(tok.expires_in || 3600);
  return cachedToken;
}

const MODEL_ALIASES: Record<string, string> = {
  "gemini-2.5-flash": "gemini-3.8-flash",
  "gemini-2.5-flash-lite": "gemini-3.5-flash-lite",
  "gemini-3.6-flash": "gemini-3.8-flash",
};

function normalizeContents(contents: unknown): Array<Record<string, unknown>> {
  if (typeof contents === "string") {
    return [{ role: "user", parts: [{ text: contents }] }];
  }
  if (Array.isArray(contents)) {
    if (contents.length === 0) return [];
    const first = contents[0] as Record<string, unknown>;
    if (first && typeof first === "object" && "parts" in first) {
      return contents as Array<Record<string, unknown>>;
    }
    return [{ role: "user", parts: contents }];
  }
  if (contents && typeof contents === "object") {
    return [contents as Record<string, unknown>];
  }
  return [{ role: "user", parts: [{ text: String(contents ?? "") }] }];
}

export function createVertexRestClient(saJson: string) {
  const sa = JSON.parse(saJson) as VertexServiceAccount;

  return {
    models: {
      async generateContent(params: {
        model: string;
        contents: unknown;
        config?: Record<string, unknown>;
      }) {
        const accessToken = await getAccessToken(sa);
        const resolvedModel = MODEL_ALIASES[params.model] || params.model;
        const endpoint = `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(
          sa.project_id
        )}/locations/global/publishers/google/models/${encodeURIComponent(resolvedModel)}:generateContent`;

        const cfg = params.config || {};
        const generationConfig: Record<string, unknown> = {};
        if (cfg.temperature !== undefined) generationConfig.temperature = cfg.temperature;
        if (cfg.topP !== undefined) generationConfig.topP = cfg.topP;
        if (cfg.maxOutputTokens !== undefined) generationConfig.maxOutputTokens = cfg.maxOutputTokens;
        if (cfg.responseMimeType !== undefined) generationConfig.responseMimeType = cfg.responseMimeType;
        if (cfg.responseSchema !== undefined) generationConfig.responseSchema = cfg.responseSchema;
        if (cfg.thinkingConfig !== undefined) generationConfig.thinkingConfig = cfg.thinkingConfig;

        const body: Record<string, unknown> = {
          contents: normalizeContents(params.contents),
          generationConfig,
        };

        if (cfg.systemInstruction) {
          body.systemInstruction =
            typeof cfg.systemInstruction === "string"
              ? { parts: [{ text: cfg.systemInstruction }] }
              : cfg.systemInstruction;
        }

        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(body),
        });

        const raw = await res.text();
        if (!res.ok) {
          throw new Error(`Vertex ${resolvedModel} HTTP ${res.status}: ${raw.slice(0, 240)}`);
        }

        const data = JSON.parse(raw) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
        };

        const text =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || "")
            .join("")
            .trim() || "";

        return {
          text,
          usageMetadata: data.usageMetadata,
          candidates: data.candidates,
        };
      },
    },
  };
}
