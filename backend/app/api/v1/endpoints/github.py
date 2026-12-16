"""API endpoints for the GitHub Integration & Automation Engine."""
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.engines.github_engine.github_service import GitHubService
from app.engines.github_engine.webhook_handler import WebhookHandler
from app.schemas.github import (
    GitHubConnectRequest, GitHubConnectResponse, GitHubDisconnectResponse,
    ConnectedRepositoryDetail, GitHubSyncResponse,
    PipelineJobDetail, PullRequestAnalysisDetail, WebhookResponse,
)
from app.core.logging import get_logger

logger = get_logger(__name__)

router = APIRouter()


def _get_service(db: Session = Depends(get_db)) -> GitHubService:
    return GitHubService(db)


def _get_webhook_handler(db: Session = Depends(get_db)) -> WebhookHandler:
    return WebhookHandler(db)


@router.post(
    "/github/connect",
    response_model=GitHubConnectResponse,
    summary="Connect a GitHub repository",
)
def connect_repository(
    request: GitHubConnectRequest,
    service: GitHubService = Depends(_get_service),
):
    result = service.connect_repository(
        github_account_id=request.github_account_id,
        github_repo_id=request.github_repo_id,
        full_name=request.full_name,
        repository_id=request.repository_id,
        default_branch=request.default_branch,
        is_private=request.is_private,
    )
    return GitHubConnectResponse(**result)


@router.post(
    "/github/disconnect",
    response_model=GitHubDisconnectResponse,
    summary="Disconnect a repository",
)
def disconnect_repository(
    repo_id: int,
    service: GitHubService = Depends(_get_service),
):
    result = service.disconnect_repository(repo_id)
    if result["status"] == "not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")
    return GitHubDisconnectResponse(**result)


@router.get(
    "/github/repositories",
    response_model=list[ConnectedRepositoryDetail],
    summary="List connected repositories",
)
def list_repositories(
    account_id: int,
    service: GitHubService = Depends(_get_service),
):
    repos = service.get_connected_repositories(account_id)
    return [ConnectedRepositoryDetail(**r) for r in repos]


@router.post(
    "/github/repositories/{repo_id}/sync",
    response_model=GitHubSyncResponse,
    summary="Sync a connected repository",
)
def sync_repository(
    repo_id: int,
    service: GitHubService = Depends(_get_service),
):
    result = service.sync_repository(repo_id)
    if result["status"] == "not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Repository not found")
    return GitHubSyncResponse(**result)


@router.get(
    "/github/jobs",
    response_model=list[PipelineJobDetail],
    summary="List pipeline jobs",
)
def list_jobs(
    repo_id: int,
    limit: int = 20,
    service: GitHubService = Depends(_get_service),
):
    jobs = service.get_jobs(repo_id, limit)
    return [PipelineJobDetail(**j) for j in jobs]


@router.get(
    "/github/jobs/{job_id}",
    response_model=PipelineJobDetail,
    summary="Get job details",
)
def get_job(
    job_id: int,
    service: GitHubService = Depends(_get_service),
):
    job = service.get_job(job_id)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    return PipelineJobDetail(**job)


@router.get(
    "/github/pull-requests/{pr_id}",
    response_model=PullRequestAnalysisDetail,
    summary="Get pull request analysis",
)
def get_pr_analysis(
    pr_id: int,
    service: GitHubService = Depends(_get_service),
):
    pra = service.get_pr_analysis(pr_id)
    if not pra:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="PR analysis not found")
    return PullRequestAnalysisDetail(**pra)


@router.post(
    "/github/webhook",
    response_model=WebhookResponse,
    summary="GitHub webhook endpoint",
    description="Receives GitHub webhook events and processes them asynchronously.",
)
async def github_webhook(
    request: Request,
    handler: WebhookHandler = Depends(_get_webhook_handler),
):
    event_type = request.headers.get("X-GitHub-Event", "")
    delivery_id = request.headers.get("X-GitHub-Delivery", "unknown")
    signature = request.headers.get("X-Hub-Signature-256", "")
    raw_body = await request.body()

    try:
        import json
        payload = json.loads(raw_body)
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid JSON payload")

    logger.info(f"Webhook received: event={event_type} delivery={delivery_id}")
    result = handler.handle_webhook(
        event_type=event_type,
        delivery_id=delivery_id,
        payload=payload,
        signature=signature,
        raw_body=raw_body,
    )
    return WebhookResponse(
        status=result.get("status", "processed"),
        job_id=result.get("job_id"),
        reason=result.get("reason"),
    )


@router.get(
    "/github/monitoring",
    summary="Latest commits for connected repositories",
    description="Fetch the latest commit for each connected GitHub repository.",
)
def get_repository_monitoring(db: Session = Depends(get_db)):
    from typing import Any
    import httpx
    from sqlalchemy import desc
    from app.models.github import ConnectedRepository, RepositorySync

    repos = (
        db.query(ConnectedRepository)
        .filter(ConnectedRepository.is_active.is_(True))
        .order_by(desc(ConnectedRepository.last_synced_at), desc(ConnectedRepository.created_at))
        .all()
    )

    results: list[dict[str, Any]] = []
    with httpx.Client(timeout=4.0, headers={"User-Agent": "AutoDocOps", "Accept": "application/vnd.github+json"}) as client:
        for cr in repos:
            branch = cr.selected_branch or cr.default_branch or "main"
            item: dict[str, Any] = {
                "connected_repo_id": cr.id,
                "repository_id": cr.repository_id,
                "full_name": cr.full_name,
                "branch": branch,
                "sync_status": cr.sync_status,
                "commit_sha": None,
                "commit_message": None,
                "commit_author": None,
                "commit_date": cr.last_synced_at.isoformat() if cr.last_synced_at else None,
                "commit_url": None,
            }

            try:
                resp = client.get(
                    f"https://api.github.com/repos/{cr.full_name}/commits",
                    params={"sha": branch, "per_page": 1},
                )
                if resp.status_code == 200:
                    commits = resp.json()
                    if isinstance(commits, list) and commits:
                        c0 = commits[0]
                        commit_meta = c0.get("commit", {})
                        author_meta = commit_meta.get("author") or {}
                        item["commit_sha"] = (c0.get("sha") or "")[:7]
                        item["commit_message"] = (commit_meta.get("message") or "").split("\n")[0]
                        item["commit_author"] = author_meta.get("name") or (c0.get("author") or {}).get("login")
                        item["commit_date"] = author_meta.get("date")
                        item["commit_url"] = c0.get("html_url")
            except Exception as e:
                logger.debug(f"GitHub commit fetch failed for {cr.full_name}: {e}")

            if not item["commit_sha"]:
                latest_sync = (
                    db.query(RepositorySync)
                    .filter(RepositorySync.connected_repository_id == cr.id)
                    .order_by(desc(RepositorySync.created_at))
                    .first()
                )
                if latest_sync and latest_sync.commit_hash:
                    item["commit_sha"] = latest_sync.commit_hash[:7]
                    item["commit_message"] = f"Synced {latest_sync.sync_type} on {branch}"

            results.append(item)

    results.sort(key=lambda x: x.get("commit_date") or "", reverse=True)
    return results
