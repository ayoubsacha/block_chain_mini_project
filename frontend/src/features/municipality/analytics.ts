import { categories, priorities, statuses, type Issue } from "@/types/registry";

export function summarizeIssues(issues: Issue[]) {
  const byStatus = statuses.map((name, index) => ({ name, value: issues.filter((issue) => issue.status === index).length }));
  const byCategory = categories.map((name, index) => ({ name, value: issues.filter((issue) => issue.issueType === index).length }));
  const byPriority = priorities.map((name, index) => ({ name, value: issues.filter((issue) => issue.priority === index).length }));
  const days = new Map<string, number>();
  for (const { reportDate } of issues) {
    const day = new Date(reportDate * 1000).toISOString().slice(0, 10);
    days.set(day, (days.get(day) ?? 0) + 1);
  }
  const activity = [...days].sort(([a], [b]) => a.localeCompare(b)).slice(-10)
    .map(([day, value]) => ({ name: day.slice(8) + "/" + day.slice(5, 7), value }));
  return { byStatus, byCategory, byPriority, activity, high: byPriority[2].value + byPriority[3].value };
}
