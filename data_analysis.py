"""Reads sample_data.xlsx and computes every aggregate the dashboard needs."""
from collections import Counter, defaultdict
from datetime import datetime

import openpyxl


def _rows(wb, sheet):
    ws = wb[sheet]
    data = list(ws.iter_rows(values_only=True))
    header = data[0]
    out = []
    for r in data[1:]:
        if all(v is None for v in r):
            continue
        out.append(dict(zip(header, r)))
    return out


def load_workbook_data(path):
    wb = openpyxl.load_workbook(path, data_only=True)
    return {
        "departments": _rows(wb, "Departments"),
        "employees": _rows(wb, "Employees"),
        "projects": _rows(wb, "Projects"),
        "tasks": _rows(wb, "Tasks"),
        "meetings": _rows(wb, "Meetings"),
        "weekly": _rows(wb, "Weekly Updates"),
        "activity": _rows(wb, "Activity Log"),
    }


def _round1(x):
    return round(x, 1)


def build_dashboard_data(raw, now=None, department=None):
    now = now or datetime.now()

    full_counts = {
        "departments": len(raw["departments"]),
        "employees": len(raw["employees"]),
        "projects": len(raw["projects"]),
        "tasks": len(raw["tasks"]),
        "meetings": len(raw["meetings"]),
        "weekly_reports": len(raw["weekly"]),
    }
    departments_list = sorted({
        d.get("Department Name") for d in raw["departments"] if d.get("Department Name")
    })

    employees = raw["employees"]
    projects = raw["projects"]
    tasks = raw["tasks"]
    weekly = raw["weekly"]

    if department:
        employees = [e for e in employees if e.get("Department") == department]
        projects = [p for p in projects if p.get("Department") == department]
        tasks = [t for t in tasks if t.get("Department") == department]
        weekly = [w for w in weekly if w.get("Department") == department]

    # ---------- KPIs ----------
    emp_status = Counter(e.get("Employment Status") for e in employees)
    total_budget = sum(p.get("Budget SAR") or 0 for p in projects)
    total_spend = sum(p.get("Actual Spend SAR") or 0 for p in projects)
    utilization = _round1(total_spend / total_budget * 100) if total_budget else 0.0
    avg_progress = _round1(sum(p.get("Progress %") or 0 for p in projects) / len(projects)) if projects else 0.0

    project_status_counts = Counter(p.get("Status") for p in projects)
    open_tasks = [t for t in tasks if t.get("Status") not in ("Completed", "Cancelled")]
    blocked_tasks = [t for t in tasks if t.get("Status") == "Blocked"]
    overdue_tasks = [
        t for t in open_tasks
        if t.get("Due Date") and t["Due Date"] < now
    ]

    kpis = {
        "workforce": {
            "total": len(employees),
            "active": emp_status.get("Active", 0),
            "contractor": emp_status.get("Contractor", 0),
            "on_leave": emp_status.get("On Leave", 0),
        },
        "projects": {
            "total": len(projects),
            "in_progress": project_status_counts.get("In Progress", 0),
            "at_risk": project_status_counts.get("At Risk", 0),
        },
        "budget": {
            "total": total_budget,
            "spent": total_spend,
            "utilization": utilization,
        },
        "avg_progress": avg_progress,
        "tasks": {
            "open": len(open_tasks),
            "blocked": len(blocked_tasks),
            "overdue": len(overdue_tasks),
            "total": len(tasks),
        },
    }

    # ---------- Weekly project health (Green/Amber/Red %) ----------
    health_by_week = defaultdict(lambda: Counter())
    for w in weekly:
        wk = w.get("Week Starting")
        if wk is None:
            continue
        health_by_week[wk][w.get("Health")] += 1
    weeks_sorted = sorted(health_by_week.keys())
    weekly_health = []
    for wk in weeks_sorted:
        c = health_by_week[wk]
        g, a, r = c.get("Green", 0), c.get("Amber", 0), c.get("Red", 0)
        t = g + a + r
        if t == 0:
            continue
        weekly_health.append({
            "week": wk.strftime("%Y-%m-%d"),
            "label": f"{wk.strftime('%b')} {wk.day}" if hasattr(wk, "strftime") else str(wk),
            "green": g, "amber": a, "red": r,
            "green_pct": _round1(g / t * 100),
            "amber_pct": _round1(a / t * 100),
            "red_pct": _round1(r / t * 100),
            "total": t,
        })

    # ---------- Budget utilization by department ----------
    by_dept = defaultdict(lambda: {"budget": 0, "spend": 0, "count": 0})
    for p in projects:
        d = p.get("Department") or "Unknown"
        by_dept[d]["budget"] += p.get("Budget SAR") or 0
        by_dept[d]["spend"] += p.get("Actual Spend SAR") or 0
        by_dept[d]["count"] += 1
    dept_list = sorted(
        ({"name": k, **v} for k, v in by_dept.items()),
        key=lambda x: -x["budget"],
    )
    TOP_N = 8
    if len(dept_list) > TOP_N:
        head, tail = dept_list[:TOP_N], dept_list[TOP_N:]
        other = {
            "name": "Other Departments",
            "budget": sum(d["budget"] for d in tail),
            "spend": sum(d["spend"] for d in tail),
            "count": sum(d["count"] for d in tail),
            "folded": [d["name"] for d in tail],
        }
        dept_list = head + [other]
    for d in dept_list:
        d["utilization"] = _round1(d["spend"] / d["budget"] * 100) if d["budget"] else 0.0

    # ---------- Pipeline / task status ----------
    project_status = [
        {"status": s, "count": c}
        for s, c in sorted(project_status_counts.items(), key=lambda x: -x[1])
    ]
    task_status_counts = Counter(t.get("Status") for t in tasks)
    task_status = [
        {"status": s, "count": c}
        for s, c in sorted(task_status_counts.items(), key=lambda x: -x[1])
    ]

    # ---------- Headcount by department ----------
    headcount_counts = Counter(e.get("Department") for e in employees)
    headcount = [
        {"name": d, "count": c}
        for d, c in sorted(headcount_counts.items(), key=lambda x: -x[1])
    ]

    # ---------- Workforce composition ----------
    composition = {
        "active": emp_status.get("Active", 0),
        "contractor": emp_status.get("Contractor", 0),
        "on_leave": emp_status.get("On Leave", 0),
    }

    # ---------- Projects needing attention (At Risk) ----------
    attention = [p for p in projects if p.get("Status") == "At Risk"]
    attention.sort(key=lambda p: -(p.get("Actual Spend SAR") or 0))
    attention_projects = []
    for p in attention:
        budget = p.get("Budget SAR") or 0
        spend = p.get("Actual Spend SAR") or 0
        attention_projects.append({
            "name": p.get("Project Name"),
            "department": p.get("Department"),
            "owner": p.get("Owner"),
            "risk": p.get("Risk Level"),
            "progress": p.get("Progress %"),
            "budget": budget,
            "spend": spend,
            "utilization": _round1(spend / budget * 100) if budget else 0.0,
        })

    return {
        "generated_at": now.strftime("%Y-%m-%d"),
        "selected_department": department,
        "departments_list": departments_list,
        "kpis": kpis,
        "weekly_health": weekly_health,
        "budget_by_dept": dept_list,
        "project_status": project_status,
        "task_status": task_status,
        "headcount": headcount,
        "composition": composition,
        "attention_projects": attention_projects,
        "counts": full_counts,
    }


def get_dashboard_data(path, now=None, department=None):
    raw = load_workbook_data(path)
    return build_dashboard_data(raw, now=now, department=department)
