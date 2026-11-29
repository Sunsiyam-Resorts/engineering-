import { useState } from "react";
import { Link } from "react-router-dom";
import type { WorkOrder } from "../../engineering/api";
import { timestampLabel } from "../../engineering/api";
import type { Tool, ToolsData } from "../../engineering/tools";
import { useData } from "../../engineering/useData";
import { useAuth } from "../../hooks/useAuth";
import { IssueToolForm, ReturnToolForm } from "./ToolForms";
import { Dialog, LoadState } from "./UI";
export function JobTools({
  order,
  onChanged,
}: {
  order: WorkOrder;
  onChanged: () => void;
}) {
  const { session } = useAuth();
  const admin = session?.user?.role === "ADMIN";
  const [issue, setIssue] = useState(false),
    [selected, setSelected] = useState<Tool | null>(null),
    [returning, setReturning] = useState<Pick<
      Tool,
      "id" | "name" | "assetTag" | "currentIssue"
    > | null>(null);
  const records = order.toolIssues ?? [],
    active = records.filter((i) => !i.returnedAt);
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Tools for this job</h2>
          <p>
            {active.length} still issued in this list · showing up to 100 recent
            issues. Closing a job does not return its tools.
          </p>
        </div>
        {admin &&
          !!order.assignedToId &&
          ["OPEN", "IN_PROGRESS", "WAITING"].includes(order.status) && (
            <button className="secondary-button" onClick={() => setIssue(true)}>
              Issue tool for job
            </button>
          )}
      </div>
      {!records.length ? (
        <p className="px-6 pb-6 text-sm text-slate-500">
          No tool issues linked to this job.
          {!order.assignedToId
            ? " Assign a staff member before issuing tools."
            : ""}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {records.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
            >
              <div>
                <Link
                  className="font-semibold text-teal-800"
                  to={`/tools/${i.tool.id}`}
                >
                  {i.tool.assetTag} · {i.tool.name}
                </Link>
                <p className="mt-2 text-sm text-slate-500">
                  {i.staff.username} ·{" "}
                  {i.returnedAt
                    ? `Returned ${timestampLabel(i.returnedAt, order.timeZone, true)}`
                    : `Issued ${timestampLabel(i.issuedAt, order.timeZone, true)}`}
                </p>
              </div>
              {admin && !i.returnedAt && (
                <button
                  className="secondary-button"
                  onClick={() =>
                    setReturning({
                      id: i.tool.id,
                      assetTag: i.tool.assetTag,
                      name: i.tool.name,
                      currentIssue: i,
                    })
                  }
                >
                  Record physical return
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {issue && (
        <AvailableTools
          onClose={() => setIssue(false)}
          onSelect={(tool) => {
            setIssue(false);
            setSelected(tool);
          }}
        />
      )}
      {selected && (
        <IssueToolForm
          tool={selected}
          workOrder={order}
          today={new Intl.DateTimeFormat("en-CA", {
            timeZone: order.timeZone ?? "Indian/Maldives",
          }).format(new Date())}
          onClose={() => setSelected(null)}
          onSaved={() => {
            setSelected(null);
            onChanged();
          }}
        />
      )}
      {returning && (
        <ReturnToolForm
          tool={returning}
          timeZone={order.timeZone}
          onClose={() => setReturning(null)}
          onSaved={() => {
            setReturning(null);
            onChanged();
          }}
        />
      )}
    </section>
  );
}
function AvailableTools({
  onClose,
  onSelect,
}: {
  onClose: () => void;
  onSelect: (tool: Tool) => void;
}) {
  const [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1);
  const source = useData<ToolsData>(
    `/tools?status=AVAILABLE&page=${page}&search=${encodeURIComponent(query)}`,
  );
  return (
    <Dialog title="Choose an available tool" onClose={onClose}>
      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search);
          setPage(1);
        }}
      >
        <input
          className="input"
          aria-label="Find available tool"
          value={search}
          maxLength={160}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button className="secondary-button">Search</button>
      </form>
      <LoadState {...source} retry={source.reload} />
      <ul className="space-y-3">
        {source.data?.tools.map((t) => (
          <li
            key={t.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
          >
            <span className="text-sm">
              {t.assetTag} · {t.name}
            </span>
            <button className="secondary-button" onClick={() => onSelect(t)}>
              Choose
            </button>
          </li>
        ))}
      </ul>
      {source.data && !source.data.tools.length && (
        <p className="text-sm">No available tools match.</p>
      )}
      <div className="mt-5 flex justify-between gap-3">
        <button
          className="secondary-button"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </button>
        <button
          className="secondary-button"
          disabled={
            !source.data || page * source.data.limit >= source.data.total
          }
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
    </Dialog>
  );
}
