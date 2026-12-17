"""API endpoints for the Impact Analysis Engine."""
import re
from pathlib import Path
import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.core.config import settings
from app.db.session import get_db
from app.engines.impact_engine.impact_service import ImpactAnalysisService
from app.schemas.impact import (
    ImpactAnalyzeResponse,
    ImpactAnalysisDetail,
    ImpactAnalysisListItem,
    ImpactResultDetail,
    RiskAssessmentDetail,
    ImpactExportRequest,
    ImpactExportResponse,
)
from app.core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter()


def _get_service(db: Session = Depends(get_db)) -> ImpactAnalysisService:
    return ImpactAnalysisService(db)


@router.post(
    "/repositories/{repository_id}/impact/analyze",
    response_model=ImpactAnalyzeResponse,
    summary="Analyze impact",
    description="Run impact analysis for the latest changes in a repository.",
)
def analyze_impact(
    repository_id: int,
    commit_hash: str | None = None,
    service: ImpactAnalysisService = Depends(_get_service),
):
    try:
        stats = service.analyze_impact(repository_id, commit_hash)
        return ImpactAnalyzeResponse(repository_id=repository_id, **stats)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except Exception as e:
        logger.error(f"Impact analysis failed: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An error occurred during impact analysis.",
        )


@router.get(
    "/impact/{analysis_id}",
    response_model=ImpactAnalysisDetail,
    summary="Get impact analysis",
    description="Get a specific impact analysis with results and risk assessment.",
)
def get_impact_analysis(
    analysis_id: int,
    service: ImpactAnalysisService = Depends(_get_service),
):
    analysis = service.get_analysis(analysis_id)
    if not analysis:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Impact analysis not found")
    return ImpactAnalysisDetail(
        id=analysis.id, repository_id=analysis.repository_id, status=analysis.status,
        trigger_type=analysis.trigger_type, commit_hash=analysis.commit_hash,
        total_changes=analysis.total_changes, total_affected=analysis.total_affected,
        overall_risk_level=analysis.overall_risk_level, overall_risk_score=analysis.overall_risk_score,
        summary=analysis.summary, duration_seconds=analysis.duration_seconds,
        created_at=analysis.created_at, completed_at=analysis.completed_at,
        results=[
            ImpactResultDetail(
                id=r.id, entity_type=r.entity_type, entity_name=r.entity_name,
                file_path=r.file_path, change_type=r.change_type, impact_type=r.impact_type,
                risk_level=r.risk_level, risk_score=r.risk_score,
                direct_dependents=r.direct_dependents, indirect_dependents=r.indirect_dependents,
                recommendations=r.recommendations, details=r.details,
            )
            for r in analysis.results
        ],
        risk_assessment=RiskAssessmentDetail(
            id=analysis.risk_assessment.id,
            risk_level=analysis.risk_assessment.risk_level,
            risk_score=analysis.risk_assessment.risk_score,
            dependency_score=analysis.risk_assessment.dependency_score,
            api_score=analysis.risk_assessment.api_score,
            cross_module_score=analysis.risk_assessment.cross_module_score,
            circular_dep_score=analysis.risk_assessment.circular_dep_score,
            change_frequency_score=analysis.risk_assessment.change_frequency_score,
            architecture_score=analysis.risk_assessment.architecture_score,
            test_recommendations=analysis.risk_assessment.test_recommendations,
            summary=analysis.risk_assessment.summary,
            factors=analysis.risk_assessment.factors,
        ) if analysis.risk_assessment else None,
    )


@router.get(
    "/repositories/{repository_id}/impact/history",
    response_model=list[ImpactAnalysisListItem],
    summary="Impact analysis history",
    description="Get recent impact analysis history for a repository.",
)
def get_impact_history(
    repository_id: int,
    limit: int = 20,
    service: ImpactAnalysisService = Depends(_get_service),
):
    analyses = service.get_analysis_history(repository_id, limit)
    return [
        ImpactAnalysisListItem(
            id=a.id, repository_id=a.repository_id, status=a.status,
            total_changes=a.total_changes, total_affected=a.total_affected,
            overall_risk_level=a.overall_risk_level, overall_risk_score=a.overall_risk_score,
            duration_seconds=a.duration_seconds, created_at=a.created_at,
        )
        for a in analyses
    ]


@router.get(
    "/repositories/{repository_id}/impact/entity/{entity_name}",
    response_model=ImpactResultDetail | None,
    summary="Get entity impact",
    description="Get the impact result for a specific entity from the latest analysis.",
)
def get_entity_impact(
    repository_id: int,
    entity_name: str,
    service: ImpactAnalysisService = Depends(_get_service),
):
    result = service.get_entity_impact(repository_id, entity_name)
    if not result:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Entity impact not found")
    return ImpactResultDetail(
        id=result.id, entity_type=result.entity_type, entity_name=result.entity_name,
        file_path=result.file_path, change_type=result.change_type, impact_type=result.impact_type,
        risk_level=result.risk_level, risk_score=result.risk_score,
        direct_dependents=result.direct_dependents, indirect_dependents=result.indirect_dependents,
        recommendations=result.recommendations, details=result.details,
    )


@router.get(
    "/repositories/{repository_id}/impact/risk",
    response_model=RiskAssessmentDetail | None,
    summary="Get risk assessment",
    description="Get the risk assessment from the latest impact analysis.",
)
def get_risk_assessment(
    repository_id: int,
    service: ImpactAnalysisService = Depends(_get_service),
):
    risk = service.get_risk_assessment(repository_id)
    if not risk:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No risk assessment found")
    return RiskAssessmentDetail(
        id=risk.id, risk_level=risk.risk_level, risk_score=risk.risk_score,
        dependency_score=risk.dependency_score, api_score=risk.api_score,
        cross_module_score=risk.cross_module_score, circular_dep_score=risk.circular_dep_score,
        change_frequency_score=risk.change_frequency_score, architecture_score=risk.architecture_score,
        test_recommendations=risk.test_recommendations, summary=risk.summary, factors=risk.factors,
    )


@router.post(
    "/impact/{analysis_id}/export",
    response_model=ImpactExportResponse,
    summary="Export impact analysis",
    description="Export an impact analysis in JSON, Markdown, or HTML format.",
)
def export_impact(
    analysis_id: int,
    request: ImpactExportRequest | None = None,
    service: ImpactAnalysisService = Depends(_get_service),
):
    fmt = request.format if request else "json"
    content = service.export_analysis(analysis_id, fmt)
    if not content:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Impact analysis not found")
    return ImpactExportResponse(content=content, format=fmt)


# ----------------------------------------------------------------------
# Commit Range Comparison & AI Change Explanation
# ----------------------------------------------------------------------

class CommitCompareRequest(BaseModel):
    start_commit: str | None = None
    end_commit: str | None = None


def _extract_github_owner_repo(repo) -> str | None:
    full_name = getattr(repo, "github_full_name", None)
    if full_name and "/" in full_name:
        return full_name.strip()
    url = (getattr(repo, "url", None) or "").strip()
    m = re.search(r"github\.com[:/]([^/]+/[^/]+?)(?:\.git)?/?$", url)
    return m.group(1) if m else None


def _github_headers() -> dict[str, str]:
    headers = {"Accept": "application/vnd.github+json"}
    token = (getattr(settings, "GITHUB_TOKEN", None) or "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _fetch_commits_for_repo(repo, db: Session, limit: int = 30) -> list[dict]:
    owner_repo = _extract_github_owner_repo(repo)
    if owner_repo:
        branch = getattr(repo, "default_branch", None) or "main"
        url = f"https://api.github.com/repos/{owner_repo}/commits"
        try:
            resp = httpx.get(
                url,
                params={"sha": branch, "per_page": limit},
                headers=_github_headers(),
                timeout=12.0,
            )
            if resp.status_code == 200:
                items = resp.json()
                return [
                    {
                        "sha": c.get("sha", ""),
                        "short_sha": (c.get("sha", "") or "")[:7],
                        "message": ((c.get("commit") or {}).get("message") or "").splitlines()[0],
                        "full_message": (c.get("commit") or {}).get("message") or "",
                        "author": ((c.get("commit") or {}).get("author") or {}).get("name") or "Unknown",
                        "date": ((c.get("commit") or {}).get("author") or {}).get("date") or "",
                    }
                    for c in items
                ]
        except Exception as e:
            logger.warning(f"GitHub commits fetch failed for {owner_repo}: {e}")

    local_path = getattr(repo, "local_path", None)
    if local_path and Path(local_path).exists():
        try:
            from git import Repo as GitRepo
            git_repo = GitRepo(local_path)
            return [
                {
                    "sha": c.hexsha,
                    "short_sha": c.hexsha[:7],
                    "message": (c.message or "").splitlines()[0],
                    "full_message": c.message or "",
                    "author": getattr(c.author, "name", "Unknown") or "Unknown",
                    "date": c.committed_datetime.isoformat(),
                }
                for c in git_repo.iter_commits(max_count=limit)
            ]
        except Exception as e:
            logger.warning(f"Local git log failed: {e}")

    from app.repositories.memory_repo import MemoryRepository
    db_commits = MemoryRepository(db).get_commits_by_repository(repo.id, limit=limit)
    return [
        {
            "sha": c.commit_hash,
            "short_sha": (c.commit_hash or "")[:7],
            "message": (c.message or "").splitlines()[0],
            "full_message": c.message or "",
            "author": c.author_name or "Unknown",
            "date": c.committed_at.isoformat() if c.committed_at else "",
        }
        for c in db_commits
    ]


def _generate_change_explanation(
    repo_name: str,
    start_sha: str,
    end_sha: str,
    commits_in_range: list[dict],
    changed_files: list[dict],
    total_additions: int,
    total_deletions: int,
) -> str:
    """Generate a clear text explanation of what changed between start_sha and end_sha."""
    if not changed_files and not commits_in_range:
        return (
            f"No differences were found between `{start_sha[:7]}` and `{end_sha[:7]}` "
            f"in **{repo_name}**. Both commits point to the same code state."
        )

    commit_lines = "\n".join(
        f"- `{c['short_sha']}` ({c['author']}): {c['message']}"
        for c in commits_in_range[:20]
    ) or "- Direct commit comparison"

    file_snippets = []
    budget = 0
    for f in changed_files[:20]:
        patch = (f.get("patch") or "").strip()
        if patch and budget < 14000:
            trimmed = patch[:1600]
            budget += len(trimmed)
            file_snippets.append(
                f"File: {f['filename']} ({f['status']}, +{f['additions']}/-{f['deletions']})\n"
                f"```diff\n{trimmed}\n```"
            )
        else:
            file_snippets.append(
                f"File: {f['filename']} ({f['status']}, +{f['additions']}/-{f['deletions']})"
            )

    gemini_key = (getattr(settings, "GEMINI_API_KEY", "") or "").strip()
    groq_key = (getattr(settings, "GROQ_API_KEY", "") or "").strip()
    llm_key = (getattr(settings, "LLM_API_KEY", "") or "").strip()

    providers: list[tuple[str, str, str, str, float]] = []
    if gemini_key:
        providers.append((
            "Gemini",
            getattr(settings, "GEMINI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai/"),
            gemini_key,
            getattr(settings, "GEMINI_MODEL", "gemini-3.5-flash-lite"),
            25.0,
        ))
    if groq_key:
        providers.append((
            "Groq",
            getattr(settings, "GROQ_BASE_URL", "https://api.groq.com/openai/v1"),
            groq_key,
            getattr(settings, "GROQ_MODEL", "openai/gpt-oss-120b"),
            25.0,
        ))
    if llm_key:
        providers.append((
            "NVIDIA NIM",
            settings.LLM_BASE_URL,
            llm_key,
            settings.LLM_MODEL,
            35.0,
        ))

    if providers:
        from openai import OpenAI
        prompt = (
            f"Analyze the code changes in repository **{repo_name}** from start commit `{start_sha[:7]}` "
            f"to end commit `{end_sha[:7]}`.\n\n"
            f"Summary stats: {len(commits_in_range)} commit(s), {len(changed_files)} file(s) changed, "
            f"+{total_additions} additions, -{total_deletions} deletions.\n\n"
            f"Commits in range:\n{commit_lines}\n\n"
            f"Changed files and diffs:\n" + "\n\n".join(file_snippets) + "\n\n"
            "Write a clear, well-structured Markdown explanation covering:\n"
            "1. **What Changed (Summary)**: Plain-English explanation of what was updated compared to the previous commit.\n"
            "2. **File-by-File Changes**: Bullet points explaining what changed in each modified/added/removed file.\n"
            "3. **Impact & Risk Assessment**: What modules, APIs, or workflows are impacted, any breaking-change risks, and what should be tested."
        )

        for label, base_url, api_key, model_name, timeout_s in providers:
            try:
                client = OpenAI(base_url=base_url, api_key=api_key, timeout=timeout_s)
                completion = client.chat.completions.create(
                    model=model_name,
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "You are a senior software architect explaining git commit diffs clearly in plain English. "
                                "Ground every statement strictly in the provided commits and diff patches."
                            ),
                        },
                        {"role": "user", "content": prompt},
                    ],
                    temperature=0.3,
                    max_tokens=3072,
                )
                text = (completion.choices[0].message.content or "").strip()
                if text:
                    return text
            except Exception as e:
                logger.warning(f"AI diff explanation via {label} ({model_name}) failed: {e}")

    # Deterministic fallback explanation
    lines = [
        f"### What Changed (`{start_sha[:7]}` → `{end_sha[:7]}`)",
        f"Across **{len(commits_in_range)}** commit(s), **{len(changed_files)}** file(s) were updated "
        f"with **+{total_additions}** additions and **-{total_deletions}** deletions.",
        "",
        "### Changed Files",
    ]
    for f in changed_files[:25]:
        lines.append(
            f"- `{f['filename']}` — **{f['status']}** (`+{f['additions']}` / `-{f['deletions']}`)"
        )
    return "\n".join(lines)


@router.get(
    "/repositories/{repository_id}/impact/commits",
    summary="List repository commits for impact comparison",
    description="Fetch recent commits (GitHub API with local/DB fallback) for start/end commit selection.",
)
def get_impact_commits(
    repository_id: int,
    limit: int = 30,
    db: Session = Depends(get_db),
):
    from app.repositories.repository_repo import RepositoryRepository
    repo = RepositoryRepository(db).get_repository_by_id(repository_id)
    if not repo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")
    commits = _fetch_commits_for_repo(repo, db, limit=limit)
    return {"repository_id": repository_id, "commits": commits}


@router.post(
    "/repositories/{repository_id}/impact/compare",
    summary="Compare start and end commits and explain changes",
    description="Compare two commits (start -> end) and return changed files, metrics, and an AI text explanation.",
)
def compare_commits_impact(
    repository_id: int,
    request: CommitCompareRequest | None = None,
    db: Session = Depends(get_db),
):
    from app.repositories.repository_repo import RepositoryRepository
    repo = RepositoryRepository(db).get_repository_by_id(repository_id)
    if not repo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")

    commits = _fetch_commits_for_repo(repo, db, limit=30)
    end_sha = (request.end_commit if request and request.end_commit else None) or (commits[0]["sha"] if commits else None)
    start_sha = (request.start_commit if request and request.start_commit else None) or (
        commits[1]["sha"] if len(commits) > 1 else (commits[0]["sha"] if commits else None)
    )

    if not start_sha or not end_sha:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Not enough commits available to compare.",
        )

    changed_files: list[dict] = []
    commits_in_range: list[dict] = []
    total_additions = 0
    total_deletions = 0

    owner_repo = _extract_github_owner_repo(repo)
    compared_via_github = False
    if owner_repo:
        compare_url = f"https://api.github.com/repos/{owner_repo}/compare/{start_sha}...{end_sha}"
        try:
            resp = httpx.get(compare_url, headers=_github_headers(), timeout=15.0)
            if resp.status_code == 200:
                data = resp.json()
                compared_via_github = True
                for c in data.get("commits", []):
                    commits_in_range.append({
                        "sha": c.get("sha", ""),
                        "short_sha": (c.get("sha", "") or "")[:7],
                        "message": ((c.get("commit") or {}).get("message") or "").splitlines()[0],
                        "author": ((c.get("commit") or {}).get("author") or {}).get("name") or "Unknown",
                        "date": ((c.get("commit") or {}).get("author") or {}).get("date") or "",
                    })
                for f in data.get("files", []):
                    adds = int(f.get("additions") or 0)
                    dels = int(f.get("deletions") or 0)
                    total_additions += adds
                    total_deletions += dels
                    changed_files.append({
                        "filename": f.get("filename", ""),
                        "status": f.get("status", "modified"),
                        "additions": adds,
                        "deletions": dels,
                        "changes": int(f.get("changes") or (adds + dels)),
                        "patch": f.get("patch") or "",
                    })
        except Exception as e:
            logger.warning(f"GitHub compare failed for {owner_repo}: {e}")

    if not compared_via_github:
        local_path = getattr(repo, "local_path", None)
        if local_path and Path(local_path).exists():
            try:
                from git import Repo as GitRepo
                git_repo = GitRepo(local_path)
                base_c = git_repo.commit(start_sha)
                head_c = git_repo.commit(end_sha)
                for c in git_repo.iter_commits(f"{start_sha}..{end_sha}"):
                    commits_in_range.append({
                        "sha": c.hexsha,
                        "short_sha": c.hexsha[:7],
                        "message": (c.message or "").splitlines()[0],
                        "author": getattr(c.author, "name", "Unknown") or "Unknown",
                        "date": c.committed_datetime.isoformat(),
                    })
                diffs = base_c.diff(head_c, create_patch=True)
                for d in diffs:
                    fname = d.b_path or d.a_path or ""
                    status_lbl = "added" if d.new_file else ("removed" if d.deleted_file else ("renamed" if d.renamed_file else "modified"))
                    patch_txt = ""
                    if d.diff:
                        patch_txt = d.diff.decode("utf-8", errors="replace") if isinstance(d.diff, bytes) else d.diff
                    adds = sum(1 for ln in patch_txt.splitlines() if ln.startswith("+") and not ln.startswith("+++"))
                    dels = sum(1 for ln in patch_txt.splitlines() if ln.startswith("-") and not ln.startswith("---"))
                    total_additions += adds
                    total_deletions += dels
                    changed_files.append({
                        "filename": fname,
                        "status": status_lbl,
                        "additions": adds,
                        "deletions": dels,
                        "changes": adds + dels,
                        "patch": patch_txt[:3000],
                    })
            except Exception as e:
                logger.warning(f"Local git compare failed: {e}")

    total_lines = total_additions + total_deletions
    if len(changed_files) >= 12 or total_lines >= 400 or any(f["status"] == "removed" for f in changed_files):
        risk_level = "high"
    elif len(changed_files) >= 4 or total_lines >= 100:
        risk_level = "medium"
    else:
        risk_level = "low"

    explanation = _generate_change_explanation(
        repo_name=repo.name,
        start_sha=start_sha,
        end_sha=end_sha,
        commits_in_range=commits_in_range,
        changed_files=changed_files,
        total_additions=total_additions,
        total_deletions=total_deletions,
    )

    return {
        "repository_id": repository_id,
        "repository_name": repo.name,
        "start_commit": start_sha,
        "end_commit": end_sha,
        "commits_count": len(commits_in_range),
        "files_changed": len(changed_files),
        "total_additions": total_additions,
        "total_deletions": total_deletions,
        "risk_level": risk_level,
        "commits": commits_in_range,
        "files": changed_files,
        "explanation": explanation,
    }
