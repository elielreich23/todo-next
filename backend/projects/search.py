"""Full-text search across tasks, projects, and comments with boolean/tag/date filters."""

import re
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from django.db import connection
from django.db.models import Q, QuerySet

from .models import Project, Task, TaskComment

TOKEN_RE = re.compile(r'(-?"[^"]+"|\S+)')
STATUS_ALIASES = {
    "todo": "todo",
    "to-do": "todo",
    "in-progress": "in_progress",
    "in_progress": "in_progress",
    "done": "completed",
    "completed": "completed",
}


def _parse_date(value: str) -> Optional[datetime.date]:
    try:
        return datetime.strptime(value.strip(), "%Y-%m-%d").date()
    except ValueError:
        return None


def parse_search_query(raw_query: str) -> Dict[str, Any]:
    """Parse boolean operators (AND, OR, NOT, -term), quoted phrases, and inline filters."""
    tokens = TOKEN_RE.findall((raw_query or "").strip())
    groups: List[List[str]] = [[]]
    excluded: List[str] = []
    inline: Dict[str, str] = {}
    negate_next = False

    for token in tokens:
        upper = token.upper()
        if upper == "AND":
            continue
        if upper == "OR":
            if groups[-1]:
                groups.append([])
            negate_next = False
            continue
        if upper == "NOT":
            negate_next = True
            continue

        if ":" in token and not token.startswith('"') and not token.startswith('-"'):
            key, val = token.split(":", 1)
            key_l = key.lower().lstrip("-")
            val_clean = val.strip('"').strip()
            if key_l in {"tag", "category", "status", "priority", "after", "before", "due_after", "due_before"} and val_clean:
                mapped_key = "category" if key_l == "tag" else "due_after" if key_l == "after" else "due_before" if key_l == "before" else key_l
                inline[mapped_key] = val_clean
                negate_next = False
                continue

        is_negated = negate_next or token.startswith("-")
        negate_next = False
        cleaned = token[1:] if token.startswith("-") else token
        if cleaned.startswith('"') and cleaned.endswith('"') and len(cleaned) >= 2:
            cleaned = cleaned[1:-1]
        cleaned = cleaned.strip()
        if not cleaned:
            continue

        if is_negated:
            excluded.append(cleaned)
        else:
            groups[-1].append(cleaned)

    groups = [g for g in groups if g]
    return {"groups": groups, "excluded": excluded, "inline": inline}


def _build_q_for_fields(term: str, fields: List[str]) -> Q:
    q = Q()
    for field in fields:
        q |= Q(**{f"{field}__icontains": term})
    return q


def _apply_parsed_terms(queryset: QuerySet, fields: List[str], parsed: Dict[str, Any], pg_fields: Optional[List[Tuple[str, str]]] = None) -> QuerySet:
    groups = parsed["groups"]
    excluded = parsed["excluded"]

    # Use PostgreSQL SearchVector/SearchQuery/SearchRank when running on Postgres for simple positive queries.
    if (
        connection.vendor == "postgresql"
        and pg_fields
        and groups
        and len(groups) == 1
        and not excluded
    ):
        from django.contrib.postgres.search import SearchQuery, SearchRank, SearchVector

        vector = None
        for field_name, weight in pg_fields:
            part = SearchVector(field_name, weight=weight)
            vector = part if vector is None else vector + part
        query_str = " ".join(groups[0])
        search_query = SearchQuery(query_str, search_type="websearch")
        return queryset.annotate(search_rank=SearchRank(vector, search_query)).filter(search_rank__gt=0.0).order_by("-search_rank")

    if groups:
        or_q = Q()
        for and_terms in groups:
            and_q = Q()
            for term in and_terms:
                and_q &= _build_q_for_fields(term, fields)
            or_q |= and_q
        queryset = queryset.filter(or_q)

    for term in excluded:
        queryset = queryset.exclude(_build_q_for_fields(term, fields))

    return queryset


def run_global_search(user, params: Dict[str, str]) -> Dict[str, Any]:
    """Execute full-text and filtered search across user-accessible tasks, projects, and comments."""
    raw_query = (params.get("q") or "").strip()
    parsed = parse_search_query(raw_query)
    inline = parsed["inline"]

    scope = (params.get("type") or "all").lower()
    raw_status = (params.get("status") or inline.get("status") or "").lower()
    status_val = STATUS_ALIASES.get(raw_status, raw_status)
    priority_val = (params.get("priority") or inline.get("priority") or "").lower()
    category_val = (params.get("tag") or params.get("category") or inline.get("category") or "").strip()
    due_after = _parse_date(params.get("due_after") or inline.get("due_after") or "")
    due_before = _parse_date(params.get("due_before") or inline.get("due_before") or "")

    try:
        limit = max(1, min(50, int(params.get("limit") or 20)))
    except ValueError:
        limit = 20

    has_task_only_filters = bool(status_val or priority_val or category_val or due_after or due_before)

    tasks_qs = (
        Task.objects.filter(Q(owner=user) | Q(assignees=user) | Q(project__owner=user) | Q(project__assignees=user))
        .select_related("project")
        .distinct()
    )
    projects_qs = Project.objects.filter(Q(owner=user) | Q(assignees=user)).distinct()
    comments_qs = (
        TaskComment.objects.filter(
            Q(task__owner=user) | Q(task__assignees=user) | Q(task__project__owner=user) | Q(task__project__assignees=user)
        )
        .select_related("task", "task__project", "author")
        .distinct()
    )

    if status_val:
        tasks_qs = tasks_qs.filter(status=status_val)
    if priority_val:
        tasks_qs = tasks_qs.filter(priority=priority_val)
    if category_val:
        tasks_qs = tasks_qs.filter(category__icontains=category_val)
    if due_after:
        tasks_qs = tasks_qs.filter(due_date__date__gte=due_after)
    if due_before:
        tasks_qs = tasks_qs.filter(due_date__date__lte=due_before)

    tasks_qs = _apply_parsed_terms(
        tasks_qs,
        ["title", "description", "notes", "category", "project__name"],
        parsed,
        pg_fields=[("title", "A"), ("category", "B"), ("description", "C"), ("notes", "D")],
    )
    projects_qs = _apply_parsed_terms(
        projects_qs,
        ["name", "description"],
        parsed,
        pg_fields=[("name", "A"), ("description", "B")],
    )
    comments_qs = _apply_parsed_terms(
        comments_qs,
        ["text", "task__title"],
        parsed,
        pg_fields=[("text", "A")],
    )

    task_results = []
    project_results = []
    comment_results = []

    if scope in {"all", "tasks"}:
        for t in tasks_qs[:limit]:
            task_results.append({
                "id": t.id,
                "type": "task",
                "title": t.title,
                "snippet": (t.description or t.notes or "")[:160],
                "status": t.status,
                "priority": t.priority,
                "category": t.category or "",
                "due_date": t.due_date.isoformat() if t.due_date else None,
                "project_id": t.project_id,
                "project_name": t.project.name if t.project else "",
            })

    if scope in {"all", "projects"} and not has_task_only_filters:
        for p in projects_qs[:limit]:
            project_results.append({
                "id": p.id,
                "type": "project",
                "title": p.name,
                "snippet": (p.description or "")[:160],
                "color": p.color,
                "project_id": p.id,
            })

    if scope in {"all", "comments"} and not has_task_only_filters:
        for c in comments_qs[:limit]:
            comment_results.append({
                "id": c.id,
                "type": "comment",
                "title": c.task.title if c.task else "Task comment",
                "snippet": c.text[:160],
                "author": c.author.full_name or c.author.username if c.author else "",
                "created_at": c.created_at.isoformat(),
                "task_id": c.task_id,
                "project_id": c.task.project_id if c.task else None,
                "project_name": c.task.project.name if c.task and c.task.project else "",
            })

    results = task_results + project_results + comment_results
    return {
        "results": results,
        "counts": {
            "total": len(results),
            "tasks": len(task_results),
            "projects": len(project_results),
            "comments": len(comment_results),
        },
        "applied_filters": {
            "status": status_val or None,
            "priority": priority_val or None,
            "category": category_val or None,
            "due_after": due_after.isoformat() if due_after else None,
            "due_before": due_before.isoformat() if due_before else None,
        },
    }


def get_search_suggestions(user, raw_query: str) -> List[Dict[str, str]]:
    """Return autocomplete suggestions from user's tasks, projects, categories, and operators."""
    q = (raw_query or "").strip()
    suggestions: List[Dict[str, str]] = []
    seen = set()

    def _add(label: str, value: str, kind: str) -> None:
        key = (kind, value.lower())
        if key in seen or not value:
            return
        seen.add(key)
        suggestions.append({"label": label, "value": value, "kind": kind})

    if not q:
        for op, desc in [
            ("status:todo", "Filter by To Do tasks"),
            ("priority:high", "Filter by High priority"),
            ("tag:", "Filter by tag or category"),
            ("after:2026-01-01", "Due on or after date"),
        ]:
            _add(f"{op} — {desc}", op, "operator")
        return suggestions

    tasks_qs = Task.objects.filter(
        Q(owner=user) | Q(assignees=user) | Q(project__owner=user) | Q(project__assignees=user)
    ).distinct()
    projects_qs = Project.objects.filter(Q(owner=user) | Q(assignees=user)).distinct()

    for p in projects_qs.filter(name__icontains=q)[:3]:
        _add(f"Project: {p.name}", p.name, "project")
    for t in tasks_qs.filter(title__icontains=q)[:5]:
        _add(t.title, t.title, "task")
    for cat in (
        tasks_qs.filter(category__icontains=q)
        .exclude(category__isnull=True)
        .exclude(category="")
        .values_list("category", flat=True)
        .distinct()[:3]
    ):
        _add(f"Tag: {cat}", f"tag:{cat}", "tag")

    return suggestions[:8]
