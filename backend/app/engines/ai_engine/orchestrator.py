"""AgentOrchestrator — routes, plans, and executes agent workflows."""
from __future__ import annotations
import os
import time
import concurrent.futures
from pathlib import Path
from typing import Generator
from openai import OpenAI
from openai.types.chat import ChatCompletionMessageParam
from sqlalchemy.orm import Session
from app.core.config import settings
from app.engines.ai_engine.base import BaseAgent, AgentContext, AgentResponse, ConversationMemory
from app.engines.ai_engine.tools import ToolExecutor
from app.engines.ai_engine.agents import (
    RepositoryExpert,
    CodeExpert,
    DocumentationExpert,
    ArchitectureExpert,
    ImpactExpert,
    SearchExpert,
    WorkflowPlanner,
)
from app.core.logging import get_logger

logger = get_logger(__name__)


class AgentRegistry:
    """Registry of available agents."""

    def __init__(self):
        self._agents: dict[str, BaseAgent] = {}

    def register(self, agent: BaseAgent) -> None:
        self._agents[agent.name] = agent

    def get(self, name: str) -> BaseAgent | None:
        return self._agents.get(name)

    def list_agents(self) -> list[dict]:
        return [
            {"name": a.name, "description": a.description, "capabilities": a.capabilities}
            for a in self._agents.values()
        ]

    def route(self, message: str) -> BaseAgent | None:
        best_agent: BaseAgent | None = None
        best_score = 0.0
        for agent in self._agents.values():
            score = agent.can_handle(message)
            if score > best_score:
                best_score = score
                best_agent = agent
        return best_agent if best_score > 0.1 else None

    @property
    def agents(self) -> dict[str, BaseAgent]:
        return dict(self._agents)


class AgentOrchestrator:
    """Orchestrates agent execution with routing, planning, parallel execution, and streaming."""

    def __init__(self, db: Session):
        self.db = db
        self.registry = AgentRegistry()
        self.memory = ConversationMemory()
        self.tools = ToolExecutor(db)
        self._register_agents()

    def _get_llm_config(self, model_choice: str | None = None) -> tuple[OpenAI, str, int] | None:
        choice = (model_choice or "nemotron").strip().lower()
        if "gemini" in choice:
            gemini_key = (getattr(settings, "GEMINI_API_KEY", "") or "").strip()
            if gemini_key:
                client = OpenAI(
                    base_url=getattr(settings, "GEMINI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai/"),
                    api_key=gemini_key,
                    timeout=90.0,
                )
                return client, getattr(settings, "GEMINI_MODEL", "gemini-3.5-flash-lite"), 4096

        if "glm" in choice:
            glm_key = (getattr(settings, "GLM_API_KEY", "") or "").strip()
            if glm_key:
                client = OpenAI(
                    base_url=getattr(settings, "GLM_BASE_URL", "https://integrate.api.nvidia.com/v1"),
                    api_key=glm_key,
                    timeout=240.0,
                )
                return client, getattr(settings, "GLM_MODEL", "z-ai/glm-5.3-flash"), 2048

        api_key = (settings.LLM_API_KEY or settings.OPENAI_API_KEY or "").strip()
        if not api_key:
            return None
        client = OpenAI(
            base_url=settings.LLM_BASE_URL,
            api_key=api_key,
            timeout=90.0,
        )
        return client, settings.LLM_MODEL, 2048

    def _build_repo_context(self, context: AgentContext) -> str:
        """Gather live repository metadata, files, docs, and actual file contents."""
        if not context.repository_id:
            return "No repository selected."

        from app.repositories.repository_repo import RepositoryRepository
        repo_repo = RepositoryRepository(self.db)
        repo_obj = repo_repo.get_repository_by_id(context.repository_id)
        if not repo_obj:
            return "Repository not found."

        sections: list[str] = [
            f"Repository: {repo_obj.name} (ID={repo_obj.id}, URL={repo_obj.url}, Branch={repo_obj.default_branch})"
        ]

        repo_files = repo_repo.get_files_by_repository(context.repository_id) or []
        if repo_files:
            file_lines = [f"- {f.relative_path} ({f.language or 'unknown'})" for f in repo_files[:120]]
            sections.append(f"Repository Files ({len(repo_files)} total, showing up to 120):\n" + "\n".join(file_lines))

        fns_res = self.tools.execute("get_functions", repository_id=context.repository_id)
        fns_list = (fns_res.get("data", {}) or {}).get("functions", []) if fns_res.get("status") == "success" else []
        if fns_list:
            fn_lines = [f"- {fn.get('name')} ({fn.get('file_path') or ''})" for fn in fns_list[:30]]
            sections.append("Key Functions:\n" + "\n".join(fn_lines))

        commits_res = self.tools.execute("get_commits", repository_id=context.repository_id)
        commits_list = (commits_res.get("data", {}) or {}).get("commits", []) if commits_res.get("status") == "success" else []
        if commits_list:
            c_lines = [f"- {c.get('hash', '')[:8]}: {c.get('message', '')[:80]}" for c in commits_list[:8]]
            sections.append("Recent Commits:\n" + "\n".join(c_lines))

        # Resolve which files to read from disk based on @mentions, filename mentions, or category keywords
        local_root = Path(repo_obj.local_path).resolve() if repo_obj.local_path else None
        target_paths: list[str] = []
        seen_paths: set[str] = set()

        def _add_path(rel_path: str) -> None:
            norm = rel_path.replace("\\", "/").lstrip("/")
            if norm and norm not in seen_paths:
                seen_paths.add(norm)
                target_paths.append(norm)

        # 1. Explicit @mentions (selected_entities)
        for entity in (context.selected_entities or []):
            ent_lower = entity.strip().lower()
            matched = False
            for f in repo_files:
                rp = (f.relative_path or "").replace("\\", "/")
                if rp.lower() == ent_lower or rp.split("/")[-1].lower() == ent_lower or ent_lower in rp.lower():
                    _add_path(rp)
                    matched = True
            if not matched:
                _add_path(entity)

        # 2. Natural-language filename/stem mentions in user_message
        msg_lower = context.user_message.lower()
        for f in repo_files:
            rp = (f.relative_path or "").replace("\\", "/")
            base = rp.split("/")[-1].lower()
            stem = base.rsplit(".", 1)[0] if "." in base else base
            if len(base) >= 3 and base in msg_lower:
                _add_path(rp)
            elif len(stem) >= 4 and stem not in {"index", "main", "utils", "types", "config", "model", "models", "route", "routes"} and stem in msg_lower:
                _add_path(rp)

        # 3. Category keywords (models, routes, controllers, services, config, etc.)
        category_tokens: list[tuple[tuple[str, ...], tuple[str, ...]]] = [
            (("model", "models", "schema", "schemas", "entity", "entities"), ("models/", "/model", "/models", "model.", "models.", "schema", "entity", "entities")),
            (("route", "routes", "endpoint", "endpoints", "api"), ("routes/", "/route", "/routes", "route.", "routes.", "/api/", "/endpoints/")),
            (("controller", "controllers"), ("controllers/", "/controller", "/controllers", "controller.")),
            (("service", "services"), ("services/", "/service", "/services", "service.")),
            (("auth", "login", "signup", "jwt", "passport"), ("auth", "login", "passport", "jwt")),
        ]
        for user_kws, path_kws in category_tokens:
            if any(kw in msg_lower for kw in user_kws):
                for f in repo_files:
                    rp = (f.relative_path or "").replace("\\", "/")
                    rp_low = rp.lower()
                    if any(pk in rp_low for pk in path_kws) and "test" not in rp_low and not rp_low.endswith(".json"):
                        _add_path(rp)

        # 4. Fallback to vector/similarity search matches if user asks for code and few files matched
        if len(target_paths) < 2 and any(kw in msg_lower for kw in ("code", "file", "show", "give", "implement", "function", "class")):
            search_res = self.tools.execute("search_code", repository_id=context.repository_id, query=context.user_message, top_k=5)
            for r in (search_res.get("data", {}) or {}).get("results", []):
                fp = r.get("file_path") or ""
                if fp:
                    _add_path(fp)

        # Read actual file contents (local disk first, then GitHub raw fallback)
        if target_paths:
            file_blocks: list[str] = []
            total_chars = 0
            for rel_path in target_paths[:6]:
                if total_chars >= 22000:
                    break
                text = self._read_repo_file_text(repo_obj, local_root, rel_path)
                if text:
                    snippet = text[:4500]
                    total_chars += len(snippet)
                    ext = Path(rel_path).suffix.lstrip(".") or ""
                    file_blocks.append(f"### File: `{rel_path}`\n```{ext}\n{snippet}\n```")
            if file_blocks:
                sections.append("=== FILE CONTENTS ===\n" + "\n\n".join(file_blocks))

        return "\n\n".join(sections)

    def _read_repo_file_text(self, repo_obj, local_root: Path | None, rel_path: str) -> str | None:
        """Read a repository file from local disk if present, otherwise fetch from GitHub raw."""
        if local_root and local_root.exists():
            candidate = (local_root / rel_path).resolve()
            if str(candidate).startswith(str(local_root)) and candidate.is_file():
                try:
                    return candidate.read_text(encoding="utf-8", errors="replace")
                except Exception:
                    pass

        repo_url = (getattr(repo_obj, "url", None) or "").strip()
        if "github.com/" in repo_url:
            import re
            import httpx
            m = re.search(r"github\.com[:/]([^/]+/[^/]+?)(?:\.git)?/?$", repo_url)
            if m:
                owner_repo = m.group(1)
                branch = getattr(repo_obj, "default_branch", None) or "main"
                headers = {}
                gh_token = getattr(settings, "GITHUB_TOKEN", None) or ""
                if gh_token:
                    headers["Authorization"] = f"Bearer {gh_token}"
                for b in (branch, "main", "master"):
                    raw_url = f"https://raw.githubusercontent.com/{owner_repo}/{b}/{rel_path.lstrip('/')}"
                    try:
                        resp = httpx.get(raw_url, headers=headers, timeout=8.0, follow_redirects=True)
                        if resp.status_code == 200 and resp.text:
                            return resp.text
                    except Exception:
                        pass
                    if b == branch:
                        continue
        return None

    def _build_llm_messages(self, context: AgentContext, agent: BaseAgent) -> list[ChatCompletionMessageParam]:
        repo_context = self._build_repo_context(context)
        system_prompt = (
            f"You are AutoDocOps AI ({agent.name.replace('_', ' ')}: {agent.description}). "
            "Respond with clean, well-structured Markdown: use clear headings, concise bullet points, and syntax-highlighted fenced code blocks (` ```lang `). "
            "Ground every answer strictly in the live repository context below. "
            "When the user asks for the code of a specific file, model, route, or component and it appears in `=== FILE CONTENTS ===`, output the actual code from that file clearly in a fenced code block and summarize what it does. "
            "Never invent file paths, symbols, or code that are not present in the context.\n\n"
            f"=== LIVE REPOSITORY CONTEXT ===\n{repo_context}"
        )
        messages: list[ChatCompletionMessageParam] = [{"role": "system", "content": system_prompt}]
        history = self.memory.get_history(context.conversation_id or "", limit=10)
        # History already includes the current user message at the end; include prior turns first
        prior = history[:-1] if history and history[-1].get("role") == "user" else history
        for msg in prior:
            content = (msg.get("content") or "").strip()
            if not content:
                continue
            if msg.get("role") == "agent":
                messages.append({"role": "assistant", "content": content[:3000]})
            else:
                messages.append({"role": "user", "content": content[:3000]})
        messages.append({"role": "user", "content": context.user_message})
        return messages

    def _register_agents(self) -> None:
        agents = [
            RepositoryExpert(self.db),
            CodeExpert(self.db),
            DocumentationExpert(self.db),
            ArchitectureExpert(self.db),
            ImpactExpert(self.db),
            SearchExpert(self.db),
        ]
        for a in agents:
            self.registry.register(a)
        planner = WorkflowPlanner(self.db, agents=self.registry.agents)
        self.registry.register(planner)

    # ------------------------------------------------------------------
    # Chat — single-agent auto-routed execution
    # ------------------------------------------------------------------

    def chat(self, context: AgentContext) -> AgentResponse:
        start = time.time()
        cid = self.memory.get_or_create(context.conversation_id)
        context.conversation_id = cid
        self.memory.add_user_message(cid, context.user_message)

        agent = self.registry.route(context.user_message) or self.registry.get("repository_expert")
        if not agent:
            resp = AgentResponse(agent_name="system", content="No agents are registered.", status="error")
            self.memory.add_agent_message(cid, "system", resp.content)
            return resp

        logger.info(f"Routing to {agent.name} (conversation={cid[:8]}, model={context.model or 'nemotron'})")
        llm_cfg = self._get_llm_config(context.model)
        if llm_cfg:
            client, model_name, max_tokens = llm_cfg
            try:
                messages = self._build_llm_messages(context, agent)
                completion = client.chat.completions.create(
                    model=model_name,
                    messages=messages,
                    temperature=0.3,
                    max_tokens=max_tokens,
                )
                content = (completion.choices[0].message.content or "").strip()
                if content:
                    self.memory.add_agent_message(cid, agent.name, content)
                    return AgentResponse(
                        agent_name=agent.name,
                        content=content,
                        duration_seconds=round(time.time() - start, 3),
                    )
            except Exception as e:
                logger.warning(f"LLM chat failed, falling back to deterministic agent: {e}")

        resp = agent.handle(context)
        self.memory.add_agent_message(cid, agent.name, resp.content)
        return resp

    # ------------------------------------------------------------------
    # Plan — create an execution plan
    # ------------------------------------------------------------------

    def plan(self, context: AgentContext) -> list[dict]:
        planner = self.registry.get("workflow_planner")
        if not planner:
            return [{"agent": "repository_expert", "task": context.user_message}]
        resp = planner.handle(context)
        return resp.data.get("plan", [])

    # ------------------------------------------------------------------
    # Execute — run a plan (supports sequential and parallel)
    # ------------------------------------------------------------------

    def execute(self, context: AgentContext, plan: list[dict] | None = None, parallel: bool = False) -> list[AgentResponse]:
        if plan is None:
            plan = self.plan(context)

        cid = self.memory.get_or_create(context.conversation_id)
        context.conversation_id = cid
        self.memory.add_user_message(cid, context.user_message)

        if parallel and len(plan) > 1:
            return self._execute_parallel(context, plan, cid)
        return self._execute_sequential(context, plan, cid)

    def _execute_sequential(self, context: AgentContext, plan: list[dict], cid: str) -> list[AgentResponse]:
        responses: list[AgentResponse] = []
        for step in plan:
            agent = self.registry.get(step["agent"])
            if not agent:
                responses.append(AgentResponse(agent_name=step["agent"], content=f"Agent not found: {step['agent']}", status="error"))
                continue
            step_ctx = context.clone(user_message=step.get("task", context.user_message))
            resp = agent.handle(step_ctx)
            self.memory.add_agent_message(cid, agent.name, resp.content)
            responses.append(resp)
        return responses

    def _execute_parallel(self, context: AgentContext, plan: list[dict], cid: str) -> list[AgentResponse]:
        responses: list[AgentResponse | None] = [None] * len(plan)

        def _run(idx: int, step: dict) -> tuple[int, AgentResponse]:
            agent = self.registry.get(step["agent"])
            if not agent:
                return idx, AgentResponse(agent_name=step["agent"], content=f"Agent not found", status="error")
            step_ctx = context.clone(user_message=step.get("task", context.user_message))
            return idx, agent.handle(step_ctx)

        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            futures = [pool.submit(_run, i, s) for i, s in enumerate(plan)]
            for future in concurrent.futures.as_completed(futures):
                idx, resp = future.result()
                responses[idx] = resp
                self.memory.add_agent_message(cid, resp.agent_name, resp.content)

        return [r for r in responses if r is not None]

    # ------------------------------------------------------------------
    # Stream — incremental streaming response
    # ------------------------------------------------------------------

    def stream(self, context: AgentContext) -> Generator[str, None, None]:
        cid = self.memory.get_or_create(context.conversation_id)
        context.conversation_id = cid
        self.memory.add_user_message(cid, context.user_message)

        agent = self.registry.route(context.user_message) or self.registry.get("repository_expert")
        if not agent:
            yield "No agents are registered."
            return

        logger.info(f"Streaming from {agent.name} (conversation={cid[:8]}, model={context.model or 'nemotron'})")
        llm_cfg = self._get_llm_config(context.model)
        if llm_cfg:
            client, model_name, max_tokens = llm_cfg
            try:
                messages = self._build_llm_messages(context, agent)
                stream_resp = client.chat.completions.create(
                    model=model_name,
                    messages=messages,
                    temperature=0.3,
                    max_tokens=max_tokens,
                    stream=True,
                )
                full_content = ""
                for chunk in stream_resp:
                    if not chunk.choices:
                        continue
                    delta = getattr(chunk.choices[0].delta, "content", None)
                    if delta:
                        full_content += delta
                        yield delta
                if full_content.strip():
                    self.memory.add_agent_message(cid, agent.name, full_content)
                    return
            except Exception as e:
                logger.warning(f"LLM stream failed, falling back to deterministic agent: {e}")

        full_content = ""
        for chunk in agent.stream(context):
            full_content += chunk
            yield chunk
        self.memory.add_agent_message(cid, agent.name, full_content)

    # ------------------------------------------------------------------
    # History / agents
    # ------------------------------------------------------------------

    def get_history(self, conversation_id: str, limit: int = 50) -> list[dict]:
        return self.memory.get_history(conversation_id, limit)

    def list_agents(self) -> list[dict]:
        return self.registry.list_agents()
