import { ArrowDownUp, ChevronLeft, ChevronRight, ClipboardList, MapPin, Search } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { categories, dateLabel, issueLabel, priorities, statuses, type Issue } from "@/types/registry";

export function StatusBadge({ value }: { value: number }) {
  return <span className={"badge status-" + value}><span aria-hidden="true" />{statuses[value]}</span>;
}

export function PriorityBadge({ value }: { value: number }) {
  return <span className={"badge priority-" + value}>{priorities[value]}</span>;
}

export function FilterSelect({ label, values, value, onChange }: { label: string; values: readonly string[]; value: string; onChange: (value: string) => void }) {
  return <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">{label}</option>
    {values.map((entry, index) => <option value={index} key={entry}>{entry}</option>)}
  </select>;
}

export function Pagination({ page, size, count, onChange }: { page: number; size: number; count: number; onChange: (page: number) => void }) {
  if (count === 0) return null;
  const last = Math.ceil(count / size);
  return <div className="pagination">
    <span>{page * size + 1}–{Math.min(count, (page + 1) * size)} sur {count}</span>
    <div>
      <Button variant="outline" size="icon" disabled={page <= 0} aria-label="Page précédente" onClick={() => onChange(page - 1)}><ChevronLeft size={17} /></Button>
      <span>{page + 1} / {last}</span>
      <Button variant="outline" size="icon" disabled={page + 1 >= last} aria-label="Page suivante" onClick={() => onChange(page + 1)}><ChevronRight size={17} /></Button>
    </div>
  </div>;
}

export function IssueTable({ rows, emptyTitle = "Aucun signalement", emptyDescription, management = false }: {
  rows: Issue[]; emptyTitle?: string; emptyDescription?: string; management?: boolean;
}) {
  if (!rows.length) return <EmptyState title={emptyTitle} description={emptyDescription} icon={ClipboardList} />;
  return <div className="table-scroll"><table>
    <thead><tr><th>Signalement</th><th>Localisation</th><th>Priorité</th><th>Statut</th><th>Inscrit le</th><th className="table-action">{management ? "Gestion" : "Détail"}</th></tr></thead>
    <tbody>{rows.map((issue) => <tr key={String(issue.id)}>
      <td><span className="table-title">{categories[issue.issueType]}</span><span className="muted table-id">{issueLabel(issue)}</span></td>
      <td><span className="inline"><MapPin size={14} />{issue.location}</span></td>
      <td><PriorityBadge value={issue.priority} /></td>
      <td><StatusBadge value={issue.status} /></td>
      <td className="muted nowrap">{dateLabel(issue.createdAt)}</td>
      <td className="table-action"><Button asChild size="sm" variant="ghost"><Link aria-label={"Ouvrir " + issueLabel(issue)} to={"/signalements/" + issue.id}>{management ? "Gérer" : "Ouvrir"}<ChevronRight size={15} /></Link></Button></td>
    </tr>)}</tbody>
  </table></div>;
}

export function IssueBrowser({ issues, management = false, emptyTitle, emptyDescription }: {
  issues: Issue[]; management?: boolean; emptyTitle?: string; emptyDescription?: string;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState(management ? "priority" : "recent");
  const [page, setPage] = useState(0);
  const pageSize = 8;
  const query = search.trim().toLowerCase();
  const rows = issues.filter((issue) =>
    (!query || [issueLabel(issue), String(issue.id), issue.location].some((item) => item.toLowerCase().includes(query))) &&
    (category === "" || issue.issueType === Number(category)) &&
    (priority === "" || issue.priority === Number(priority)) &&
    (status === "" || issue.status === Number(status)),
  ).sort((a, b) => {
    if (sort === "priority" && a.priority !== b.priority) return b.priority - a.priority;
    const direction = sort === "oldest" ? 1 : -1;
    return a.id === b.id ? 0 : (a.id < b.id ? -1 : 1) * direction;
  });
  const visiblePage = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));

  return <section className="panel">
    <div className="filterbar">
      <label className="search-field"><Search size={17} /><input aria-label="Rechercher un signalement" placeholder="Identifiant ou localisation" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></label>
      <FilterSelect label="Toutes catégories" values={categories} value={category} onChange={(value) => { setCategory(value); setPage(0); }} />
      <FilterSelect label="Toutes priorités" values={priorities} value={priority} onChange={(value) => { setPriority(value); setPage(0); }} />
      <FilterSelect label="Tous statuts" values={statuses} value={status} onChange={(value) => { setStatus(value); setPage(0); }} />
      {management && <label className="sort-control"><ArrowDownUp size={16} /><select aria-label="Trier par" value={sort} onChange={(event) => { setSort(event.target.value); setPage(0); }}><option value="priority">Priorité</option><option value="recent">Plus récents</option><option value="oldest">Plus anciens</option></select></label>}
    </div>
    <IssueTable rows={rows.slice(visiblePage * pageSize, (visiblePage + 1) * pageSize)} management={management}
      emptyTitle={issues.length ? "Aucun résultat" : emptyTitle}
      emptyDescription={issues.length ? "Modifiez la recherche ou les filtres." : emptyDescription} />
    <Pagination page={visiblePage} count={rows.length} size={pageSize} onChange={setPage} />
  </section>;
}
