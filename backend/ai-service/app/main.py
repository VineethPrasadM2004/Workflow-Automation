from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
import pandas as pd
import numpy as np

import json
import logging
import os
import re
from pathlib import Path
import urllib.parse
import urllib.request
import urllib.error
from typing import Any, Optional


app = FastAPI(title="FlowOps AI Service", version="1.0.0")

logger = logging.getLogger("flowops.ai_service")
if not logging.getLogger().handlers:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
logger.setLevel(logging.INFO)

def _openai_compat_chat_generate(
    *,
    base_url: str,
    api_key: str,
    model: str,
    prompt_text: str,
    temperature: float = 0.2,
    max_output_tokens: int = 2048,
    http_timeout: int = 90,
    extra_headers: Optional[dict[str, str]] = None,
) -> str:
    """
    Call OpenAI-compatible /chat/completions endpoint.
    Works for Groq and OpenRouter (OpenAI-ish APIs).
    """
    url = base_url.rstrip("/") + "/chat/completions"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
        **(extra_headers or {}),
    }
    payload: dict[str, Any] = {
        "model": model,
        "messages": [{"role": "user", "content": prompt_text}],
        "temperature": temperature,
        "max_tokens": int(max_output_tokens),
        "stream": False,
    }
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=http_timeout) as resp:
            body = resp.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        try:
            err_body = e.read().decode("utf-8")
        except Exception:
            err_body = ""
        raise RuntimeError(f"OpenAI-compatible request failed: HTTP {e.code} {e.reason}. {err_body}".strip()) from e
    except Exception as e:
        raise RuntimeError(f"OpenAI-compatible request failed: {e}") from e

    try:
        parsed = json.loads(body)
    except Exception as e:
        raise RuntimeError(f"OpenAI-compatible response was not JSON: {e}") from e
    if isinstance(parsed, dict) and isinstance(parsed.get("error"), dict):
        raise RuntimeError(f"OpenAI-compatible API error: {parsed.get('error')}")
    choices = parsed.get("choices") if isinstance(parsed, dict) else None
    if not isinstance(choices, list) or not choices:
        raise RuntimeError("OpenAI-compatible response had no choices")
    c0 = choices[0] if isinstance(choices[0], dict) else {}
    msg = c0.get("message") if isinstance(c0, dict) else None
    content = msg.get("content") if isinstance(msg, dict) else None
    if isinstance(content, str) and content.strip():
        return content.strip()
    # Some providers may return text in `delta` or `text` (non-standard). Surface keys.
    raise RuntimeError(f"OpenAI-compatible response had empty content. choice_keys={list(c0.keys())!r}")


@app.exception_handler(Exception)
async def _unhandled_exception_handler(_request: Request, exc: Exception):
    # Never return bare "Internal Server Error" – return JSON so callers can debug.
    return JSONResponse(status_code=500, content={"error": "UNHANDLED_EXCEPTION", "message": str(exc)})


def _load_backend_env_if_missing() -> None:
    """
    Local dev helper:
    If GEMINI_* env vars aren't already present, load them from backend/.env.
    This keeps `python -m uvicorn ...` from failing with generic 500s.
    """
    if os.getenv("GEMINI_API_KEY"):
        return

    # backend/ai-service/app/main.py -> backend/.env
    env_path = Path(__file__).resolve().parents[2] / ".env"
    if not env_path.exists():
        return

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if not os.getenv(k):
            os.environ[k] = v


_load_backend_env_if_missing()


class ForecastRequest(BaseModel):
    series: list[float]


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-service"}


@app.post("/forecast/mean")
def forecast_mean(payload: ForecastRequest):
    values = np.array(payload.series, dtype=float)
    frame = pd.DataFrame({"value": values})
    return {
        "mean": float(frame["value"].mean()),
        "count": int(frame["value"].shape[0]),
    }


class ExecutionLite(BaseModel):
    id: str
    startedAt: str | None = None
    status: str | None = None
    workflowName: str | None = None


class AnomalyExplainRequest(BaseModel):
    service: str
    occurredAt: str
    severity: str
    expectedCost: float
    actualCost: float
    environment: str | None = None
    team: str | None = None
    correlatedExecutions: list[ExecutionLite] = []


@app.post("/finops/anomaly/explain")
def finops_anomaly_explain(payload: AnomalyExplainRequest):
    expected = max(1.0, float(payload.expectedCost))
    actual = float(payload.actualCost)
    deviation_pct = (actual - expected) / expected * 100.0

    severity = payload.severity.lower().strip()
    if severity not in ("low", "medium", "high"):
        severity = "medium"

    # Deterministic-ish "AI" that can later be swapped for real LLM calls.
    drivers = []
    if deviation_pct >= 80:
        drivers.append("Sudden scaling/traffic surge above baseline")
    if payload.service in ("EKS", "EC2") and deviation_pct >= 40:
        drivers.append("Compute capacity increase or node autoscaling")
    if payload.service in ("RDS", "OpenSearch") and deviation_pct >= 30:
        drivers.append("Storage/IO growth or instance class drift")
    if payload.environment == "prod":
        drivers.append("Production workload amplification")
    if not drivers:
        drivers = ["Spend moved outside expected band for this service"]

    exec_note = ""
    if payload.correlatedExecutions:
        exec_note = f" Correlated executions: {', '.join([e.id for e in payload.correlatedExecutions[:3]])}."

    explanation = (
        f"{payload.service} spend deviated by {deviation_pct:.0f}% vs expected. "
        f"Severity={severity}. Likely drivers: {', '.join(drivers)}.{exec_note}"
    )

    next_actions = [
        "Check deployments and configuration changes during the anomaly window",
        "Review workflow executions that correlate with the spike (batch jobs, retries, fan-out)",
        "Inspect service-level metrics (requests, CPU/memory, I/O) and autoscaling events",
    ]
    if payload.service in ("S3", "CloudFront"):
        next_actions.append("Verify data egress/caching behavior and compression policies")
    if payload.service in ("RDS", "OpenSearch"):
        next_actions.append("Check storage growth, query load, and instance sizing")

    confidence = 0.78 if severity == "high" else 0.7 if severity == "medium" else 0.62
    return {
        "explanation": explanation,
        "confidence": float(confidence),
        "drivers": drivers,
        "nextActions": next_actions,
        "model": "flowops-finops-fastapi-v1",
    }


class RecommendationEnrichRequest(BaseModel):
    type: str
    title: str
    message: str
    service: str
    priority: str
    estimatedSavings: float
    environment: str | None = None
    team: str | None = None
    relatedExecution: ExecutionLite | None = None


@app.post("/finops/recommendation/enrich")
def finops_recommendation_enrich(payload: RecommendationEnrichRequest):
    priority = payload.priority.lower().strip()
    if priority not in ("low", "medium", "high"):
        priority = "medium"

    steps = [
        "Identify affected resources and confirm utilization over the last 7–14 days",
        "Simulate the change in a non-production environment (or during off-peak hours)",
        "Apply the change incrementally and monitor cost + performance KPIs",
        "Add a guardrail workflow to prevent recurrence (budgets/anomaly alerts)",
    ]

    if payload.type in ("idle-resource", "idle resource"):
        steps.insert(1, "Stop resources outside business hours and validate no critical dependencies")
    if payload.type in ("overprovisioning", "over-provisioning"):
        steps.insert(1, "Right-size one tier down and validate latency/error budgets")

    exec_hint = ""
    if payload.relatedExecution is not None:
        exec_hint = f" Related execution: {payload.relatedExecution.id}."

    summary = (
        f"{payload.title} ({payload.service}) can save about ${payload.estimatedSavings:.0f}/mo. "
        f"Priority={priority}.{exec_hint}"
    )

    risk_level = "high" if priority == "high" else "medium" if priority == "medium" else "low"
    confidence = 0.8 if priority == "high" else 0.72 if priority == "medium" else 0.64

    return {
        "summary": summary,
        "steps": steps,
        "riskLevel": risk_level,
        "confidence": float(confidence),
        "model": "flowops-finops-fastapi-v1",
    }


# -----------------------------
# Builder AI (Gemini 2.5 Flash + Groq/OpenRouter fallbacks)
# -----------------------------

_LEGACY_LOCAL_AI_PROVIDERS = frozenset({"phi3", "phi4", "ollama"})


def _coerce_cloud_ai_provider(name: str | None) -> str:
    """Deprecated local Ollama/Phi routes are treated as Gemini (cloud stack + API fallbacks)."""
    s = (name or "gemini").strip().lower()
    if s in _LEGACY_LOCAL_AI_PROVIDERS:
        return "gemini"
    return s


ALLOWED_NODEKINDS: list[dict[str, str]] = [
    # Cloud
    {"nodeKindId": "aws-api-gateway", "label": "API Gateway", "shape": "rectangle"},
    {"nodeKindId": "aws-lambda", "label": "Lambda", "shape": "rectangle"},
    {"nodeKindId": "aws-ecs", "label": "ECS Service", "shape": "rectangle"},
    {"nodeKindId": "aws-s3", "label": "S3 Bucket", "shape": "cylinder"},
    {"nodeKindId": "gcp-cloud-run", "label": "Cloud Run", "shape": "rectangle"},
    {"nodeKindId": "azure-functions", "label": "Azure Functions", "shape": "rectangle"},
    # Data
    {"nodeKindId": "postgres", "label": "PostgreSQL", "shape": "cylinder"},
    {"nodeKindId": "mysql", "label": "MySQL", "shape": "cylinder"},
    {"nodeKindId": "redis", "label": "Redis", "shape": "rectangle"},
    {"nodeKindId": "kafka", "label": "Kafka", "shape": "rectangle"},
    {"nodeKindId": "rabbitmq", "label": "RabbitMQ", "shape": "rectangle"},
    # App
    {"nodeKindId": "nextjs", "label": "Next.js", "shape": "rectangle"},
    {"nodeKindId": "react", "label": "React", "shape": "rectangle"},
    {"nodeKindId": "nodejs", "label": "Node.js API", "shape": "rectangle"},
    {"nodeKindId": "fastify", "label": "Fastify", "shape": "rectangle"},
    # Security / Observability / DevOps
    {"nodeKindId": "oauth", "label": "OAuth/OIDC", "shape": "rectangle"},
    {"nodeKindId": "waf", "label": "WAF", "shape": "rectangle"},
    {"nodeKindId": "prometheus", "label": "Prometheus", "shape": "rectangle"},
    {"nodeKindId": "grafana", "label": "Grafana", "shape": "rectangle"},
    {"nodeKindId": "github-actions", "label": "GitHub Actions", "shape": "rectangle"},
    {"nodeKindId": "kubernetes", "label": "Kubernetes", "shape": "rectangle"},
]

# UML Class diagrams use a dedicated node kind; everything else is represented as UML classes.
UML_ALLOWED_NODEKINDS: list[dict[str, str]] = [
    {"nodeKindId": "uml-class", "label": "Class", "shape": "rectangle"},
    {"nodeKindId": "uml-table", "label": "Table", "shape": "rectangle"},
    {"nodeKindId": "uml-interface", "label": "Interface", "shape": "rectangle"},
    {"nodeKindId": "uml-abstract", "label": "Abstract Class", "shape": "rectangle"},
    {"nodeKindId": "uml-enum", "label": "Enum", "shape": "rectangle"},
    {"nodeKindId": "uml-note", "label": "Note", "shape": "rectangle"},
    {"nodeKindId": "uml-package", "label": "Package", "shape": "rectangle"},
    {"nodeKindId": "uml-entity", "label": "Entity", "shape": "rectangle"},
    {"nodeKindId": "uml-value-object", "label": "Value Object", "shape": "rectangle"},
    {"nodeKindId": "uml-service", "label": "Service", "shape": "rectangle"},
    {"nodeKindId": "uml-repository", "label": "Repository", "shape": "rectangle"},
]

# Strict domain mode: only core domain nouns (no persistence / application services).
UML_DOMAIN_ALLOWED_NODEKINDS: list[dict[str, str]] = [
    {"nodeKindId": "uml-entity", "label": "Entity", "shape": "rectangle"},
    {"nodeKindId": "uml-enum", "label": "Enum", "shape": "rectangle"},
    {"nodeKindId": "uml-note", "label": "Note", "shape": "rectangle"},
    {"nodeKindId": "uml-package", "label": "Package", "shape": "rectangle"},
]

UML_DATABASE_ALLOWED_NODEKINDS: list[dict[str, str]] = [
    {"nodeKindId": "uml-table", "label": "Table", "shape": "rectangle"},
    {"nodeKindId": "uml-enum", "label": "Enum", "shape": "rectangle"},
    {"nodeKindId": "uml-note", "label": "Note", "shape": "rectangle"},
    {"nodeKindId": "uml-package", "label": "Package", "shape": "rectangle"},
]


def _is_uml_like_diagram_type(diagram_type: str | None) -> bool:
    d = str(diagram_type or "").strip().lower()
    return d in ("class_uml", "domain_class_diagram", "database_schema")


def _uml_allowed_catalog(diagram_type: str) -> list[dict[str, str]]:
    d = str(diagram_type or "").strip().lower()
    if d == "domain_class_diagram":
        return UML_DOMAIN_ALLOWED_NODEKINDS
    if d == "database_schema":
        return UML_DATABASE_ALLOWED_NODEKINDS
    if d == "class_uml":
        return UML_ALLOWED_NODEKINDS
    return ALLOWED_NODEKINDS


def _normalize_custom_node_kind_id(node_kind_id: str, diagram_type: str) -> str:
    """
    Architecture vs class diagrams use different custom-node namespaces so workflow generation stays consistent:
    - architecture_system: custom-arch-<slug> (infra / C4-style building blocks; never uml-* or custom-uml-*).
    - class_uml: custom-uml-<slug> (UML-only extensions; never custom-arch-*).
    Legacy outputs using plain custom-* are mapped onto the correct prefix for the active diagramType.
    """
    s = (node_kind_id or "").strip()
    if not s:
        return s
    d = str(diagram_type or "").strip().lower()
    if _is_uml_like_diagram_type(d):
        if s.startswith("custom-arch-"):
            return "custom-uml-" + s[12:]
        if s.startswith("custom-uml-"):
            return s
        if s.startswith("custom-") and not s.startswith("custom-uml-"):
            return "custom-uml-" + s[len("custom-") :]
        return s
    # architecture (default)
    if s.startswith("custom-uml-"):
        return "custom-arch-" + s[len("custom-uml-") :]
    if s.startswith("custom-arch-"):
        return s
    if s.startswith("custom-") and not s.startswith("custom-arch-"):
        return "custom-arch-" + s[len("custom-") :]
    return s


def _catalog_architecture_node_label_rules() -> str:
    """Catalog + custom rules for architecture_system (distinct from UML class diagrams)."""
    lines = [
        "Architecture node catalog rule (mandatory for allowed kinds):",
        '- For every node whose nodeKindId appears in the allowed list JSON, set nodes[i].label EXACTLY equal to that object\'s "label" field (the catalog display name).',
        '- Do not invent alternate titles (for example use PostgreSQL not Task DB when nodeKindId is postgres).',
        '- When using a catalog nodeKindId, also set shape to that entry\'s shape when you output shape.',
        "- For infrastructure not covered by the catalog, use nodeKindId custom-arch-<kebab-slug> (e.g. custom-arch-stripe-webhook-ingress).",
        "- Architecture custom nodes are technology / workflow building blocks: prefer node.config (techKey, techSlug, accent, styleVariant) and a shape that matches the role (cylinder for data stores, rectangle for services, etc.).",
        "- Do NOT output node.uml or edge.uml on architecture_system diagrams (UML metadata is class-diagram only).",
        "- Never use uml-* or custom-uml-* nodeKindIds on architecture_system diagrams.",
    ]
    return "\n".join(lines)


def _strip_markdown_fences(text: str) -> str:
    cleaned = text.strip().lstrip("\ufeff")
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE).strip()
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    return cleaned


def _parse_json_from_model_text(text: str) -> Any:
    """
    Parse JSON output from Gemini.

    Strategy:
    1) Try to parse the entire cleaned string.
    2) If that fails, try decoding an outermost JSON value, but only accept it if it consumes
       the entire trimmed string. This prevents returning a nested partial object/array.
    """
    s = _strip_markdown_fences(text)
    if not s:
        logger.warning("model_json_parse_failed: empty model output after fence strip")
        raise ValueError("Empty model output")

    try:
        return json.loads(s)
    except json.JSONDecodeError:
        pass

    decoder = json.JSONDecoder()
    for i, c in enumerate(s):
        if c not in "{[":
            continue
        try:
            value, _end = decoder.raw_decode(s, i)
            # Allow trailing whitespace; reject trailing non-whitespace (e.g. two JSON blobs).
            if not s[_end:].strip():
                return value
        except json.JSONDecodeError:
            continue

    def _try_close_truncated_json(raw: str) -> Any:
        """
        Best-effort repair for truncation at the very end of a JSON object/array:
        - Locate the first '{' or '['
        - Track braces/brackets while respecting JSON strings and escapes
        - Append the required closing tokens and attempt json.loads
        """
        start = None
        for idx, ch in enumerate(raw):
            if ch in "{[":
                start = idx
                break
        if start is None:
            raise ValueError("No JSON start")

        in_str = False
        esc = False
        brace = 0
        bracket = 0
        for ch in raw[start:]:
            if in_str:
                if esc:
                    esc = False
                    continue
                if ch == "\\":
                    esc = True
                    continue
                if ch == '"':
                    in_str = False
                continue
            else:
                if ch == '"':
                    in_str = True
                    continue
                if ch == "{":
                    brace += 1
                elif ch == "}":
                    brace = max(0, brace - 1)
                elif ch == "[":
                    bracket += 1
                elif ch == "]":
                    bracket = max(0, bracket - 1)

        # If we ended inside a string, we cannot safely repair (would require guessing).
        if in_str:
            logger.warning("model_json_parse_failed: truncated inside JSON string (len=%s)", len(raw))
            raise ValueError("Truncated inside JSON string")

        fixed = raw[start:].rstrip()
        fixed += ("]" * bracket) + ("}" * brace)
        return json.loads(fixed)

    # Last-chance: try a deterministic close-out if output was truncated at the end.
    try:
        return _try_close_truncated_json(s)
    except Exception:
        pass

    preview = s[:300] + ("…" if len(s) > 300 else "")
    logger.warning("model_json_parse_failed: could not decode outer JSON (len=%s): %s", len(s), preview)
    raise ValueError(f"Could not parse a complete outer JSON object/array. Preview: {preview!r}")


def _gemini_generate(
    model: str,
    prompt_text: str,
    *,
    temperature: float = 0.3,
    max_output_tokens: int = 2048,
    response_mime_type: Optional[str] = None,
    http_timeout: int = 90,
) -> str:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("Missing GEMINI_API_KEY in environment")

    safe_model = model.strip()
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(safe_model)}:generateContent?key={urllib.parse.quote(api_key)}"
    )

    gen_cfg: dict[str, Any] = {"temperature": temperature, "maxOutputTokens": max_output_tokens}
    if response_mime_type:
        # Forces syntactically valid JSON (avoids broken strings / trailing commas from prose mode).
        gen_cfg["responseMimeType"] = response_mime_type

    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt_text}]}],
        "generationConfig": gen_cfg,
    }

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})

    try:
        with urllib.request.urlopen(req, timeout=http_timeout) as resp:
            body = resp.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        # Preserve HTTP status code in the message for the caller to map to 429, etc.
        try:
            err_body = e.read().decode("utf-8")
        except Exception:
            err_body = ""
        raise RuntimeError(f"Gemini request failed: HTTP {e.code} {e.reason}. {err_body}".strip()) from e
    except Exception as e:
        raise RuntimeError(f"Gemini request failed: {e}") from e

    try:
        parsed = json.loads(body)
    except Exception as e:
        raise RuntimeError(f"Gemini response was not JSON: {e}") from e

    if isinstance(parsed, dict) and "error" in parsed:
        raise RuntimeError(f"Gemini API error: {parsed.get('error')}")

    candidates = parsed.get("candidates") or []
    if not candidates:
        pf = parsed.get("promptFeedback")
        raise RuntimeError(f"Gemini returned no candidates. promptFeedback={pf!r}")

    c0 = candidates[0]
    finish = c0.get("finishReason")
    content = c0.get("content") or {}
    parts = content.get("parts") or []
    chunks: list[str] = []
    for p in parts:
        if isinstance(p, dict) and isinstance(p.get("text"), str):
            chunks.append(p["text"])
    text_out = "".join(chunks).strip()
    if text_out:
        return text_out

    # JSON MIME mode sometimes leaves text empty when blocked or malformed; surface metadata.
    safety = c0.get("safetyRatings")
    raise RuntimeError(
        "Gemini returned no text in content parts. "
        f"finishReason={finish!r} safetyRatings={safety!r} raw_keys={list(c0.keys())!r}"
    )


def _ollama_generate(
    model: str,
    prompt_text: str,
    *,
    temperature: float = 0.2,
    max_output_tokens: int = 2048,
    http_timeout: int = 180,
) -> str:
    """
    Local models via Ollama (/api/generate, streamed JSON). Builder routes use Gemini
    with Groq/OpenRouter fallbacks instead; this helper is kept for optional local tooling.
    """
    base = os.getenv("OLLAMA_BASE_URL", "http://ollama:11434").rstrip("/")
    url = f"{base}/api/generate"
    payload = {
        "model": model,
        "prompt": prompt_text,
        "stream": True,
        "format": "json",
        "options": {
            "temperature": temperature,
            # num_predict is the output token budget in Ollama
            "num_predict": max_output_tokens,
        },
    }
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    chunks: list[str] = []
    try:
        with urllib.request.urlopen(req, timeout=http_timeout) as resp:
            for raw_line in resp:
                try:
                    line = raw_line.decode("utf-8").strip()
                    if not line:
                        continue
                    j = json.loads(line)
                    if isinstance(j, dict) and isinstance(j.get("response"), str):
                        chunks.append(j["response"])
                    if j.get("done") is True:
                        break
                except Exception:
                    continue
    except urllib.error.HTTPError as e:
        try:
            err_body = e.read().decode("utf-8")
        except Exception:
            err_body = ""
        raise RuntimeError(f"Ollama request failed: HTTP {e.code} {e.reason}. {err_body}".strip()) from e
    except Exception as e:
        raise RuntimeError(f"Ollama request failed: {e}") from e

    out = "".join(chunks).strip()
    if not out:
        raise RuntimeError("Ollama returned empty response")
    return out


def _llm_strict_json_once(
    prompt: str,
    *,
    max_output_tokens: int = 8192,
    http_timeout: int = 180,
    forced_provider: str | None = None,
    allow_fallback_override: bool | None = None,
    role: str = "generator",
) -> Any:
    # Policy:
    # - Default/first tier: Gemini 2.5 Flash.
    # - On rate limits / errors / bad JSON (if AI_ALLOW_FALLBACK): Groq then OpenRouter.
    # - Legacy phi3/phi4/ollama forcing is ignored (mapped to Gemini).
    allow_fallback = (os.getenv("AI_ALLOW_FALLBACK") or "1").strip().lower() not in ("0", "false", "no")
    if allow_fallback_override is not None:
        allow_fallback = bool(allow_fallback_override)

    fp_in = forced_provider.strip().lower() if isinstance(forced_provider, str) and forced_provider.strip() else None
    if fp_in in _LEGACY_LOCAL_AI_PROVIDERS:
        fp_in = None
    provider = _coerce_cloud_ai_provider(fp_in or (os.getenv("AI_PROVIDER") or "gemini"))

    def _gemini_raw() -> str:
        model = os.getenv("GEMINI_MODEL_1") or ""
        if not model:
            raise RuntimeError("Missing GEMINI_MODEL_1 in environment")
        return _gemini_generate(
            model,
            prompt,
            temperature=0.2,
            max_output_tokens=max_output_tokens,
            response_mime_type="application/json",
            http_timeout=http_timeout,
        )

    def _groq_models_for_role() -> list[str]:
        # User-specified defaults; can be overridden via env.
        fast = (os.getenv("GROQ_MODEL_FAST") or "llama3-8b-8192").strip()
        complex_ = (os.getenv("GROQ_MODEL_COMPLEX") or "llama3-70b-8192").strip()
        fallback = (os.getenv("GROQ_MODEL_FALLBACK") or "mixtral-8x7b-32768").strip()
        if role == "optimizer":
            return [fast] if fast else ["llama3-8b-8192"]
        # generator
        out: list[str] = []
        if complex_:
            out.append(complex_)
        if fallback:
            out.append(fallback)
        # last resort on Groq: fast llama3
        if fast:
            out.append(fast)
        return out or ["llama3-70b-8192", "mixtral-8x7b-32768", "llama3-8b-8192"]

    def _openrouter_models_for_role() -> list[str]:
        # Optional.
        # User provided these as candidates; we order for role.
        fast = (os.getenv("OPENROUTER_MODEL_FAST") or "meta-llama/llama-3-8b-instruct").strip()
        gen_primary = (os.getenv("OPENROUTER_MODEL_GENERATOR") or "deepseek/deepseek-chat").strip()
        gen_fallback = (os.getenv("OPENROUTER_MODEL_FALLBACK") or "mistralai/mistral-7b-instruct").strip()
        if role == "optimizer":
            return [fast] if fast else ["meta-llama/llama-3-8b-instruct"]
        out: list[str] = []
        if gen_primary:
            out.append(gen_primary)
        if gen_fallback:
            out.append(gen_fallback)
        if fast:
            out.append(fast)
        return out or ["deepseek/deepseek-chat", "mistralai/mistral-7b-instruct"]

    def _groq_raw(model_id: str) -> str:
        key = (os.getenv("GROQ_API_KEY") or "").strip()
        if not key:
            raise RuntimeError("Missing GROQ_API_KEY in environment")
        base = (os.getenv("GROQ_BASE_URL") or "https://api.groq.com/openai/v1").strip()
        return _openai_compat_chat_generate(
            base_url=base,
            api_key=key,
            model=model_id,
            prompt_text=prompt,
            temperature=0.2,
            max_output_tokens=min(int(max_output_tokens), 4096),
            http_timeout=http_timeout,
        )

    def _openrouter_raw(model_id: str) -> str:
        key = (os.getenv("OPENROUTER_API_KEY") or "").strip()
        if not key:
            raise RuntimeError("Missing OPENROUTER_API_KEY in environment")
        base = (os.getenv("OPENROUTER_BASE_URL") or "https://openrouter.ai/api/v1").strip()
        # OpenRouter recommends these headers for attribution; optional.
        extra = {}
        app_name = (os.getenv("OPENROUTER_APP_NAME") or "").strip()
        if app_name:
            extra["X-Title"] = app_name
        return _openai_compat_chat_generate(
            base_url=base,
            api_key=key,
            model=model_id,
            prompt_text=prompt,
            temperature=0.2,
            max_output_tokens=min(int(max_output_tokens), 4096),
            http_timeout=http_timeout,
            extra_headers=extra or None,
        )

    def _should_fallback_after_gemini_failure(err: Exception) -> bool:
        """When True, try Groq then OpenRouter (not local Ollama)."""
        msg = str(err).lower()
        return (
            "too many requests" in msg
            or "http 429" in msg
            or "rate" in msg and "limit" in msg
            or "model is too busy" in msg
            or "unavailable" in msg
            or "temporarily" in msg and "unavailable" in msg
            or "deadline" in msg
            or "timeout" in msg
            # Gemini can return HTTP 200 but still produce unusable JSON for downstream parsing.
            or "model output was not valid json" in msg
            or "could not parse a complete outer json object/array" in msg
            or "truncated inside json string" in msg
            or "gemini returned no text in content parts" in msg
            or "gemini returned no candidates" in msg
            or "overloaded" in msg
            or "internal error" in msg
            or "http 5" in msg
        )

    # Explicitly forced Groq/OpenRouter (kept for debugging).
    if provider == "groq":
        last: Exception | None = None
        for m in _groq_models_for_role():
            try:
                return _parse_json_from_model_text(_groq_raw(m))
            except Exception as e:
                last = e
                continue
        raise RuntimeError(f"Groq failed for role={role}: {last}") from last
    if provider == "openrouter":
        last = None
        for m in _openrouter_models_for_role():
            try:
                return _parse_json_from_model_text(_openrouter_raw(m))
            except Exception as e:
                last = e
                continue
        raise RuntimeError(f"OpenRouter failed for role={role}: {last}") from last

    # Gemini-first with fallback (if enabled).
    try:
        raw = _gemini_raw()
        try:
            return _parse_json_from_model_text(raw)
        except Exception as e:
            # Transport succeeded, but the model output may be truncated/invalid JSON.
            # Treat this similarly to transient Gemini failures when fallback is enabled.
            if (not allow_fallback) or (not _should_fallback_after_gemini_failure(e)):
                raise
            # Fallback chain.
            last: Exception | None = None
            if (os.getenv("GROQ_API_KEY") or "").strip():
                for m in _groq_models_for_role():
                    try:
                        return _parse_json_from_model_text(_groq_raw(m))
                    except Exception as e2:
                        last = e2
                        continue
            if (os.getenv("OPENROUTER_API_KEY") or "").strip():
                for m in _openrouter_models_for_role():
                    try:
                        return _parse_json_from_model_text(_openrouter_raw(m))
                    except Exception as e3:
                        last = e3
                        continue
            raise RuntimeError(f"All fallbacks failed for role={role}: {last}") from last
    except Exception as e:
        if (not allow_fallback) or (not _should_fallback_after_gemini_failure(e)):
            raise
        last: Exception | None = None
        if (os.getenv("GROQ_API_KEY") or "").strip():
            for m in _groq_models_for_role():
                try:
                    return _parse_json_from_model_text(_groq_raw(m))
                except Exception as e2:
                    last = e2
                    continue
        if (os.getenv("OPENROUTER_API_KEY") or "").strip():
            for m in _openrouter_models_for_role():
                try:
                    return _parse_json_from_model_text(_openrouter_raw(m))
                except Exception as e3:
                    last = e3
                    continue
        raise RuntimeError(f"All fallbacks failed for role={role}: {last}") from last


def _llm_arch_strict_json_once(
    prompt: str,
    *,
    stage: str,
    max_output_tokens: int = 8192,
    http_timeout: int = 180,
    forced_provider: str | None = None,
    allow_fallback_override: bool | None = None,
) -> Any:
    """
    Architecture-specific model stack (Gemini-first, then Groq llama3-70b, then Groq mixtral).

    Stages:
    - planner: compact components/flows plan (prefers higher reasoning)
    - generator: structured JSON spec generation (prefers schema-following)
    """
    allow_fallback = (os.getenv("AI_ALLOW_FALLBACK") or "1").strip().lower() not in ("0", "false", "no")
    if allow_fallback_override is not None:
        allow_fallback = bool(allow_fallback_override)

    fp_in = forced_provider.strip().lower() if isinstance(forced_provider, str) and forced_provider.strip() else None
    if fp_in in _LEGACY_LOCAL_AI_PROVIDERS:
        fp_in = None
    provider = _coerce_cloud_ai_provider(fp_in or (os.getenv("AI_PROVIDER") or "gemini"))

    def _gemini_raw() -> str:
        model = os.getenv("GEMINI_MODEL_1") or ""
        if not model:
            raise RuntimeError("Missing GEMINI_MODEL_1 in environment")
        return _gemini_generate(
            model,
            prompt,
            temperature=0.2,
            max_output_tokens=max_output_tokens,
            response_mime_type="application/json",
            http_timeout=http_timeout,
        )

    def _groq_raw(model_id: str) -> str:
        key = (os.getenv("GROQ_API_KEY") or "").strip()
        if not key:
            raise RuntimeError("Missing GROQ_API_KEY in environment")
        base = (os.getenv("GROQ_BASE_URL") or "https://api.groq.com/openai/v1").strip()
        return _openai_compat_chat_generate(
            base_url=base,
            api_key=key,
            model=model_id,
            prompt_text=prompt,
            temperature=0.2,
            max_output_tokens=min(int(max_output_tokens), 4096),
            http_timeout=http_timeout,
        )

    def _groq_arch_stack() -> list[str]:
        # Exact stack requested by user.
        llama70 = (os.getenv("GROQ_MODEL_COMPLEX") or "llama3-70b-8192").strip() or "llama3-70b-8192"
        mixtral = (os.getenv("GROQ_MODEL_FALLBACK") or "mixtral-8x7b-32768").strip() or "mixtral-8x7b-32768"
        # Planner: prefer llama70b first, then mixtral as structured backup.
        if stage == "planner":
            return [llama70, mixtral]
        # Generator: still try llama70b then mixtral.
        return [llama70, mixtral]

    # If explicitly forced to Groq, skip Gemini and run the architecture stack.
    if provider == "groq":
        last: Exception | None = None
        for m in _groq_arch_stack():
            try:
                return _parse_json_from_model_text(_groq_raw(m))
            except Exception as e:
                last = e
                continue
        raise RuntimeError(f"Groq failed for architecture stage={stage}: {last}") from last
    if provider == "openrouter":
        # Keep openrouter behavior as-is for now; architecture stack is Gemini/Groq-focused.
        return _llm_strict_json_once(
            prompt,
            max_output_tokens=max_output_tokens,
            http_timeout=http_timeout,
            forced_provider="openrouter",
            allow_fallback_override=allow_fallback_override,
            role="generator" if stage == "generator" else "optimizer",
        )

    # Gemini-first, then Groq llama70b, then Groq mixtral.
    try:
        raw = _gemini_raw()
        return _parse_json_from_model_text(raw)
    except Exception as e:
        if not allow_fallback:
            raise
        last: Exception | None = e
        if (os.getenv("GROQ_API_KEY") or "").strip():
            for m in _groq_arch_stack():
                try:
                    return _parse_json_from_model_text(_groq_raw(m))
                except Exception as e2:
                    last = e2
                    continue
        raise RuntimeError(f"All fallbacks failed for architecture stage={stage}: {last}") from last


def _gemini_strict_json_once(
    model: str,
    prompt: str,
    *,
    max_output_tokens: int = 8192,
    http_timeout: int = 120,
) -> Any:
    """
    Prefer one Gemini call per user action.

    However, for the Builder endpoints we often get *truncated-but-otherwise-valid* JSON (missing
    closing braces) due to output length. In that case, a small second call that only repairs the
    JSON is far cheaper than making the user retry the full generation.
    """
    raw = _gemini_generate(
        model,
        prompt,
        temperature=0.2,
        max_output_tokens=max_output_tokens,
        response_mime_type="application/json",
        http_timeout=http_timeout,
    )
    try:
        return _parse_json_from_model_text(raw)
    except Exception as e:
        # Attempt a cheap "repair" pass only for likely truncation/incomplete outer JSON.
        msg = str(e)
        if "Could not parse a complete outer JSON object/array" in msg and raw and len(raw) > 80:
            repair_prompt = f"""
You are a JSON repair tool.
You will be given a PARTIAL / TRUNCATED JSON text that was intended to be a SINGLE JSON object or array.
Return STRICT JSON ONLY (no markdown, no explanation).

Rules:
- Preserve the existing content exactly as much as possible.
- ONLY add missing closing brackets/braces, missing quotes/commas if required for validity.
- Do NOT add new options, nodes, or edges that were not already present.
- Output must be a complete, parseable JSON object/array.

PARTIAL_JSON:
{raw}
"""
            try:
                repaired = _gemini_generate(
                    model,
                    repair_prompt,
                    temperature=0.0,
                    max_output_tokens=min(4096, max(1024, max_output_tokens // 4)),
                    response_mime_type="application/json",
                    http_timeout=min(http_timeout, 90),
                )
                return _parse_json_from_model_text(repaired)
            except Exception:
                # Fall through to the original error.
                pass

        preview = (raw[:400] + "…") if len(raw) > 400 else raw
        raise RuntimeError(f"Model output was not valid JSON: {e}. Output preview: {preview!r}") from e


def _is_valid_prompt_option(o: Any) -> bool:
    if not (
        isinstance(o, dict)
        and isinstance(o.get("optionId"), str)
        and isinstance(o.get("title"), str)
        and isinstance(o.get("templatePrompt"), str)
        and isinstance(o.get("model2Input"), dict)
    ):
        return False

    mi = _sanitize_model2_input(o.get("model2Input"))
    if not isinstance(mi.get("diagramType"), str):
        return False

    nodes = mi.get("nodes")
    if not isinstance(nodes, list):
        return False
    # Phase-1 options may intentionally omit the draft graph (nodes/edges empty). Allow it.
    if nodes:
        for n in nodes:
            if not (isinstance(n, dict) and isinstance(n.get("nodeKindId"), str) and isinstance(n.get("label"), str)):
                return False

    edges = mi.get("edges")
    if not isinstance(edges, list):
        return False
    if edges:
        for e in edges:
            if not isinstance(e, dict):
                return False
            if not isinstance(e.get("fromIndex"), int) or not isinstance(e.get("toIndex"), int):
                return False
            if "label" in e and not isinstance(e.get("label"), str):
                return False

    return True


def _sanitize_model2_input(mi: Any) -> dict[str, Any]:
    if not isinstance(mi, dict):
        return {"diagramType": "architecture_system", "nodes": [], "edges": []}

    diagram_dt = mi.get("diagramType") if isinstance(mi.get("diagramType"), str) else "architecture_system"
    nodes_in = mi.get("nodes") if isinstance(mi.get("nodes"), list) else []
    nodes: list[dict[str, Any]] = []
    for n in nodes_in:
        if not isinstance(n, dict):
            continue
        nk = n.get("nodeKindId")
        lbl = n.get("label")
        if not isinstance(nk, str) or not nk.strip():
            continue
        if not isinstance(lbl, str) or not lbl.strip():
            lbl = nk.strip()
        nk_norm = _normalize_custom_node_kind_id(nk.strip(), diagram_dt)
        out_n: dict[str, Any] = {"nodeKindId": nk_norm, "label": lbl.strip()}
        if isinstance(n.get("description"), str):
            out_n["description"] = n["description"]
        if isinstance(n.get("shape"), str):
            out_n["shape"] = n["shape"]
        if isinstance(n.get("config"), dict):
            out_n["config"] = n["config"]
        if _is_uml_like_diagram_type(str(diagram_dt)) and isinstance(n.get("uml"), dict):
            out_n["uml"] = n["uml"]
        nodes.append(out_n)
    edges_in = mi.get("edges") if isinstance(mi.get("edges"), list) else []
    edges: list[dict[str, Any]] = []
    for e in edges_in:
        if not isinstance(e, dict):
            continue
        from_idx = e.get("fromIndex")
        if not isinstance(from_idx, int):
            for k, v in e.items():
                if isinstance(k, str) and "fromindex" in k.lower() and isinstance(v, int):
                    from_idx = v
                    break
        to_idx = e.get("toIndex")
        if not isinstance(to_idx, int):
            for k, v in e.items():
                if isinstance(k, str) and "toindex" in k.lower() and isinstance(v, int):
                    to_idx = v
                    break
        if not isinstance(from_idx, int) or not isinstance(to_idx, int):
            continue
        edge_out: dict[str, Any] = {"fromIndex": from_idx, "toIndex": to_idx}
        if isinstance(e.get("label"), str):
            edge_out["label"] = e["label"]
        if _is_uml_like_diagram_type(str(diagram_dt)) and isinstance(e.get("uml"), dict):
            edge_out["uml"] = e["uml"]
        edges.append(edge_out)

    return {
        "diagramType": diagram_dt,
        "nodes": nodes,
        "edges": edges,
    }


def _normalize_prompt_options_payload(parsed: Any) -> dict[str, Any]:
    """Coerce Gemini output into {\"options\": [...]} for the Node backend + frontend."""
    def _coerce_one(o: Any, idx: int) -> dict[str, Any] | None:
        if not isinstance(o, dict):
            return None

        # Some models output model2_input or put nodes/edges at the same level.
        mi = o.get("model2Input")
        if not isinstance(mi, dict):
            mi = o.get("model2_input")
        if not isinstance(mi, dict):
            # Derive from same-level nodes/edges if present.
            mi = {
                "diagramType": o.get("diagramType"),
                "nodes": o.get("nodes"),
                "edges": o.get("edges"),
            }

        mi2 = _sanitize_model2_input(mi)

        title = o.get("title")
        if not isinstance(title, str) or not title.strip():
            title = f"Option {idx + 1}"

        tp = o.get("templatePrompt")
        if not isinstance(tp, str) or not tp.strip():
            # Sometimes it comes as "prompt" or "template_prompt".
            tp = o.get("prompt") if isinstance(o.get("prompt"), str) else o.get("template_prompt")
        if not isinstance(tp, str) or not tp.strip():
            tp = "Goal summary: (missing)\n- Components\n- Connections"

        oid = o.get("optionId")
        if not isinstance(oid, str) or not oid.strip():
            oid = f"opt-{idx + 1}"

        out = {
            "optionId": oid,
            "title": title,
            "templatePrompt": tp,
            "model2Input": mi2,
        }

        # Validate after coercion (ensures nodes/edges are structurally OK).
        return out if _is_valid_prompt_option(out) else None

    raw_opts: list[Any] | None = None
    if isinstance(parsed, dict) and isinstance(parsed.get("options"), list):
        raw_opts = list(parsed["options"])
    elif isinstance(parsed, list):
        raw_opts = list(parsed)
    elif isinstance(parsed, dict):
        raw_opts = [parsed]

    if raw_opts is not None:
        opts2: list[dict[str, Any]] = []
        for i, o in enumerate(raw_opts):
            c = _coerce_one(o, i)
            if c is not None:
                opts2.append(c)
        if opts2:
            return {"options": opts2}

    raise ValueError(
        "Model output did not contain valid options (each needs optionId, title, templatePrompt, model2Input)."
    )


def _get_model_id(which: int) -> str:
    key = "GEMINI_MODEL_1" if which == 1 else "GEMINI_MODEL_2"
    model = os.getenv(key)
    if not model:
        raise RuntimeError(f"Missing {key} in environment")
    return model


class BuilderPromptOptionsRequest(BaseModel):
    userIntent: str
    diagramType: Optional[str] = None
    currentEditableTemplatePrompt: Optional[str] = None
    optionsCount: int = 4
    maxNodes: int = 40


class BuilderPromptOption(BaseModel):
    optionId: str
    title: str
    templatePrompt: str
    model2Input: dict[str, Any]


class BuilderPromptOptionsResponse(BaseModel):
    options: list[BuilderPromptOption]


## NOTE: Final generation returns the model output as-is (no coercion/synthesis).


@app.post("/builder/ai/prompt-options")
def builder_prompt_options(payload: BuilderPromptOptionsRequest, request: Request):
    try:
        provider = _coerce_cloud_ai_provider(os.getenv("AI_PROVIDER") or "gemini")
        forced_hdr = request.headers.get("x-ai-provider-forced")
        forced_raw = forced_hdr.strip().lower() if isinstance(forced_hdr, str) and forced_hdr.strip() else None
        if forced_raw in _LEGACY_LOCAL_AI_PROVIDERS:
            forced_raw = None
        provider_effective = _coerce_cloud_ai_provider(forced_raw or provider)
        provider_used = provider_effective
        provider_reason: str | None = None

        diagram_type = payload.diagramType or "architecture_system"
        diagram_type_lc = str(diagram_type).strip().lower()
        is_uml = _is_uml_like_diagram_type(diagram_type_lc)
        allowed_nodes_json = json.dumps(
            _uml_allowed_catalog(str(diagram_type)) if is_uml else ALLOWED_NODEKINDS, ensure_ascii=False
        )
        current_prompt = payload.currentEditableTemplatePrompt or ""
        intent_len = len(payload.userIntent or "")
        opt_n = max(1, min(int(payload.optionsCount or 4), 6))
        wants_graph = bool(current_prompt.strip()) or opt_n <= 1

        def _deterministic_arch_fallback(*, reason: str) -> dict[str, Any]:
            base_intent = (payload.userIntent or "").strip()
            # Prompt-only options; the client will request phase-2 expansion for nodes/edges.
            variants = [
                ("opt-1", "Queue + workers (reliable)", "Add queue, workers, retries + DLQ, and explicit execution engine."),
                ("opt-2", "Event-driven (observability first)", "Add event bus + log pipeline + tracing end-to-end."),
                ("opt-3", "Direct sync baseline", "Start simple but still include auth/RBAC, multitenancy, and webhooks."),
                ("opt-4", "Cost-optimized", "Reduce always-on compute; keep correctness with queues and backpressure."),
                ("opt-5", "Security-heavy", "Emphasize auth/JWT/RBAC, tenant isolation, audit logs, and secrets handling."),
            ][:opt_n]

            def _tpl(title: str, note: str) -> str:
                return (
                    "Goal summary: " + base_intent[:260] + "\n"
                    "Research and assumptions:\n"
                    "- Multi-tenant: tenant isolation and org/user mapping required.\n"
                    "- Workflow execution: include an execution engine + worker(s).\n"
                    "- Reliability: retries + dead-letter flow for failures.\n"
                    "- Security: OAuth/OIDC, JWT issuance/validation, RBAC policy checks.\n"
                    "- Observability: metrics/logs/traces with dashboards/alerts.\n"
                    "Tech stack:\n"
                    "- Frontend: Next.js\n"
                    "- API: Fastify\n"
                    "- DB: Postgres\n"
                    "- Cache/rate-limit: Redis\n"
                    "- Queue: RabbitMQ or Kafka\n"
                    "- Storage: S3\n"
                    "- Observability: Prometheus + Grafana\n"
                    "Components:\n"
                    f"- {title}\n"
                    "- Next.js UI\n"
                    "- Fastify API\n"
                    "- Auth (OAuth/OIDC) + JWT\n"
                    "- RBAC policy/permissions\n"
                    "- Workflow engine / orchestrator\n"
                    "- Queue\n"
                    "- Workers / executors\n"
                    "- Postgres (tenant-aware)\n"
                    "- Redis\n"
                    "- S3\n"
                    "- Webhook receiver + dispatcher\n"
                    "- Event/log pipeline\n"
                    "- Prometheus + Grafana\n"
                    "Connections:\n"
                    "- UI -> API\n"
                    "- API -> Auth/JWT + RBAC\n"
                    "- API -> DB/Redis/S3\n"
                    "- API/Engine -> Queue -> Workers\n"
                    "- Engine/Workers -> Events/Logs -> Observability\n"
                    "Decisions and loops:\n"
                    "- Retry with backoff; after N attempts route to DLQ and alert.\n"
                    "Constraints:\n"
                    f"- {note}\n"
                    "- Keep graph <= maxNodes; include all prompt-mentioned components.\n"
                )

            return {
                "options": [
                    {
                        "optionId": oid,
                        "title": ttl,
                        "templatePrompt": _tpl(ttl, note),
                        "model2Input": {"diagramType": "architecture_system", "nodes": [], "edges": []},
                    }
                    for (oid, ttl, note) in variants
                ],
                "meta": {
                    "providerRequested": provider_effective,
                    "providerUsed": provider_used,
                    "reason": reason,
                },
            }
        # Class diagram Phase 1: generate distinct editable prompts only (no heavy graph yet).
        # If the model fails (rate limit / invalid JSON), fall back to deterministic templates.
        if is_uml and not wants_graph:
            base_intent = (payload.userIntent or "").strip()
            uml_cat = _uml_allowed_catalog(str(diagram_type))
            uml_kind_ids_opts = ", ".join(str(x.get("nodeKindId", "")) for x in uml_cat if x.get("nodeKindId"))
            if diagram_type_lc == "domain_class_diagram":
                prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

Task: Propose {opt_n} DISTINCT DOMAIN diagram template prompts (entities + enums only).

Rules:
- diagramType MUST be "domain_class_diagram" in every model2Input.
- Allowed library kinds for later generation: {uml_kind_ids_opts}
- Each option must stay at ONE abstraction level: core domain entities and enums only. Do NOT instruct repositories, services, DAOs, ORM, databases, or tables.
- Output must be EXACTLY: {{ "options": [ ... ] }}
- Each option MUST differ by a domain axis (bounded context slice, aggregate boundary, vocabulary/enums, or naming emphasis) — not by infrastructure.
- Do NOT include nodes/edges yet. Set model2Input.nodes=[] and model2Input.edges=[] for every option.
- templatePrompt headings: Goal summary; Assumptions; Entities (each with attributes + optional behavior); Relationships (domain verbs + multiplicities); Invariants (domain language only).
- Relationship guidance: forbid vague edge words; require domain verbs (schedules, enrolls, debits, fulfills, etc.).
- Keep templatePrompt <= 2400 characters per option. Avoid double quotes inside templatePrompt.

userIntent:
{base_intent}

Return JSON schema:
{{
  "options": [
    {{
      "optionId": "opt-1",
      "title": "short title",
      "templatePrompt": "Goal summary: ...\\nEntities: ...\\nRelationships: ...\\nInvariants: ...",
      "model2Input": {{ "diagramType": "domain_class_diagram", "nodes": [], "edges": [] }}
    }}
  ]
}}
""".strip()
            elif diagram_type_lc == "database_schema":
                prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

Task: Propose {opt_n} DISTINCT physical DATABASE schema template prompts.

Rules:
- diagramType MUST be "database_schema" in every model2Input.
- Allowed library kinds for later generation: {uml_kind_ids_opts}
- Focus on tables, keys, FKs, uniqueness, indexes, and enum-like CHECK vocabularies. Do NOT expand DDD services or domain entities prose.
- Do NOT include nodes/edges yet. Set model2Input.nodes=[] and model2Input.edges=[] for every option.
- templatePrompt headings: Goal summary; Assumptions; Tables (columns + PK/FK); Relationships (FK cardinalities); Integrity notes.
- Keep templatePrompt <= 2400 characters per option. Avoid double quotes inside templatePrompt.

userIntent:
{base_intent}

Return JSON schema:
{{
  "options": [
    {{
      "optionId": "opt-1",
      "title": "short title",
      "templatePrompt": "Goal summary: ...\\nTables: ...\\nRelationships: ...\\nIntegrity: ...",
      "model2Input": {{ "diagramType": "database_schema", "nodes": [], "edges": [] }}
    }}
  ]
}}
""".strip()
            else:
                prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

Task: Propose {opt_n} DISTINCT UML class diagram template prompts for FlowOps Builder.

Rules:
- diagramType MUST be "class_uml".
- First, mentally expand the user's message into a concrete domain model (entities, responsibilities, persistence, boundaries).
- Use library node kinds when possible: {uml_kind_ids_opts}
- When the domain needs an element that has no library kind (e.g. Actor, Boundary, external system), instruct the final diagram to use custom-uml-<slug> nodeKindId with an explicit UML-appropriate shape (see FlowOps rules in later generation); mention that in templatePrompt under Notes or Classes.
- Output must be EXACTLY: {{ "options": [ ... ] }}
- Each option MUST be unique along a major modeling axis (pick different axes across options):
  - DDD aggregates vs service/repository layering vs interface/realization heavy vs persistence/table-first vs minimal core
- Do NOT include nodes/edges yet. Set model2Input.nodes=[] and model2Input.edges=[] for every option.
- templatePrompt MUST be a self-contained, DETAILED editable document with headings:
  - Goal summary: (2-4 sentences: problem, scope, actors/context)
  - Assumptions and non-goals: (bullets)
  - Classes: (bullets: each line names a class/table/interface + 1-line responsibility + 3-6 suggested attributes + 1-3 method names with signatures)
  - Relationships: (bullets: from/to + relation type + multiplicities + role names; at least 6 relationship lines across the model)
  - Notes: (persistence, invariants, extension points)
- The templatePrompt must be DIRECTIVES (not questions). Do not ask "What are...?".
- Relationship guidance inside templatePrompt:
  - Ask for multiplicities + role names on important edges.
  - Mention at least one of: composition vs association, generalization/realization, dependency edges.
  - Mention tables (uml-table) when persistence is relevant.
- Include concrete suggestions: example multiplicities, example role labels, and representative method signatures (not placeholders like method1).
- Keep templatePrompt detailed but within <= 2400 characters per option. Avoid double quote characters inside templatePrompt text.

userIntent:
{base_intent}

Return JSON schema:
{{
  "options": [
    {{
      "optionId": "opt-1",
      "title": "short title",
      "templatePrompt": "Goal summary: ...\\nClasses: ...\\nRelationships: ...\\nNotes: ...",
      "model2Input": {{ "diagramType": "class_uml", "nodes": [], "edges": [] }}
    }}
  ]
}}
""".strip()

            def _deterministic_fallback() -> dict[str, Any]:
                if diagram_type_lc == "domain_class_diagram":
                    variants = [
                        ("opt-1", "Core entities slice", "Focus on nouns that appear as uml-entity nodes with clear ownership."),
                        ("opt-2", "Enumerations + states", "Highlight lifecycle/status vocabularies as uml-enum nodes."),
                        ("opt-3", "Enrollment / assignment story", "Center relationships on domain verbs between entities."),
                        ("opt-4", "Catalog + selection", "Model how users pick from bounded catalogs without persistence detail."),
                        ("opt-5", "Minimal domain core", "Keep only essential entities and enums for a readable baseline."),
                    ][:opt_n]

                    def _class_tpl(title: str, note: str) -> str:
                        return (
                            "Goal summary: " + base_intent[:220] + "\n"
                            "Entities:\n"
                            f"- {title}\n"
                            "- Student\n"
                            "- Course\n"
                            "- Enrollment\n"
                            "Enums:\n"
                            "- EnrollmentStatus (requested, active, completed, withdrawn)\n"
                            "Relationships:\n"
                            "- Student enrollsIn Course via Enrollment (association, multiplicities explicit)\n"
                            "- Enrollment tracks EnrollmentStatus\n"
                            "Invariants:\n"
                            f"- {note}\n"
                            "- No repositories, services, DAOs, or tables in this template.\n"
                        )
                elif diagram_type_lc == "database_schema":
                    variants = [
                        ("opt-1", "Normalized OLTP core", "Third-normal-form style tables with explicit FK edges."),
                        ("opt-2", "Wide event store", "Append-only facts keyed by stream identifiers."),
                        ("opt-3", "Auth + tenancy", "Users, tenants, roles, and membership join tables."),
                        ("opt-4", "Financial ledger", "Double-entry style debit/credit tables with balances."),
                        ("opt-5", "Minimal schema", "Only essential tables for a first cut migration."),
                    ][:opt_n]

                    def _class_tpl(title: str, note: str) -> str:
                        return (
                            "Goal summary: " + base_intent[:220] + "\n"
                            "Tables:\n"
                            f"- {title}\n"
                            "- students(id PK, email unique, created_at)\n"
                            "- courses(id PK, code unique, title)\n"
                            "- enrollments(id PK, student_id FK, course_id FK, status)\n"
                            "Relationships:\n"
                            "- enrollments.student_id -> students.id (many-to-one)\n"
                            "- enrollments.course_id -> courses.id (many-to-one)\n"
                            "Integrity:\n"
                            f"- {note}\n"
                            "- Describe keys and FKs only; avoid DDD entity prose.\n"
                        )
                else:
                    variants = [
                        ("opt-1", "Domain entities + aggregates", "Center around entities and aggregate boundaries with clear ownership."),
                        ("opt-2", "Service/repository layering", "Separate domain services, repositories, and DTO-facing interfaces."),
                        ("opt-3", "Interfaces + realizations", "Drive polymorphism through interfaces, abstractions, and realizations."),
                        ("opt-4", "Persistence-first table model", "Model core tables/records and key foreign-key style relationships."),
                        ("opt-5", "Minimal core model", "Keep only essential classes and relationships for a clean baseline."),
                    ][:opt_n]

                    def _class_tpl(title: str, note: str) -> str:
                        return (
                            "Goal summary: " + base_intent[:220] + "\n"
                            "Classes:\n"
                            f"- {title}\n"
                            "- User\n"
                            "- Order\n"
                            "- OrderItem\n"
                            "- Payment\n"
                            "Relationships:\n"
                            "- User places Order (association, 1 to 0..*)\n"
                            "- Order contains OrderItem (composition, 1 to 1..*)\n"
                            "- OrderItem references Product (association, 1 to 1)\n"
                            "- Order paid by Payment (association, 1 to 0..1)\n"
                            "Notes:\n"
                            f"- {note}\n"
                            "- Include multiplicities and role names on important relationships.\n"
                            "- Keep final generated graph under max nodes and structurally connected.\n"
                        )

                return {
                    "options": [
                        {
                            "optionId": oid,
                            "title": ttl,
                            "templatePrompt": _class_tpl(ttl, note),
                            "model2Input": {"diagramType": diagram_type, "nodes": [], "edges": []},
                        }
                        for (oid, ttl, note) in variants
                    ],
                    "meta": {
                        "providerRequested": provider_effective,
                        "providerUsed": provider_used,
                        "reason": "class_phase1_deterministic_fallback",
                    },
                }

            allow_fb = request.headers.get("x-ai-allow-fallback")
            allow_fallback_override = None
            if isinstance(allow_fb, str) and allow_fb.strip():
                allow_fallback_override = allow_fb.strip() not in ("0", "false", "no")
            try:
                parsed = _llm_strict_json_once(
                    prompt,
                    max_output_tokens=4096,
                    http_timeout=120,
                    forced_provider=request.headers.get("x-ai-provider-forced"),
                    allow_fallback_override=allow_fallback_override,
                    role="optimizer",
                )
                out = _normalize_prompt_options_payload(parsed)
                # Force Phase-1 to be prompts-only (safety against models adding draft graphs).
                for o in out.get("options", []):
                    if isinstance(o, dict) and isinstance(o.get("model2Input"), dict):
                        o["model2Input"]["diagramType"] = str(diagram_type)
                        o["model2Input"]["nodes"] = []
                        o["model2Input"]["edges"] = []
                out["meta"] = {
                    "providerRequested": provider_effective,
                    "providerUsed": provider_used,
                    "reason": provider_reason,
                }
                return out
            except Exception:
                return _deterministic_fallback()

        # Architecture Phase 1: prompt-only options to avoid large JSON truncation.
        if not is_uml and not wants_graph:
            base_intent = (payload.userIntent or "").strip()
            prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

Task: Propose {opt_n} DISTINCT ARCHITECTURE diagram template prompts (prompts only; no nodes/edges yet).

Rules:
- diagramType MUST be "architecture_system" in every model2Input.
- Do NOT include nodes/edges yet. Set model2Input.nodes=[] and model2Input.edges=[] for every option.
- Each option must be meaningfully distinct (sync vs async, queue choice, observability emphasis, security posture, multi-tenancy isolation strategy).
- templatePrompt headings: Goal summary; Research and assumptions; Tech stack; Components; Connections; Decisions and loops; Constraints.
- Keep templatePrompt <= 2200 characters per option. Avoid double quotes inside templatePrompt.

userIntent:
{base_intent}

Return JSON schema:
{{
  "options": [
    {{
      "optionId": "opt-1",
      "title": "short title",
      "templatePrompt": "Goal summary: ...\\nComponents: ...",
      "model2Input": {{ "diagramType": "architecture_system", "nodes": [], "edges": [] }}
    }}
  ]
}}
""".strip()
            allow_fb = request.headers.get("x-ai-allow-fallback")
            allow_fallback_override = None
            if isinstance(allow_fb, str) and allow_fb.strip():
                allow_fallback_override = allow_fb.strip() not in ("0", "false", "no")
            try:
                parsed = _llm_arch_strict_json_once(
                    prompt,
                    stage="planner",
                    max_output_tokens=4096,
                    http_timeout=90,
                    forced_provider=request.headers.get("x-ai-provider-forced"),
                    allow_fallback_override=allow_fallback_override,
                )
                out = _normalize_prompt_options_payload(parsed)
                for o in out.get("options", []):
                    if isinstance(o, dict) and isinstance(o.get("model2Input"), dict):
                        o["model2Input"]["diagramType"] = "architecture_system"
                        o["model2Input"]["nodes"] = []
                        o["model2Input"]["edges"] = []
                out["meta"] = {
                    "providerRequested": provider_effective,
                    "providerUsed": provider_used,
                    "reason": provider_reason,
                }
                return out
            except Exception:
                return _deterministic_arch_fallback(reason="arch_phase1_deterministic_fallback")
        # Server-side clamp to keep response size bounded (prevents truncation + speeds up).
        if intent_len > 1500:
            opt_n = min(opt_n, 2)
        elif intent_len > 700:
            opt_n = min(opt_n, 3)

        # The options endpoint is the most JSON-heavy response (options × templatePrompt × nodes/edges).
        # For long intents, keep the draft graphs smaller so Gemini can finish valid JSON in one shot.
        soft_max_nodes = payload.maxNodes
        if intent_len > 4500:
            soft_max_nodes = min(soft_max_nodes, 18)
        elif intent_len > 2000:
            soft_max_nodes = min(soft_max_nodes, 24)
        elif intent_len > 800:
            soft_max_nodes = min(soft_max_nodes, 30)

        prompt = f"""
You generate workflow diagram templates for the FlowOps Builder.
Return STRICT JSON ONLY (no markdown, no explanation).

Goal for this endpoint:
1) Treat the user intent as a rough brief. Expand it into explicit requirements (actors, SLAs, data, security, failure modes) before designing.
2) Produce multiple distinct architecture variants (meaningful trade-offs, not cosmetic renames).
3) For every option, output a templatePrompt that is a complete, canonical editing document (so the user does not need to infer anything).

Keep labels and descriptions short; never use double-quote characters inside string values (use plain words).

Allowed nodeKindIds (prefer these when possible):
{allowed_nodes_json}

Important:
- If diagramType is architecture_system, do NOT use any uml-* nodeKindId values.
- If diagramType is class_uml, domain_class_diagram, or database_schema, prefer uml-* library kinds; when no library kind fits, use custom-uml-<slug> with an explicit shape and describe it in templatePrompt (never use custom-arch-* on UML diagrams).

DiagramType: {diagram_type}
User intent:
{payload.userIntent}

User editable template prompt (may include previous structure edits):
{current_prompt}

TemplatePrompt requirements (this is what the user will edit later):
- Must be fully self-contained and complete.
- Must include:
  - Goal summary: 2-4 sentences (problem, primary users, success criteria).
  - Research and assumptions: bullet list of inferred requirements, explicit non-goals, and risks you are designing for.
  - Tech stack:
    - If the user did NOT specify technologies, pick a sensible default stack and state it explicitly (frontend, backend, DB, cache, queue, storage, auth, observability).
    - If the user DID specify technologies, keep them, but also propose 1-2 optimized alternatives in the options (performance/cost/operability) and explain the trade-offs briefly.
  - Components: an ordered list of each node role (in the same order as nodes[] below), each with one line on what it does in the flow.
  - Connections: an explicit list of edges as role-to-role (A to B), covering the main happy path and at least one failure/retry path if relevant.
  - Decisions and loops: describe any branching or cycle behavior, including what triggers the retry or return loop.
  - Storage and data: where data is stored, where files go (if applicable), where caching happens (if applicable).
  - Async points: which steps are async and what mechanism connects them (if applicable).
  - Constraints: mention that the final graph is <= {payload.maxNodes} nodes and uses backend deterministic layout.
- Avoid double quotes inside templatePrompt text.
- Keep templatePrompt detailed: prefer bullets, avoid long paragraphs.
- Keep each templatePrompt within <= 2200 characters (if intent is very long, stay closer to 1600).

{_catalog_architecture_node_label_rules()}

How to generate distinct options:
- Produce options that differ in at least one major architectural axis:
  - direct sync vs async with queue/worker
  - broker choice if relevant (Kafka vs RabbitMQ)
  - cache choice and where Redis is used
  - persistence emphasis (Postgres vs MySQL) if relevant
  - file storage step (S3) if relevant
  - observability nodes included (Prometheus and Grafana) if relevant
  - include or omit a decision diamond with a retry cycle if relevant

Graph rules for the template draft:
- Provide nodes[] and edges[] using INDEXES into nodes[]
- nodes.length MUST be <= {soft_max_nodes}
- edges may form cycles; allow cyclic graphs
- Do not output positions; backend will layout deterministically
- Each node must include:
  - nodeKindId: string (from allowed list if possible; otherwise custom-arch-<slug> for architecture_system, custom-uml-<slug> for UML-like diagram types — never mix prefixes across diagram types)
  - label: MUST follow the catalog rule above when using an allowed nodeKindId
  - description: short string (optional but recommended)
  - shape: one of ["rectangle","square","circle","diamond","cylinder","pill","hex","parallelogram"] (optional; if omitted backend uses default)
  - config: object (optional). You may include:
    - styleVariant: one of ["subtle","solid","outline","glass","gradient"] (optional; default "subtle")
    - accent: one of ["emerald","amber","blue","rose","violet","cyan","neutral"] (optional; used to color the node border)
    - techKey: stable short string id for known tech (examples: "postgres", "redis", "kafka", "nextjs", "nodejs") (optional)
    - Token-saving rule: prefer ONLY techKey; OMIT techSlug and logoUrl unless absolutely necessary.
    - techSlug: Simple Icons slug for unknown tech (optional; avoid unless you are confident and it materially improves clarity)
    - logoUrl: OPTIONAL (avoid). If provided, MUST be an HTTPS URL on https://cdn.simpleicons.org/ only (no other domains).
- Each edge must include:
  - fromIndex: integer (0-based)
  - toIndex: integer (0-based)
  - label: short string describing the relationship (examples: "writes to", "triggers", "calls", "publishes", "reads")
  - For UML-like diagram types (class_uml, domain_class_diagram, database_schema) ONLY: you may add edge.uml with keys:
    - relationType: one of ["association","aggregation","composition","generalization","dependency","realization"]
    - sourceMultiplicity: string like "1" or "0..*"(optional)
    - targetMultiplicity: string like "1" or "0..*"(optional)
    - navigable: one of ["none","sourceToTarget","targetToSource"](optional)
  - For UML-like diagram types ONLY: you may add node.uml with keys:
    - stereotype: one of ["","interface","abstract","enum"](optional)
    - attributes: list of {{name,type(optional),visibility(optional)}} (optional)
    - methods: list of {{name,returnType(optional),visibility(optional),params(optional)}} (optional)

Important consistency:
- The ordered roles mentioned in templatePrompt components must match the order of nodes[] you output.

You must return exactly optionsCount={opt_n} options.

Required output JSON shape:
{{
  "options": [
    {{
      "optionId": "opt-1",
      "title": "short title describing the variant",
      "templatePrompt": "complete canonical template prompt that describes the structure and editing intent",
      "model2Input": {{
        "diagramType": "{diagram_type}",
        "nodes": [ ... ],
        "edges": [ {{ "fromIndex": 0, "toIndex": 1, "label": "calls" }} ]
      }}
    }}
  ]
}}
"""

        if is_uml:
            uml_cat2 = _uml_allowed_catalog(str(diagram_type))
            uml_kind_ids_opts = ", ".join(str(x.get("nodeKindId", "")) for x in uml_cat2 if x.get("nodeKindId"))
            if diagram_type_lc == "domain_class_diagram":
                prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

Task: Propose {opt_n} DOMAIN (entities + enums) OPTIONS with draft graphs for FlowOps Builder.

Rules:
- diagramType MUST be "domain_class_diagram".
- Allowed library nodeKindId values: {uml_kind_ids_opts}
- Do NOT use uml-service, uml-repository, uml-table, uml-class, uml-interface, uml-abstract, or uml-value-object.
- custom-uml-* only when stereotype is explicitly entity or enum in node.uml.
- templatePrompt must stay at domain abstraction only (no persistence or services prose).
- Edge labels must use domain verbs (enrolls, issues, schedules) — never "depends on" or bare "references".
- Include edge.uml with relationType + multiplicities when relevant.

Constraints:
- Return exactly optionsCount={opt_n} options.
- nodes.length MUST be <= {soft_max_nodes}

userIntent:
{payload.userIntent}

editableTemplatePrompt:
{current_prompt}

Return JSON schema:
{{
  "options": [
    {{
      "optionId": "opt-1",
      "title": "short title",
      "templatePrompt": "editable prompt ...",
      "model2Input": {{
        "diagramType": "domain_class_diagram",
        "nodes": [{{"nodeKindId":"uml-entity","label":"Student","uml":{{"stereotype":"entity","attributes":[{{"name":"id","type":"UUID","visibility":"private"}}],"methods":[]}}}}],
        "edges": []
      }}
    }}
  ]
}}
""".strip()
            elif diagram_type_lc == "database_schema":
                prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

Task: Propose {opt_n} DATABASE SCHEMA OPTIONS with draft graphs for FlowOps Builder (relational ER / physical schema).

Rules:
- diagramType MUST be "database_schema".
- Allowed library nodeKindId values: {uml_kind_ids_opts}
- Primary nodes are uml-table with stereotype table, columns in attributes, methods MUST be [].
- uml-enum optional for CHECK vocabularies. uml-note / uml-package optional.
- Do NOT use uml-entity, uml-class, uml-service, or uml-repository.
- Do NOT use architecture or infrastructure nodeKindIds (postgres, redis, kafka, kubernetes, custom-arch-*, etc.).
- Edges must represent FK-style relationships with edge.uml multiplicities when possible.
- templatePrompt must describe keys/FKs/indexes only (no DDD entity modeling).

Constraints:
- Return exactly optionsCount={opt_n} options.
- nodes.length MUST be <= {soft_max_nodes}

userIntent:
{payload.userIntent}

editableTemplatePrompt:
{current_prompt}

Return JSON schema:
{{
  "options": [
    {{
      "optionId": "opt-1",
      "title": "short title",
      "templatePrompt": "editable prompt ...",
      "model2Input": {{
        "diagramType": "database_schema",
        "nodes": [{{"nodeKindId":"uml-table","label":"students","uml":{{"stereotype":"table","attributes":[{{"name":"id","type":"uuid","visibility":"private"}}],"methods":[]}}}}],
        "edges": []
      }}
    }}
  ]
}}
""".strip()
            else:
                prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

Task: Propose {opt_n} UML class diagram OPTIONS for FlowOps Builder.

Rules:
- diagramType MUST be "class_uml".
- Prefer these library nodeKindId values: {uml_kind_ids_opts}
- If the domain needs a UML element not covered by the library (Actor, Boundary, external system, etc.), use nodeKindId starting with "custom-uml-" and set shape to a UML-appropriate value from: rectangle, square, circle, diamond, cylinder, pill, hex, parallelogram (never use custom-arch-* here).
- UML best practices:
  - Keep scope readable: model the core domain slice; avoid dumping every possible class.
  - Use clear domain names (PascalCase for classes; verbs for methods).
  - Prefer composition for true whole/part lifetime (Order contains OrderItem); use association when unsure; aggregation is rare.
  - Use generalization for inheritance, realization for interface implementation, dependency for temporary usage.
  - Add multiplicities where implied (1, 0..1, 0..*, 1..*). Use navigability only when it clarifies direction.
- For nodes: choose nodeKindId from the allowed UML list. Use these guidelines:
  - Use uml-class / uml-table / uml-entity / uml-value-object / uml-service / uml-repository for regular classes/templates.
  - Use uml-interface for interfaces, uml-abstract for abstract classes, uml-enum for enums.
  - Use uml-package to group classes when it helps, uml-note for annotations.
  - For class-like nodes, label MUST be the class name (not the catalog label).
- Each class-like node SHOULD include node.uml with:
  - stereotype: "" | "interface" | "abstract" | "enum" | "entity" | "value-object" | "service" | "repository" | "table"
  - attributes: list of {{name,type,visibility}} (visibility: public/private/protected/package)
  - methods: list of {{name,returnType,visibility,params:[{{name,type}}]}}
- For uml-note and uml-package you may omit attributes/methods and instead include node.uml.note or node.uml.packageName.
- For edges: include fromIndex/toIndex and edge.uml with:
  - relationType: association|aggregation|composition|generalization|dependency|realization
  - sourceMultiplicity/targetMultiplicity when relevant (strings like "1", "0..*", "1..*")
  - navigable: none|sourceToTarget|targetToSource (single direction only; do not use "both")
- Relationship quality bar:
  - Every option must include at least 4 meaningful relationships.
  - Include at least one multiplicity on 2 or more edges when applicable.
  - Prefer explicit role labels (for example places, contains, owns, lineItem, paysWith) over generic labels.
- Detail quality bar:
  - For class-like nodes, include 3–7 attributes for key domain classes and 1–4 methods with clear return types.
  - Ensure attribute names/types match the domain intent (avoid placeholders like field1, attrA).
  - Include at least 1 enum/value object where it makes sense (Status, Money, Address, etc).
  - For table-like nodes (uml-table), include realistic columns (PK/FK + timestamps where relevant) and keep methods empty [].
  - Services/repositories should have method signatures that match their responsibility (e.g. findById, save, authorize, reserveInventory).
- templatePrompt must NOT claim repositories/services/tables unless matching nodes appear in model2Input.nodes.
- Keep templatePrompt detailed with headings (aim <= 2200 characters per option when intent is short; shorter if intent is very long):
  - Goal summary:
  - Assumptions and non-goals:
  - Classes:
  - Relationships:
  - Notes:

Constraints:
- Return exactly optionsCount={opt_n} options.
- nodes.length MUST be <= {soft_max_nodes}
- Do not output positions; backend will layout deterministically.
- Avoid double quote characters inside templatePrompt text.

userIntent:
{payload.userIntent}

editableTemplatePrompt:
{current_prompt}

Return JSON schema:
{{
  "options": [
    {{
      "optionId": "opt-1",
      "title": "short title",
      "templatePrompt": "editable prompt ...",
      "model2Input": {{
        "diagramType": "class_uml",
        "nodes": [{{"nodeKindId":"uml-entity","label":"User","uml":{{"stereotype":"entity","attributes":[{{"name":"id","type":"UUID","visibility":"private"}},{{"name":"email","type":"string","visibility":"private"}},{{"name":"status","type":"UserStatus","visibility":"private"}}],"methods":[{{"name":"activate","returnType":"void","visibility":"public","params":[]}}]}}}}],
        "edges": [{{"fromIndex":0,"toIndex":1,"label":"has","uml":{{"relationType":"association","sourceMultiplicity":"1","targetMultiplicity":"0..*","navigable":"none"}}}}]
      }}
    }}
  ]
}}
""".strip()

        if intent_len > 2000:
            prompt += (
                "\n\nUser intent is long: to avoid truncation, keep each templatePrompt <= 1600 characters, "
                "use short bullet lines, and keep the draft to <= "
                + str(soft_max_nodes)
                + " nodes per option.\n"
            )
        elif intent_len > 800:
            prompt += (
                "\n\nIf the response risks truncation: keep templatePrompt <= 2000 characters and "
                "keep the draft to <= "
                + str(soft_max_nodes)
                + " nodes per option.\n"
            )

        max_tok = 8192 if opt_n <= 2 else 12288 if opt_n <= 3 else 16384
        if intent_len > 1500:
            max_tok = max(max_tok, 16384)
        if intent_len > 3500:
            max_tok = max(max_tok, 24576)

        # Long prompts/options expansion can take longer on upstream providers.
        http_to = 180 if intent_len < 2000 else 260

        def _call_once(p: str, mt: int, ht: int) -> Any:
            forced = request.headers.get("x-ai-provider-forced")
            allow_fb = request.headers.get("x-ai-allow-fallback")
            allow_fallback_override = None
            if isinstance(allow_fb, str) and allow_fb.strip():
                allow_fallback_override = allow_fb.strip() not in ("0", "false", "no")
            return _llm_strict_json_once(
                p,
                max_output_tokens=mt,
                http_timeout=ht,
                forced_provider=forced,
                allow_fallback_override=allow_fallback_override,
                role="optimizer" if (not wants_graph) else "generator",
            )

        try:
            parsed = _call_once(prompt, max_tok, http_to)
        except Exception as e:
            # If JSON is truncated/invalid, do a single fallback attempt that is much smaller.
            # This is cheaper than repeated manual retries and dramatically improves success rate.
            em = str(e)
            if "Model output was not valid JSON" in em or "Could not parse a complete outer JSON object/array" in em:
                fallback_opt_n = min(opt_n, 2)
                fallback_nodes = min(soft_max_nodes, 18)
                # Rebuild prompt constraints without conflicting with the original optionsCount.
                prompt2 = prompt
                prompt2 = prompt2.replace(
                    f"You must return exactly optionsCount={payload.optionsCount} options.",
                    f"You must return exactly optionsCount={fallback_opt_n} options.",
                )
                prompt2 = prompt2.replace(
                    f"optionsCount={payload.optionsCount} options.",
                    f"optionsCount={fallback_opt_n} options.",
                )
                prompt2 += (
                    "\n\nFALLBACK MODE (token safety):\n"
                    f"- You must return EXACTLY {fallback_opt_n} options (not {payload.optionsCount}).\n"
                    f"- nodes.length MUST be <= {fallback_nodes}.\n"
                    "- Keep each templatePrompt <= 900 characters.\n"
                    "- Prefer short bullet lines; avoid long paragraphs.\n"
                    "- If forced to choose, keep JSON validity over richness.\n"
                )
                mt2 = max(16384, max_tok)
                ht2 = min(210, max(150, http_to))
                parsed = _call_once(prompt2, mt2, ht2)
            else:
                raise
        try:
            out = _normalize_prompt_options_payload(parsed)
            out["meta"] = {
                "providerRequested": provider_effective,
                "providerUsed": provider_used,
                "reason": provider_reason,
            }
            return out
        except ValueError as ve:
            return JSONResponse(
                status_code=500,
                content={"error": "BUILDER_PROMPT_OPTIONS_FAILED", "message": str(ve)},
            )
    except Exception as e:
        msg = str(e)
        logger.warning("builder_prompt_options_failed: %s", msg, exc_info=True)
        status = 429 if "HTTP 429" in msg or "Too Many Requests" in msg else 500
        return JSONResponse(status_code=status, content={"error": "BUILDER_PROMPT_OPTIONS_FAILED", "message": msg})


class BuilderGenerateFinalRequest(BaseModel):
    userIntent: str = ""
    diagramType: Optional[str] = None
    currentEditableTemplatePrompt: Optional[str] = None
    model2Input: dict[str, Any]
    maxNodes: int = 40


def _coerce_int(v: Any) -> int | None:
    if isinstance(v, int):
        return v
    if isinstance(v, float) and v.is_integer():
        return int(v)
    if isinstance(v, str):
        s = v.strip()
        if s.isdigit() or (s.startswith("-") and s[1:].isdigit()):
            try:
                return int(s)
            except Exception:
                return None
    return None


def _uml_node_stereotype_lower(n: dict[str, Any]) -> str:
    uml = n.get("uml")
    if not isinstance(uml, dict):
        return ""
    st = uml.get("stereotype")
    return st.strip().lower() if isinstance(st, str) else ""


def _filter_nodes_reindex_edges(
    nodes: list[dict[str, Any]], edges: list[dict[str, Any]], keep: list[bool]
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if len(keep) != len(nodes):
        keep = list(keep) + [False] * max(0, len(nodes) - len(keep))
    old_to_new: dict[int, int] = {}
    j = 0
    for i in range(len(nodes)):
        if i < len(keep) and keep[i]:
            old_to_new[i] = j
            j += 1
    new_nodes = [nodes[i] for i in range(len(nodes)) if i < len(keep) and keep[i]]
    new_edges: list[dict[str, Any]] = []
    for e in edges:
        if not isinstance(e, dict):
            continue
        fi = _coerce_int(e.get("fromIndex"))
        ti = _coerce_int(e.get("toIndex"))
        if fi is None or ti is None:
            continue
        if fi not in old_to_new or ti not in old_to_new:
            continue
        ne = dict(e)
        ne["fromIndex"] = old_to_new[fi]
        ne["toIndex"] = old_to_new[ti]
        new_edges.append(ne)
    return new_nodes, new_edges


def _sanitize_weak_edge_labels(edges: list[dict[str, Any]]) -> None:
    weak = frozenset(
        {
            "depends on",
            "references",
            "refers to",
            "referenced by",
            "depend on",
            "dependency",
        }
    )
    for e in edges:
        if not isinstance(e, dict):
            continue
        lab = e.get("label")
        if isinstance(lab, str) and lab.strip().lower() in weak:
            e.pop("label", None)


def _design_note_line_forbidden_domain(line: str) -> bool:
    s = line.lower()
    needles = (
        "repository",
        "repositories",
        "service layer",
        "application service",
        "domain service",
        "dao",
        "orm",
        "persistence layer",
        "database layer",
        "infrastructure layer",
        "uml-table",
        " postgres",
        " mysql",
        "schema migration",
    )
    return any(n in s for n in needles)


def _align_design_notes_with_spec(out: dict[str, Any], requested_dt: str) -> None:
    dn = out.get("designNotes")
    if not isinstance(dn, str) or not dn.strip():
        return
    dt = str(requested_dt).strip().lower()
    nodes = out.get("nodes") if isinstance(out.get("nodes"), list) else []
    nks: list[str] = []
    for n in nodes:
        if isinstance(n, dict) and isinstance(n.get("nodeKindId"), str):
            nks.append(n["nodeKindId"].strip())
    has_repo = "uml-repository" in nks
    has_svc = "uml-service" in nks
    has_table = "uml-table" in nks

    kept: list[str] = []
    for line in dn.splitlines():
        if not line.strip():
            kept.append(line)
            continue
        ls = line.lower()
        if dt == "domain_class_diagram":
            if _design_note_line_forbidden_domain(line):
                continue
        elif dt == "database_schema":
            if any(x in ls for x in ("repository", "service layer", "aggregate root", "entity diagram", "domain entity")):
                continue
        else:
            if not has_repo and "repository" in ls:
                continue
            if not has_svc:
                if re.search(r"\b(service layer|application service|domain service)\b", ls):
                    continue
                if "service" in ls and any(x in ls for x in ("repository", "dao", "ddd", "layer", "incorporated")):
                    continue
            if not has_table and re.search(r"\b(tables?|persistence|relational schema)\b", ls):
                if not any(x in ls for x in ("observability", "workflow", "retry", "queue")):
                    continue
        kept.append(line)

    cleaned = "\n".join(kept).strip()
    if not cleaned:
        if _is_uml_like_diagram_type(dt):
            if dt == "database_schema":
                out["designNotes"] = (
                    "- Tables and columns follow the relationships on the canvas.\n"
                    "- Cardinality assumptions are visible on association edges.\n"
                    "- Notes are limited to keys, constraints, and indexes implied here."
                )
            elif dt == "domain_class_diagram":
                out["designNotes"] = (
                    "- Diagram is restricted to domain entities and enumerations.\n"
                    "- Relationship labels mirror domain verbs and roles drawn on edges.\n"
                    "- Notes describe invariants using the same vocabulary as the canvas."
                )
            else:
                out["designNotes"] = (
                    "- Notes refer only to elements visible in the rendered diagram.\n"
                    "- Components and edges summarize what appears on the canvas.\n"
                    "- Where ambiguity remains, assumptions are kept one level concrete."
                )
        else:
            out.pop("designNotes", None)
    else:
        out["designNotes"] = cleaned


def _domain_post_validate_notes(out: dict[str, Any]) -> None:
    dt = str(out.get("diagramType", "")).strip().lower()
    if dt != "domain_class_diagram":
        return
    dn = out.get("designNotes")
    if not isinstance(dn, str):
        return
    blob = dn.lower()
    if re.search(r"\b(repository|repositories|service layer|dao|orm)\b", blob):
        out["designNotes"] = (
            "- Diagram is restricted to domain entities and enumerations.\n"
            "- Relationship labels mirror domain verbs and roles drawn on edges.\n"
            "- Notes describe invariants using the same vocabulary as the canvas."
        )


def _enforce_domain_class_diagram(out: dict[str, Any]) -> None:
    nodes = [n for n in (out.get("nodes") or []) if isinstance(n, dict)]
    edges = [e for e in (out.get("edges") or []) if isinstance(e, dict)]
    keep: list[bool] = []
    for n in nodes:
        nk = str(n.get("nodeKindId", "")).strip()
        st = _uml_node_stereotype_lower(n)
        ok = False
        if nk in ("uml-entity", "uml-enum", "uml-note", "uml-package"):
            ok = True
        elif nk == "uml-class":
            ok = True
        elif nk.startswith("custom-uml-"):
            ok = st in ("entity", "enum")
        keep.append(ok)

    nodes2, edges2 = _filter_nodes_reindex_edges(nodes, edges, keep)
    for n in nodes2:
        nk = str(n.get("nodeKindId", "")).strip()
        if nk == "uml-class":
            n["nodeKindId"] = "uml-entity"
            uml = n.get("uml") if isinstance(n.get("uml"), dict) else {}
            uml["stereotype"] = "entity"
            n["uml"] = uml
        elif nk == "uml-entity":
            uml = n.get("uml") if isinstance(n.get("uml"), dict) else {}
            uml["stereotype"] = "entity"
            n["uml"] = uml
        elif nk == "uml-enum":
            uml = n.get("uml") if isinstance(n.get("uml"), dict) else {}
            uml["stereotype"] = "enum"
            n["uml"] = uml
    out["nodes"] = nodes2
    out["edges"] = edges2


def _enforce_database_schema(out: dict[str, Any]) -> None:
    raw = [n for n in (out.get("nodes") or []) if isinstance(n, dict)]
    edges_in = [e for e in (out.get("edges") or []) if isinstance(e, dict)]
    mapped: list[dict[str, Any] | None] = []
    for n in raw:
        nk = str(n.get("nodeKindId", "")).strip()
        uml = dict(n.get("uml") or {}) if isinstance(n.get("uml"), dict) else {}
        if nk in ("uml-service", "uml-repository"):
            mapped.append(None)
            continue
        nn = dict(n)
        if nk in ("uml-table", "uml-enum", "uml-note", "uml-package"):
            if nk == "uml-table":
                uml["stereotype"] = "table"
                uml["methods"] = []
            nn["uml"] = uml
            mapped.append(nn)
        elif nk in ("uml-entity", "uml-class", "uml-value-object", "uml-interface", "uml-abstract"):
            uml["stereotype"] = "table"
            uml["methods"] = []
            nn["nodeKindId"] = "uml-table"
            nn["uml"] = uml
            mapped.append(nn)
        elif nk.startswith("custom-uml-"):
            st = _uml_node_stereotype_lower(n)
            if st == "enum":
                uml["stereotype"] = "enum"
                nn["nodeKindId"] = "uml-enum"
            else:
                uml["stereotype"] = "table"
                uml["methods"] = []
                nn["nodeKindId"] = "uml-table"
            nn["uml"] = uml
            mapped.append(nn)
        else:
            mapped.append(None)

    old_to_new: dict[int, int] = {}
    nodes2: list[dict[str, Any]] = []
    for i, m in enumerate(mapped):
        if m is not None:
            old_to_new[i] = len(nodes2)
            nodes2.append(m)

    edges2: list[dict[str, Any]] = []
    for e in edges_in:
        fi = _coerce_int(e.get("fromIndex"))
        ti = _coerce_int(e.get("toIndex"))
        if fi is None or ti is None:
            continue
        if fi not in old_to_new or ti not in old_to_new:
            continue
        ne = dict(e)
        ne["fromIndex"] = old_to_new[fi]
        ne["toIndex"] = old_to_new[ti]
        edges2.append(ne)
    out["nodes"] = nodes2
    out["edges"] = edges2


def _sanitize_final_spec(parsed: Any, *, diagram_type_fallback: str) -> dict[str, Any]:
    """
    Make final output robust without inventing structure:
    - Fix common edge key typos and coerce ints
    - Keep only valid nodes/edges
    """
    obj: Any = parsed
    if isinstance(obj, dict) and isinstance(obj.get("data"), dict) and not isinstance(obj.get("nodes"), list):
        obj = obj["data"]
    if not isinstance(obj, dict):
        return {"diagramType": diagram_type_fallback, "nodes": [], "edges": []}

    requested = str(diagram_type_fallback).strip()
    requested_lc = requested.lower()
    diagram_type = requested
    dn_raw = obj.get("designNotes")
    design_notes: str | None = dn_raw if isinstance(dn_raw, str) else None
    if design_notes is None and isinstance(dn_raw, list):
        # Some models prefer returning an array of bullet strings.
        lines = [x.strip() for x in dn_raw if isinstance(x, str) and x.strip()]
        if lines:
            design_notes = "\n".join(lines)

    nodes_in = obj.get("nodes") if isinstance(obj.get("nodes"), list) else []
    nodes: list[dict[str, Any]] = []
    for n in nodes_in:
        if not isinstance(n, dict):
            continue
        nk = n.get("nodeKindId")
        lbl = n.get("label")
        if not isinstance(nk, str) or not nk.strip():
            continue
        if not isinstance(lbl, str) or not lbl.strip():
            lbl = nk.strip()
        nk_norm = _normalize_custom_node_kind_id(nk.strip(), requested)
        out_n: dict[str, Any] = {"nodeKindId": nk_norm, "label": lbl.strip()}
        if isinstance(n.get("description"), str):
            out_n["description"] = n["description"]
        if isinstance(n.get("shape"), str):
            out_n["shape"] = n["shape"]
        if isinstance(n.get("config"), dict):
            out_n["config"] = n["config"]
        if _is_uml_like_diagram_type(requested_lc) and isinstance(n.get("uml"), dict):
            out_n["uml"] = n["uml"]
        nodes.append(out_n)

    edges_in = obj.get("edges") if isinstance(obj.get("edges"), list) else []
    edges: list[dict[str, Any]] = []
    for e in edges_in:
        if not isinstance(e, dict):
            continue
        fi = _coerce_int(e.get("fromIndex"))
        if fi is None:
            for k, v in e.items():
                if isinstance(k, str) and "fromindex" in k.lower():
                    fi = _coerce_int(v)
                    break
        ti = _coerce_int(e.get("toIndex"))
        if ti is None:
            for k, v in e.items():
                if isinstance(k, str) and "toindex" in k.lower():
                    ti = _coerce_int(v)
                    break
        if fi is None or ti is None:
            continue
        out_e: dict[str, Any] = {"fromIndex": fi, "toIndex": ti}
        if isinstance(e.get("label"), str) and e.get("label"):
            out_e["label"] = e["label"]
        if _is_uml_like_diagram_type(requested_lc) and isinstance(e.get("uml"), dict):
            out_e["uml"] = e["uml"]
        edges.append(out_e)

    out: dict[str, Any] = {"diagramType": requested, "nodes": nodes, "edges": edges}
    if design_notes:
        out["designNotes"] = design_notes
    # Normalize UML payloads to keep the canvas renderer stable (no shape invention).
    if _is_uml_like_diagram_type(requested_lc):
        for n in out.get("nodes", []):
            if not isinstance(n, dict):
                continue
            nk_raw = n.get("nodeKindId")
            if not isinstance(nk_raw, str) or not nk_raw.strip():
                continue
            nk = nk_raw.strip()
            if nk.startswith("uml-"):
                if nk in ("uml-note", "uml-package"):
                    continue
            elif nk.startswith("custom-uml-"):
                if not isinstance(n.get("uml"), dict):
                    continue
            else:
                continue
            uml = n.get("uml")
            if not isinstance(uml, dict):
                uml = {}
                n["uml"] = uml

            implied = {
                "uml-interface": "interface",
                "uml-abstract": "abstract",
                "uml-enum": "enum",
                "uml-entity": "entity",
                "uml-value-object": "value-object",
                "uml-service": "service",
                "uml-repository": "repository",
                "uml-table": "table",
            }.get(nk)
            st = uml.get("stereotype")
            st_s = st if isinstance(st, str) else ""
            uml["stereotype"] = implied or st_s

            attrs = uml.get("attributes")
            if isinstance(attrs, dict):
                attrs = [attrs]
            if not isinstance(attrs, list):
                attrs = []
            uml["attributes"] = [
                a
                for a in attrs
                if isinstance(a, dict)
                and isinstance(a.get("name"), str)
                and a.get("name").strip()
            ]

            methods = uml.get("methods")
            if isinstance(methods, dict):
                methods = [methods]
            if not isinstance(methods, list):
                methods = []
            methods2 = [
                m
                for m in methods
                if isinstance(m, dict)
                and isinstance(m.get("name"), str)
                and m.get("name").strip()
            ]
            uml["methods"] = [] if nk == "uml-table" else methods2

    if requested_lc == "domain_class_diagram":
        _enforce_domain_class_diagram(out)
    elif requested_lc == "database_schema":
        _enforce_database_schema(out)

    if _is_uml_like_diagram_type(requested_lc):
        elist = out.get("edges")
        if isinstance(elist, list):
            _sanitize_weak_edge_labels([e for e in elist if isinstance(e, dict)])

    _align_design_notes_with_spec(out, requested)
    _domain_post_validate_notes(out)
    return out


def _class_detail_ok(spec: dict[str, Any]) -> bool:
    """
    Heuristic quality gate for class_uml final specs.
    We require:
    - Most class-like/table-like nodes have >=3 attributes (key nodes may have more, but we don't enforce that here).
    - At least one method appears somewhere (unless diagram is tiny).
    - At least 1 enum/value-object present for medium diagrams (encourages correct modeling of statuses/money/etc).
    """
    if not isinstance(spec, dict):
        return False
    if str(spec.get("diagramType", "")).strip().lower() != "class_uml":
        return True
    nodes = spec.get("nodes")
    if not isinstance(nodes, list) or not nodes:
        return False
    class_like: list[dict[str, Any]] = []
    core_structural: list[dict[str, Any]] = []
    has_enum_or_vo = False
    any_methods = 0
    service_repo_method_count = 0
    for n in nodes:
        if not isinstance(n, dict):
            continue
        nk = n.get("nodeKindId")
        if not isinstance(nk, str):
            continue
        if nk.startswith("custom-uml-"):
            if not isinstance(n.get("uml"), dict):
                continue
        elif nk.startswith("uml-"):
            pass
        else:
            continue
        if nk in ("uml-note", "uml-package"):
            continue
        if nk in ("uml-enum", "uml-value-object"):
            has_enum_or_vo = True
        uml = n.get("uml") if isinstance(n.get("uml"), dict) else {}
        attrs = uml.get("attributes") if isinstance(uml, dict) else None
        methods = uml.get("methods") if isinstance(uml, dict) else None
        if isinstance(methods, list):
            mc = sum(
                1 for m in methods if isinstance(m, dict) and isinstance(m.get("name"), str) and m.get("name").strip()
            )
            any_methods += mc
            if nk in ("uml-service", "uml-repository"):
                service_repo_method_count += mc
        class_like.append(n)
        if nk not in ("uml-service", "uml-repository"):
            core_structural.append(n)

    # Attribute coverage: >=70% of core structural nodes should have >=3 attributes.
    with_3 = 0
    with_4 = 0
    for n in core_structural:
        uml = n.get("uml") if isinstance(n.get("uml"), dict) else {}
        attrs = uml.get("attributes") if isinstance(uml, dict) else None
        if isinstance(attrs, list):
            cnt = sum(1 for a in attrs if isinstance(a, dict) and isinstance(a.get("name"), str) and a.get("name").strip())
            if cnt >= 3:
                with_3 += 1
            if cnt >= 4:
                with_4 += 1
    if core_structural and (with_3 / max(1, len(core_structural))) < 0.7:
        return False
    # Encourage richer class boxes: at least half of core nodes have >=4 attrs (for medium diagrams).
    if len(core_structural) >= 6 and (with_4 / max(1, len(core_structural))) < 0.5:
        return False

    # If diagram is not tiny, require at least one method somewhere.
    if len(class_like) >= 6 and any_methods < 1:
        return False
    # If services/repositories exist, ensure they contribute some behavior.
    if any(isinstance(n, dict) and n.get("nodeKindId") in ("uml-service", "uml-repository") for n in class_like) and service_repo_method_count < 2:
        return False

    # For medium diagrams encourage at least one enum/value object.
    if len(class_like) >= 8 and not has_enum_or_vo:
        return False

    return True


def _uml_detail_ok(spec: dict[str, Any]) -> bool:
    """Quality gate for UML-like diagramType values (class / domain / database)."""
    if not isinstance(spec, dict):
        return False
    dt = str(spec.get("diagramType", "")).strip().lower()
    if dt == "domain_class_diagram":
        nodes = spec.get("nodes")
        if not isinstance(nodes, list) or len(nodes) < 2:
            return False
        nkinds = [str(n.get("nodeKindId", "")) for n in nodes if isinstance(n, dict)]
        return "uml-entity" in nkinds
    if dt == "database_schema":
        nodes = spec.get("nodes")
        if not isinstance(nodes, list) or len(nodes) < 2:
            return False
        return any(isinstance(n, dict) and str(n.get("nodeKindId", "")).strip() == "uml-table" for n in nodes)
    if dt == "class_uml":
        return _class_detail_ok(spec)
    return True


def _arch_required_components_from_prompt(editable_prompt: str) -> set[str]:
    """
    Extract a conservative set of architecture components implied by the user's authoritative prompt.
    We intentionally keep this heuristic small: it's used only to trigger a repair pass when the model
    misses major items the user explicitly asked for.
    """
    t = (editable_prompt or "").strip().lower()
    req: set[str] = set()
    if not t:
        return req

    # Always treat this as an app/system diagram.
    req.update({"frontend", "api"})

    # Data stores / storage.
    if any(x in t for x in ("postgres", "database", "db", "sql")):
        req.add("database")
    if any(x in t for x in ("redis", "cache", "rate limit", "ratelimit")):
        req.add("cache")
    if any(x in t for x in ("s3", "object storage", "blob", "artifact", "file storage")):
        req.add("object-storage")

    # Auth / security.
    if any(x in t for x in ("oauth", "oidc", "auth", "authentication", "jwt")):
        req.add("auth")
    if "rbac" in t or "role" in t:
        req.add("rbac")

    # Observability.
    if any(x in t for x in ("observability", "metrics", "prometheus", "grafana", "tracing", "logs", "log")):
        req.add("observability")

    # Workflow automation platform specifics.
    if "workflow" in t or "execution" in t or "engine" in t:
        req.add("workflow-engine")
    if any(x in t for x in ("queue", "kafka", "rabbitmq", "bullmq", "worker", "job")):
        req.add("queue-worker")
    if any(x in t for x in ("retry", "dead letter", "dlq")):
        req.add("retry-dlq")
    if "webhook" in t:
        req.add("webhooks")
    if any(x in t for x in ("event", "event bus", "stream", "emit events")) or ("logs" in t and "pipeline" in t):
        req.add("events-logs")
    if any(x in t for x in ("multi-tenant", "multitenant", "tenant isolation", "tenant-aware", "org mapping", "organization")):
        req.add("multitenancy")
    return req


def _arch_detail_ok(spec: dict[str, Any], editable_prompt: str) -> bool:
    """Heuristic quality gate for architecture_system outputs."""
    if not isinstance(spec, dict):
        return False
    if str(spec.get("diagramType", "")).strip().lower() != "architecture_system":
        return True
    nodes = spec.get("nodes")
    edges = spec.get("edges")
    if not isinstance(nodes, list) or len(nodes) < 6:
        return False
    if not isinstance(edges, list) or len(edges) < 5:
        return False

    req = _arch_required_components_from_prompt(editable_prompt)
    if not req:
        return True

    # Gather evidence from node kinds + labels.
    kinds: list[str] = []
    labels: list[str] = []
    for n in nodes:
        if not isinstance(n, dict):
            continue
        nk = n.get("nodeKindId")
        if isinstance(nk, str) and nk.strip():
            kinds.append(nk.strip().lower())
        lb = n.get("label")
        if isinstance(lb, str) and lb.strip():
            labels.append(lb.strip().lower())
    blob = " ".join(kinds + labels)

    def has_any(*needles: str) -> bool:
        return any(x in blob for x in needles)

    missing: set[str] = set()
    if "database" in req and not has_any("postgres", "mysql", "db", "database", "custom-arch-db", "custom-arch-database", "custom-arch-postgres"):
        missing.add("database")
    if "cache" in req and not has_any("redis", "cache", "custom-arch-cache", "custom-arch-redis"):
        missing.add("cache")
    if "object-storage" in req and not has_any("s3", "object storage", "storage", "custom-arch-s3", "custom-arch-object-storage"):
        missing.add("object-storage")
    if "auth" in req and not has_any("oauth", "oidc", "auth", "identity", "jwt", "custom-arch-auth", "custom-arch-oidc"):
        missing.add("auth")
    if "rbac" in req and not has_any("rbac", "roles", "policy", "authorization", "custom-arch-rbac"):
        missing.add("rbac")
    if "observability" in req and not has_any("prometheus", "grafana", "observability", "logs", "traces", "monitoring", "custom-arch-observability"):
        missing.add("observability")
    if "workflow-engine" in req and not has_any("workflow engine", "orchestrator", "scheduler", "execution engine", "custom-arch-workflow-engine", "custom-arch-orchestrator"):
        missing.add("workflow-engine")
    if "queue-worker" in req and not has_any("queue", "kafka", "rabbitmq", "worker", "job", "bullmq", "custom-arch-queue", "custom-arch-worker"):
        missing.add("queue-worker")
    if "retry-dlq" in req and not has_any("retry", "dlq", "dead letter", "dead-letter", "custom-arch-dlq"):
        missing.add("retry-dlq")
    if "webhooks" in req and not has_any("webhook", "webhooks", "custom-arch-webhook"):
        missing.add("webhooks")
    if "events-logs" in req and not has_any("event", "events", "event bus", "log pipeline", "logging", "custom-arch-event-bus", "custom-arch-logging"):
        missing.add("events-logs")
    if "multitenancy" in req and not has_any("tenant", "multi-tenant", "multitenant", "org", "organization", "custom-arch-tenant"):
        missing.add("multitenancy")

    # Allow up to 1 missing item (some prompts mention many things loosely); otherwise repair.
    return len(missing) <= 1


def _class_underdetailed_node_labels(spec: dict[str, Any]) -> list[str]:
    if not isinstance(spec, dict):
        return []
    if str(spec.get("diagramType", "")).strip().lower() != "class_uml":
        return []
    out: list[str] = []
    nodes = spec.get("nodes")
    if not isinstance(nodes, list):
        return []
    for n in nodes:
        if not isinstance(n, dict):
            continue
        nk = n.get("nodeKindId")
        if not isinstance(nk, str):
            continue
        if nk.startswith("custom-uml-"):
            if not isinstance(n.get("uml"), dict):
                continue
        elif nk.startswith("uml-"):
            pass
        else:
            continue
        if nk in ("uml-note", "uml-package", "uml-enum", "uml-service", "uml-repository"):
            continue
        uml = n.get("uml") if isinstance(n.get("uml"), dict) else {}
        attrs = uml.get("attributes") if isinstance(uml, dict) else None
        if isinstance(attrs, list):
            cnt = sum(1 for a in attrs if isinstance(a, dict) and isinstance(a.get("name"), str) and a.get("name").strip())
        else:
            cnt = 0
        if cnt < 3:
            lbl = n.get("label")
            if isinstance(lbl, str) and lbl.strip():
                out.append(lbl.strip())
    # Stable, short list.
    dedup: list[str] = []
    seen = set()
    for x in out:
        if x in seen:
            continue
        seen.add(x)
        dedup.append(x)
    return dedup[:10]


@app.post("/builder/ai/generate-final")
def builder_generate_final(payload: BuilderGenerateFinalRequest, request: Request):
    try:
        provider = _coerce_cloud_ai_provider(os.getenv("AI_PROVIDER") or "gemini")
        forced_hdr = request.headers.get("x-ai-provider-forced")
        forced_raw = forced_hdr.strip().lower() if isinstance(forced_hdr, str) and forced_hdr.strip() else None
        if forced_raw in _LEGACY_LOCAL_AI_PROVIDERS:
            forced_raw = None
        provider_effective = _coerce_cloud_ai_provider(forced_raw or provider)
        provider_used = provider_effective
        provider_reason: str | None = None

        diagram_type = payload.diagramType or payload.model2Input.get("diagramType") or "architecture_system"
        diagram_type_lc = str(diagram_type).strip().lower()
        is_uml = _is_uml_like_diagram_type(diagram_type_lc)
        editable_prompt = payload.currentEditableTemplatePrompt or ""

        allowed_nodes_json = json.dumps(
            _uml_allowed_catalog(str(diagram_type)) if is_uml else ALLOWED_NODEKINDS, ensure_ascii=False
        )

        chosen = payload.model2Input
        chosen_nodes = chosen.get("nodes", [])
        chosen_edges = chosen.get("edges", [])

        orig = (payload.userIntent or "").strip()
        orig_line = f"Original user message (background only; must NOT override the final spec if they disagree):\n{orig}\n" if orig else ""

        prompt = f"""
You generate the FINAL workflow diagram spec for FlowOps Builder.
Return STRICT JSON ONLY (no markdown, no explanation).
Keep labels and descriptions short; never use double-quote characters inside string values.

Allowed nodeKindIds (prefer these when possible):
{allowed_nodes_json}

{_catalog_architecture_node_label_rules()}

DiagramType: {diagram_type}

AUTHORITATIVE FINAL SPEC (this is the sole source of truth for scope, components, and relationships):
{editable_prompt}

{orig_line}
Chosen template draft (nodes/edges by index) — structural hint only; if it conflicts with the authoritative final spec, follow the final spec:
{{
  "nodes": {json.dumps(chosen_nodes, ensure_ascii=False)},
  "edges": {json.dumps(chosen_edges, ensure_ascii=False)}
}}

Requirements:
- Return JSON with keys: designNotes, diagramType, nodes, edges
- designNotes: 6-14 bullet lines (plain text, no JSON inside) covering: assumptions, major components, data flows, failure/retry story, security and observability touchpoints, and what you expanded vs the draft.
- nodes.length MUST be <= {payload.maxNodes}
- When the intent supports it, prefer a rich graph: aim for at least min(28, {payload.maxNodes}) nodes (add boundaries, auth, queues, cache, DB, object storage, external APIs, observability) without exceeding {payload.maxNodes}. For very small intents, fewer nodes are OK.
- edges fromIndex/toIndex must reference indexes in your returned nodes[]
- Cycles are allowed
- Improve structure clarity to match the authoritative final spec (not the original one-line intent).
- Treat the chosen draft as a HARD CONSTRAINT:
  - Keep the same core nodes and their semantic roles.
  - You may add nodes/edges to improve clarity, but do not delete the core structure.
  - Ensure the graph is well-connected: avoid isolated nodes unless explicitly justified.
- Do not output positions; backend will layout deterministically
- For each edge, include a short label describing the relationship (examples: "writes to", "calls", "publishes", "triggers")

Output JSON shape:
{{
  "designNotes": "bullet lines ...",
  "diagramType": "{diagram_type}",
  "nodes": [
    {{
      "nodeKindId": "...",
      "label": "...",
      "description": "..."(optional),
      "shape": "..."(optional),
      "config": {{
        "styleVariant": "glass"(optional),
        "accent": "emerald"(optional),
        "techKey": "postgres"(optional),
        "techSlug": "clickhouse"(optional),
        "logoUrl": "https://cdn.simpleicons.org/clickhouse/111827"(optional)
      }} (optional)
    }}
  ],
  "edges": [
    {{ "fromIndex": 0, "toIndex": 1, "label": "calls" }}
  ]
}}
"""

        if not is_uml and diagram_type_lc == "architecture_system":
            prompt = f"""
Return STRICT JSON ONLY (no markdown, no explanation).
Keep labels and descriptions short; never use double-quote characters inside string values.

Task: Produce a DETAILED system ARCHITECTURE diagram for a workflow automation platform.

Allowed nodeKindIds (prefer these when possible):
{allowed_nodes_json}

{_catalog_architecture_node_label_rules()}

AUTHORITATIVE FINAL SPEC (must be fully implemented in the diagram; do not omit items):
{editable_prompt}

{orig_line}
chosenDraft (structural hint; preserve core nodes/roles, expand to meet the spec):
{{
  "nodes": {json.dumps(chosen_nodes, ensure_ascii=False)},
  "edges": {json.dumps(chosen_edges, ensure_ascii=False)}
}}

STRICT COVERAGE RULES (mandatory):
- Every major requirement mentioned in AUTHORITATIVE FINAL SPEC must map to >=1 node (and at least one connecting edge).
- If the spec mentions queue+worker: include BOTH a queue node (Kafka/RabbitMQ/custom-arch-queue) AND a worker/executor node.
- If the spec mentions workflow execution/engine: include a workflow engine/orchestrator/execution layer node distinct from the API.
- If the spec mentions events/logs: include an event bus/stream OR logging pipeline nodes and connect them from the execution layer.
- If the spec mentions multi-tenant: include explicit tenant boundary/isolation element (node or note) and show tenant-aware DB access path.
- If the spec mentions OAuth/OIDC: include OIDC provider + a JWT issuance/validation step in the API boundary.
- If the spec mentions RBAC: include a policy/authorization step (node or note) on API/execution paths.
- If the spec mentions retries/DLQ: include a retry mechanism and a DLQ (dead-letter queue) path.
- If the spec mentions webhooks: include inbound webhook receiver AND outbound integration/webhook dispatcher as needed.

Graph requirements:
- Return JSON with keys: designNotes, diagramType, nodes, edges
- diagramType MUST be "architecture_system"
- nodes.length MUST be <= {payload.maxNodes}
- Prefer a rich graph when the spec supports it: aim for >= min(30, {payload.maxNodes}) nodes, but DO NOT add irrelevant tech.
- Edges must be connected and tell the story end-to-end (happy path + failure/retry path).
- Do not output positions; backend will layout deterministically.

designNotes requirements:
- 10-16 bullet lines (plain text) describing what each major part does AND explicitly calling out where each spec item appears in the diagram.
- Do not claim components that are not present as nodes/edges.

Output JSON shape:
{{
  "designNotes": "bullet lines ...",
  "diagramType": "architecture_system",
  "nodes": [{{"nodeKindId":"nextjs","label":"Next.js","shape":"rectangle"}}],
  "edges": [{{"fromIndex":0,"toIndex":1,"label":"calls"}}]
}}
""".strip()

        if is_uml:
            uml_cat = _uml_allowed_catalog(str(diagram_type))
            uml_kind_ids = ", ".join(str(x.get("nodeKindId", "")) for x in uml_cat if x.get("nodeKindId"))
            if diagram_type_lc == "domain_class_diagram":
                prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

Task: Produce a SIMPLE domain-level class diagram for FlowOps Builder (entities + enums only).

STRICT RULES:
- diagramType MUST be "domain_class_diagram".
- Use ONLY these library nodeKindId values when possible: {uml_kind_ids}
- Core domain entities use uml-entity with stereotype "entity". Status-like vocabularies use uml-enum with stereotype "enum".
- Optional grouping: uml-package. Optional annotation: uml-note (short uml.note text only).
- Do NOT output uml-service, uml-repository, uml-table, uml-class, uml-interface, uml-abstract, or uml-value-object.
- Do NOT describe repositories, services, DAOs, ORM, databases, tables, migrations, or infrastructure in designNotes.
- designNotes MUST be an array of 6-10 short strings. Each line must only describe nouns/relationships that appear as nodes/edges in your JSON (no aspirational layering).
- Edge labels must be domain verbs or role names (e.g. enrollsIn, issues, aggregates, schedules). Do NOT use generic labels like "depends on", "references", or "uses" unless the verb is domain-specific (e.g. debitsAccount).
- Every edge MUST set edge.uml.sourceMultiplicity and edge.uml.targetMultiplicity (e.g. 1, 0..*). edge.label should combine ROLE — short gloss (<= 64 chars); the UI will append cardinalities for readability.
- Each uml-entity and uml-enum MUST include node.uml with stereotype matching the node kind, attributes (3–7 for entities), and methods only on entities when they clarify domain behavior (0–3 methods).
- For edges include edge.uml relationType + multiplicities when relevant.

AUTHORITATIVE FINAL SPEC:
{editable_prompt}

{orig_line}
chosenDraft:
{{
  "nodes": {json.dumps(chosen_nodes, ensure_ascii=False)},
  "edges": {json.dumps(chosen_edges, ensure_ascii=False)}
}}

Hard constraints:
- nodes.length <= {payload.maxNodes}
- fromIndex/toIndex reference indexes in nodes[]
- JSON validity: never use double-quote characters inside string values.

Return JSON with keys: designNotes, diagramType, nodes, edges.
""".strip()
            elif diagram_type_lc == "database_schema":
                prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

Task: Produce a physical relational DATABASE SCHEMA (ER-style): tables as the main boxes, optional enums for CHECK vocabularies, edges for foreign-key relationships with cardinalities.

STRICT RULES:
- diagramType MUST be "database_schema".
- Use ONLY these nodeKindId values (plus custom-uml-* only when you must annotate a schema artifact that is not a table/enum): {uml_kind_ids}
- Primary modeling uses uml-table: stereotype "table", columns in attributes (name + type; mark PK/FK/uniques in type or name), methods MUST be [].
- Use uml-enum for CHECK-constrained vocabularies when needed. uml-note / uml-package optional.
- Do NOT output uml-entity, uml-class, uml-service, uml-repository, or DDD layering language in designNotes.
- FORBIDDEN: any architecture / infrastructure palette ids (examples: postgres, redis, kafka, kubernetes, nextjs, nginx, s3, grafana) and any custom-arch-* nodeKindId. This diagram is ONLY tables and relational constraints, not deployment topology.
- designNotes MUST be an array of 6-10 short strings about keys, FKs, uniqueness, and indexes implied by the diagram only.
- Edge labels should name the constraint or relationship (e.g. fk_enrollment_student_id, belongs_to_course) — not generic "references" or "writes to".
- Every edge MUST set edge.uml.sourceMultiplicity and edge.uml.targetMultiplicity (e.g. 1, 0..*, 1..*) reflecting FK cardinality; relationType is usually association.
- Aim for a connected graph when the spec implies multiple tables: at least one FK edge per non-leaf table unless the authoritative spec says otherwise.

AUTHORITATIVE FINAL SPEC:
{editable_prompt}

{orig_line}
chosenDraft:
{{
  "nodes": {json.dumps(chosen_nodes, ensure_ascii=False)},
  "edges": {json.dumps(chosen_edges, ensure_ascii=False)}
}}

Hard constraints:
- Treat chosenDraft as the seed model: keep the same tables and FK intent; you may add columns, indexes, enums, notes, and missing FK edges for consistency with the authoritative spec.
- nodes.length <= {payload.maxNodes}
- fromIndex/toIndex reference indexes in nodes[]
- JSON validity: never use double-quote characters inside string values.

Return JSON with keys: designNotes, diagramType, nodes, edges.
""".strip()
            else:
                prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

Task: Produce the FINAL UML class diagram spec for FlowOps Builder.

Rules:
- diagramType MUST be "class_uml".
- Prefer these library nodeKindId values: {uml_kind_ids}
- When no library kind fits (e.g. Actor, Boundary, Control, external system, domain-specific artifact), use a CUSTOM node:
  - nodeKindId MUST start with "custom-uml-" (examples: custom-uml-actor, custom-uml-boundary). Never use custom-arch-* on class diagrams.
  - Set shape to one of: rectangle, square, circle, diamond, cylinder, pill, hex, parallelogram (pick the UML-appropriate shape, e.g. actor -> circle, use case oval -> pill if needed).
  - Set label to the domain name. Include node.description if it clarifies the custom element.
  - If the custom element is class-like (attributes/methods), include node.uml with the same attribute/method structure as uml-class; otherwise minimal uml is OK.
- Modeling guidelines (library kinds):
  - uml-class: standard class; label = domain class name.
  - uml-table: relational / persistence table; label = table name; stereotype MUST be "table"; put columns in attributes (name + type); keep methods empty [] or omit methods.
  - uml-entity / uml-value-object / uml-service / uml-repository: DDD-style nodes; label = domain name; set stereotype to entity | value-object | service | repository respectively (or "" if you prefer plain class box).
  - uml-interface / uml-abstract / uml-enum: use as usual; label = type name.
  - uml-package: group boundary; set uml.packageName; label can match packageName.
  - uml-note: annotation; set uml.note with free text; keep label short (e.g. Note).
- Each class-like or table-like library node MUST include node.uml with:
  - stereotype: "" | "interface" | "abstract" | "enum" | "entity" | "value-object" | "service" | "repository" | "table"
  - attributes: list of {{name,type(optional),visibility(optional)}} (visibility: public/private/protected/package)
  - methods: list of {{name,returnType(optional),visibility(optional),params(optional)}} (tables: usually [])
- uml-note: include uml.note (string). Attributes/methods optional/empty.
- uml-package: include uml.packageName (string). Attributes/methods optional/empty.
- Labels: for classes/tables/interfaces use the real domain name (NOT the catalog display label from JSON).
- For edges: include fromIndex/toIndex, label, and edge.uml:
  - relationType: association|aggregation|composition|generalization|dependency|realization
  - sourceMultiplicity/targetMultiplicity when relevant (strings like "1", "0..*", "1..*")
  - navigable: none|sourceToTarget|targetToSource (single direction only; do not use "both")
- Relationship quality bar:
  - Include at least 6 meaningful relationships for medium/large diagrams (or at least 4 for small diagrams).
  - Include multiplicities on relationship edges whenever cardinality is implied.
  - Use specific role names in edge labels (e.g. lineItem, places, contains, paysWith). Avoid vague graph words unless paired with a domain noun.
- Edge label + multiplicity contract (mandatory for every edge):
  - Set edge.label to a concise UML-style annotation: ROLE_OR_VERB — semantics (e.g. enrollsIn — registration · assignsGrade — scoring).
  - Always set edge.uml.sourceMultiplicity and edge.uml.targetMultiplicity using UML cardinality text (1, 0..1, 0..*, 1..*).
  - When helpful, append reading direction in the label using the multiplicities (the canvas will echo them), but the label itself must stay short (<= 64 characters).
- designNotes MUST be an array of 6-12 short strings. Do NOT claim components (repositories/services/tables) that are not present as nodes in your JSON.
- UML best practices:
  - Keep scope readable: prefer one domain slice; use uml-package to group when helpful.
  - Use composition only when part lifetime depends on whole; otherwise association.
  - Use generalization/realization for inheritance/interfaces correctly.
  - Use navigability only when it clarifies direction; do not set both directions.
- Keep it fast (mandatory for this endpoint):
  - Prefer 10–22 nodes (classes/tables) for medium/large intents; fewer for small intents.
  - Keep attributes to 3–8 per key class/table; keep methods to 1–4 per key class.
  - Include at least 1 enum/value-object when it improves correctness (e.g. Status, Money).
  - Use concise edge labels and avoid long text blocks.
- Minimum structure:
  - nodes.length MUST be >= 6 unless maxNodes < 6.
  - edges.length MUST be >= 5 unless nodes.length < 3.
- JSON validity (critical): output MUST be one parseable JSON object; never use double-quote characters inside any string value.

AUTHORITATIVE FINAL SPEC (sole source of truth for domain, classes, and relationships — follow this even if the draft or original message disagrees):
{editable_prompt}

{orig_line}
chosenDraft (structural hint only; align to the authoritative final spec above):
{{
  "nodes": {json.dumps(chosen_nodes, ensure_ascii=False)},
  "edges": {json.dumps(chosen_edges, ensure_ascii=False)}
}}

Hard constraints:
- Preserve the chosen draft structure (do not replace with a different model).
- You may add classes/tables/notes/packages/relationships for completeness, but keep the core model.
- nodes.length <= {payload.maxNodes}
- fromIndex/toIndex must be integers referencing indexes in nodes[]
- Avoid isolated nodes unless explicitly justified in designNotes.

Return JSON with keys: designNotes, diagramType, nodes, edges.
designNotes MUST be an array of 6-12 short strings (bullet lines). Do NOT return an object for designNotes.
""".strip()

        intent_len = len(payload.userIntent or "") + len(editable_prompt or "")
        max_tok = 16384
        if intent_len > 3500:
            max_tok = 24576
        # Long prompts may require more time, but we also try to keep them fast by compressing intent.
        http_to = 220 if intent_len < 3000 else 360

        # Speed-up for long prompts: do a quick optimizer pass to compress intent + editable prompt
        # into a short requirements summary, reducing token load on the final generator.
        if intent_len > 2500:
            try:
                compress_rules = (
                    "- Include: key domain nouns/entities, key relationships, constraints (maxNodes), and any persistence needs (tables) if relevant."
                )
                if diagram_type_lc == "domain_class_diagram":
                    compress_rules = "- Include: key domain entities, enums, relationships, and constraints (maxNodes). Do NOT mention persistence, repositories, services, ORM, or databases."
                elif diagram_type_lc == "database_schema":
                    compress_rules = "- Include: key tables, columns, foreign keys, and constraints (maxNodes). Do NOT mention domain services, repositories, or aggregates."
                compress_prompt = f"""
Return STRICT JSON only.
Summarize the AUTHORITATIVE editable template prompt into a compact requirements brief for diagram generation.
If a short original user message is present, use it only when the editable prompt is silent on a detail.

Rules:
- Output JSON: {{ "summary": "..." }}
- summary must be <= 900 characters.
{compress_rules}
- Do NOT include quotes inside the summary.

Original user message (optional):
{payload.userIntent}

AUTHORITATIVE editableTemplatePrompt:
{editable_prompt}
""".strip()
                comp = _llm_strict_json_once(
                    compress_prompt,
                    max_output_tokens=1024,
                    http_timeout=min(90, http_to),
                    forced_provider=forced,
                    allow_fallback_override=allow_fallback_override,
                    role="optimizer",
                )
                if isinstance(comp, dict) and isinstance(comp.get("summary"), str) and comp["summary"].strip():
                    compact = comp["summary"].strip()
                    # Replace the long free-form text with compact brief.
                    # This improves speed and reduces truncation risk.
                    editable_prompt = "Requirements brief:\n" + compact
            except Exception:
                pass

        forced = request.headers.get("x-ai-provider-forced")
        allow_fb = request.headers.get("x-ai-allow-fallback")
        allow_fallback_override = None
        if isinstance(allow_fb, str) and allow_fb.strip():
            allow_fallback_override = allow_fb.strip() not in ("0", "false", "no")
        # Architecture: 3-step pipeline (planner -> generator -> validator/repair).
        if diagram_type_lc == "architecture_system":
            plan_prompt = f"""
Return STRICT JSON only.

You are the PLANNER for an architecture diagram.
Input: the authoritative architecture prompt.
Output: a compact plan that the generator will follow exactly.

Rules:
- Output JSON: {{ "components": [...], "services": [...], "flows": [...], "nonGoals": [...], "notes": [...] }}
- Keep it compact: <= 1200 characters total across all strings.
- Include explicit workflow-engine/execution layer, queue + worker, retry + DLQ, auth (OIDC + JWT + RBAC), observability, webhooks, multitenancy when present in the input.

architecture_prompt:
{editable_prompt}
""".strip()
            plan = _llm_arch_strict_json_once(
                plan_prompt,
                stage="planner",
                max_output_tokens=2048,
                http_timeout=min(120, http_to),
                forced_provider=forced,
                allow_fallback_override=allow_fallback_override,
            )
            gen_prompt = prompt + "\n\nplannerOutput:\n" + json.dumps(plan, ensure_ascii=False)
            parsed = _llm_arch_strict_json_once(
                gen_prompt,
                stage="generator",
                max_output_tokens=max_tok,
                http_timeout=http_to,
                forced_provider=forced,
                allow_fallback_override=allow_fallback_override,
            )
        else:
            parsed = _llm_strict_json_once(
                prompt,
                max_output_tokens=max_tok,
                http_timeout=http_to,
                forced_provider=forced,
                allow_fallback_override=allow_fallback_override,
                role="generator",
            )
        out = _sanitize_final_spec(parsed, diagram_type_fallback=str(diagram_type))

        # Repair pass for under-detailed architecture diagrams: enforce inclusion of prompt-stated components.
        if str(diagram_type).strip().lower() == "architecture_system" and not _arch_detail_ok(out, editable_prompt):
            try:
                repair_prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

You will be given an architecture_system diagram JSON spec that is missing items from the authoritative prompt.
Task: Repair it by ADDING the missing components and wiring them into the flow.

Rules:
- diagramType MUST remain "architecture_system".
- Preserve existing core nodes and semantic roles from INPUT_JSON; do not replace with an unrelated architecture.
- Add nodes/edges so the diagram explicitly includes EVERY major item mentioned in AUTHORITATIVE_FINAL_SPEC (workflow engine/execution layer, queue+worker, events/logs pipeline, multi-tenant isolation model, auth JWT+RBAC, retry+DLQ, webhooks, observability, DB/cache/storage).
- Use allowed nodeKindIds when possible; otherwise use custom-arch-<slug>.
- Keep nodes.length <= {payload.maxNodes}. If you must choose, prefer including missing critical items over extra nice-to-haves.
- Ensure the final graph is well-connected and includes at least one failure/retry loop when retries/DLQ are mentioned.
- designNotes: 10-16 short bullet lines that map each prompt item to nodes/edges present.

AUTHORITATIVE_FINAL_SPEC:
{editable_prompt}

INPUT_JSON:
{json.dumps(out, ensure_ascii=False)}
""".strip()
                parsed_arch = _llm_strict_json_once(
                    repair_prompt,
                    max_output_tokens=min(24576, max(16384, max_tok)),
                    http_timeout=max(240, http_to),
                    forced_provider=forced,
                    allow_fallback_override=allow_fallback_override,
                    role="generator",
                )
                out_arch = _sanitize_final_spec(parsed_arch, diagram_type_fallback=str(diagram_type))
                if _arch_detail_ok(out_arch, editable_prompt):
                    out = out_arch
            except Exception:
                pass

        # If the class diagram is structurally valid but under-detailed, do ONE repair pass that
        # only expands attributes/methods/columns without changing the class list or relationships.
        if str(diagram_type).strip().lower() == "class_uml" and not _class_detail_ok(out):
            try:
                weak = _class_underdetailed_node_labels(out)
                repair_prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

You will be given a UML class diagram JSON spec.
Task: Improve DETAILS inside nodes while preserving the SAME domain model:
- Keep diagramType, nodeKindId, labels, and the overall relationships (edges) semantically the same.
- Preserve custom-uml-* nodes (including their shape) unless clearly erroneous.
- You MAY add missing attributes/methods/columns, fix stereotypes, and add ONE enum/value-object if missing.
- Do NOT rename core classes/tables and do NOT remove relationships.
- For key classes: ensure 3–8 attributes and 1–4 methods with clear return types.
- Specifically expand attributes for these under-detailed nodes (if present): {", ".join(weak) if weak else "(none)"}
- For uml-table: ensure stereotype=table, include realistic columns (PK/FK + timestamps where relevant), methods MUST be [].
- Ensure edge labels are meaningful role names (places, contains, uses, manages, etc) and include multiplicities when implied.
- Output must be one parseable JSON object with keys: designNotes, diagramType, nodes, edges.

INPUT_JSON:
{json.dumps(out, ensure_ascii=False)}
""".strip()
                parsed2 = _llm_strict_json_once(
                    repair_prompt,
                    max_output_tokens=min(24576, max(16384, max_tok)),
                    http_timeout=max(240, http_to),
                    forced_provider=forced,
                    allow_fallback_override=allow_fallback_override,
                    role="generator",
                )
                out2 = _sanitize_final_spec(parsed2, diagram_type_fallback=str(diagram_type))
                if _class_detail_ok(out2):
                    out = out2
            except Exception:
                pass
        elif str(diagram_type).strip().lower() == "database_schema" and not _uml_detail_ok(out):
            try:
                repair_prompt = f"""
Return STRICT JSON only (no markdown, no explanations).

You will be given a database_schema diagram JSON spec that is incomplete or invalid for FlowOps Builder.
Task: Repair it into a valid physical schema diagram:
- diagramType MUST remain "database_schema".
- Ensure at least 2 uml-table nodes with stereotype table, columns in attributes, methods MUST be [].
- Remove or convert any non-schema nodes: only uml-table, uml-enum, uml-note, uml-package, or custom-uml-* used as schema annotations.
- Add realistic FK edges between tables; every edge needs edge.uml.sourceMultiplicity and edge.uml.targetMultiplicity.
- Preserve labels and FK intent from INPUT_JSON when possible; do not replace with an unrelated domain.
- designNotes MUST be an array of 6-10 short strings (keys/FKs/indexes only).

INPUT_JSON:
{json.dumps(out, ensure_ascii=False)}
""".strip()
                parsed_db = _llm_strict_json_once(
                    repair_prompt,
                    max_output_tokens=min(24576, max(16384, max_tok)),
                    http_timeout=max(240, http_to),
                    forced_provider=forced,
                    allow_fallback_override=allow_fallback_override,
                    role="generator",
                )
                out_db = _sanitize_final_spec(parsed_db, diagram_type_fallback=str(diagram_type))
                if _uml_detail_ok(out_db):
                    out = out_db
            except Exception:
                pass
        # If the model returns an empty diagram (common under tight token budgets), fall back to
        # the chosen draft so the canvas still shows something and the user can iterate.
        if is_uml and (not out.get("nodes")) and isinstance(chosen_nodes, list) and chosen_nodes:
            out = _sanitize_final_spec(
                {
                    "diagramType": str(diagram_type).strip(),
                    "nodes": [
                        n
                        for n in (
                            {
                                "nodeKindId": (n.get("nodeKindId") if isinstance(n, dict) else None),
                                "label": (n.get("label") if isinstance(n, dict) else None),
                                **({"uml": n.get("uml")} if isinstance(n, dict) and isinstance(n.get("uml"), dict) else {}),
                            }
                            for n in chosen_nodes
                        )
                        if isinstance(n, dict) and isinstance(n.get("nodeKindId"), str) and isinstance(n.get("label"), str)
                    ],
                    "edges": [
                        e
                        for e in (
                            {
                                "fromIndex": _coerce_int(e.get("fromIndex")) if isinstance(e, dict) else None,
                                "toIndex": _coerce_int(e.get("toIndex")) if isinstance(e, dict) else None,
                                **({"label": e.get("label")} if isinstance(e, dict) and isinstance(e.get("label"), str) else {}),
                                **({"uml": e.get("uml")} if isinstance(e, dict) and isinstance(e.get("uml"), dict) else {}),
                            }
                            for e in (chosen_edges if isinstance(chosen_edges, list) else [])
                        )
                        if isinstance(e, dict)
                        and isinstance(e.get("fromIndex"), int)
                        and isinstance(e.get("toIndex"), int)
                    ],
                },
                diagram_type_fallback=str(diagram_type),
            )
        out["meta"] = {
            "providerRequested": provider_effective,
            "providerUsed": provider_used,
            "reason": provider_reason,
        }
        return out
    except Exception as e:
        msg = str(e)
        logger.warning("builder_generate_final_failed: %s", msg, exc_info=True)
        status = 429 if "HTTP 429" in msg or "Too Many Requests" in msg else 500
        return JSONResponse(status_code=status, content={"error": "BUILDER_GENERATE_FINAL_FAILED", "message": msg})
