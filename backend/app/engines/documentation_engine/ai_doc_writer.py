"""AI-powered documentation writer using OpenAI-compatible NVIDIA NIM API."""
import json
import re
from typing import Any
from openai import OpenAI
from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)


def _clean_handler(raw: str) -> str:
    """Clean raw regex-extracted Express/FastAPI handler snippets."""
    s = " ".join((raw or "").split()).strip()
    if not s or s.startswith("(") or s.startswith("async (") or "=>" in s:
        return "Inline Route Handler"
    if "upload.single" in s or "upload.fields" in s or "upload.array" in s:
        return "Multipart Upload Middleware"
    if "passport.authenticate" in s:
        return "Passport OAuth Middleware"
    return s.rstrip("(").strip() or "Route Handler"


def _is_clean_fn(name: str) -> bool:
    s = (name or "").strip()
    if not s or len(s) < 2 or len(s) > 80:
        return False
    return bool(re.match(r"^[A-Za-z_$][A-Za-z0-9_$.]*$", s))


class AIDocWriter:
    """Generates executive-grade technical documentation prose via LLM."""

    def __init__(self):
        self.api_key = settings.LLM_API_KEY or settings.OPENAI_API_KEY
        self.base_url = settings.LLM_BASE_URL
        self.model = settings.LLM_MODEL

    def is_enabled(self) -> bool:
        return bool(self.api_key and self.api_key.strip())

    def generate_sections(
        self,
        repo_name: str,
        arch_type: str,
        description: str | None,
        languages: list[dict],
        frameworks: list[dict],
        dependencies: list[dict],
        files: list[dict],
        functions: list[dict],
        classes: list[dict],
        subsystems: dict[str, list[dict]],
        routes: list[dict],
        env_vars: list[dict],
    ) -> dict[str, str] | None:
        """Call NVIDIA NIM LLM to synthesize polished, presentation-ready documentation sections."""
        if not self.is_enabled():
            logger.info("LLM_API_KEY not configured; skipping AI prose generation.")
            return None

        try:
            client = OpenAI(
                base_url=self.base_url,
                api_key=self.api_key,
                timeout=120.0,
            )

            cleaned_routes = [
                {
                    "method": r.get("method", "GET").upper(),
                    "path": " ".join(str(r.get("path", "/")).split()),
                    "handler": _clean_handler(str(r.get("handler", ""))),
                    "file": r.get("file", ""),
                }
                for r in routes[:45]
            ]

            cleaned_functions = [
                {
                    "name": fn.get("name", ""),
                    "file": fn.get("file_path", ""),
                    "async": bool(fn.get("is_async")),
                }
                for fn in functions
                if _is_clean_fn(str(fn.get("name", "")))
            ][:45]

            model_files = [
                f.get("relative_path", "")
                for f in files
                if any(tok in f.get("relative_path", "").lower() for tok in ("/model", "/models", "/schema", "/entities", "/entity", "/db/"))
                and "viewmodel" not in f.get("relative_path", "").lower()
                and "test" not in f.get("relative_path", "").lower()
                and not f.get("relative_path", "").endswith(".json")
            ][:35]

            context = {
                "repository_name": repo_name,
                "architecture_classification": arch_type,
                "description": description or "N/A",
                "languages": [l.get("name") for l in languages],
                "frameworks": [f.get("name") for f in frameworks],
                "top_dependencies": [d.get("name") for d in dependencies[:35]],
                "file_paths": [f.get("relative_path") for f in files[:60]],
                "subsystems": {
                    k: [item.get("name") for item in v[:15]]
                    for k, v in subsystems.items()
                    if v
                },
                "routes": cleaned_routes,
                "classes_and_models": [c.get("name") for c in classes[:25]],
                "model_files": model_files,
                "functions": cleaned_functions,
                "env_variables": [e.get("name") for e in env_vars[:25]],
            }

            system_prompt = (
                "You are a Principal Software Architect writing an executive-grade, presentation-ready "
                "Master Technical Dossier for a software repository. "
                "Transform raw extracted metadata into clean, polished, human-readable documentation. "
                "NEVER output raw parser fragments like '(req', 'async (req', or 'Executes ... operation on ...'. "
                "Do NOT invent files, endpoints, or technologies that are not in the JSON context. "
                "Return ONLY a valid JSON object with these 7 string keys:\n"
                '1. "executive_summary": 2 concise, high-impact paragraphs + a bulleted list of 4 core capabilities.\n'
                '2. "architecture_narrative": Clear architectural walkthrough explaining request flow, layering, persistence, and integrations.\n'
                '3. "subsystem_guide": Clean Markdown breakdown explaining each subsystem/module and how they collaborate.\n'
                '4. "api_reference_markdown": A well-organized, presentation-ready API Reference grouped by domain using `###` subheadings (e.g., `### Authentication & Users`, `### Core Resources`, `### Payments`, `### System Health`). Under each subheading, include a brief 1-sentence intro and a clean Markdown table with columns: `| Method | Endpoint | Title | Description | Source |`. Every endpoint from `routes` must have a concise human Title (e.g., "User Login", "Upload 3D Model") and a clear 1-sentence Description. Keep every cell single-line. If `routes` is empty, briefly describe the main service entrypoints or UI/domain flows without inventing fake HTTP routes.\n'
                '5. "functions_guide_markdown": A clean, grouped Markdown summary of the key business logic functions from `functions` organized by module, with a concise table `| Function | Module | Async | Purpose |`.\n'
                '6. "data_models_markdown": Do NOT use a Markdown table here. Instead, present the data models and schemas from `model_files` and `classes_and_models` in a clean, scannable **Title & Description** format grouped by domain using `###` subheadings. For each key entity or model group, use a highlighted blockquote (`> **Entity Name** — \`file/path\``) or bold title bullet (`- **Entity Title** (\`file/path\`): Clear 1-2 sentence description of what it models, its role in persistence/state, and key highlighted concepts.`). Keep it concise, well-spaced, and presentation-ready (group similar DTOs/renderers rather than listing 50 trivial files one by one).\n'
                '7. "developer_onboarding": Concrete setup, environment configuration, security posture, and deployment guidance.\n'
            )

            user_prompt = (
                f"Generate the 7 polished Master Technical Dossier sections for repository `{repo_name}` "
                f"using ONLY the verified repository metadata below:\n\n"
                f"{json.dumps(context, indent=2)}"
            )

            logger.info(f"Generating AI documentation for {repo_name} using {self.model}...")
            completion = client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.35,
                top_p=0.9,
                max_tokens=8192,
                extra_body={"chat_template_kwargs": {"enable_thinking": False}},
            )

            raw_text = (completion.choices[0].message.content or "").strip()
            if not raw_text:
                return None

            fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", raw_text, re.DOTALL)
            json_str = fenced.group(1) if fenced else raw_text

            if not json_str.lstrip().startswith("{"):
                start_idx = json_str.find("{")
                end_idx = json_str.rfind("}")
                if start_idx != -1 and end_idx != -1:
                    json_str = json_str[start_idx : end_idx + 1]

            parsed: dict[str, Any] = json.loads(json_str)
            required_keys = [
                "executive_summary",
                "architecture_narrative",
                "subsystem_guide",
                "api_reference_markdown",
                "functions_guide_markdown",
                "data_models_markdown",
                "developer_onboarding",
            ]
            cleaned = {
                k: str(parsed[k]).strip()
                for k in required_keys
                if k in parsed and isinstance(parsed[k], str) and parsed[k].strip()
            }

            if len(cleaned) >= 3:
                logger.info(f"AI documentation generated successfully ({len(cleaned)}/7 sections) for {repo_name}")
                return cleaned

            logger.warning("AI response missing expected keys; falling back to deterministic generator.")
            return None

        except Exception as e:
            logger.warning(f"AI documentation generation failed for {repo_name}: {e}")
            return None
