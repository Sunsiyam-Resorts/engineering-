import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useData } from "../../engineering/useData";
import { dateLabel, type Person } from "../../engineering/api";
import {
  toolStatus,
  toolStatuses,
  issueOverdue,
  type Tool,
  type ToolsData,
} from "../../engineering/tools";
import { Empty, LoadState } from "../../components/engineering/UI";
import { Icon } from "../../components/engineering/Icon";
import {
  ToolForm,
  IssueToolForm,
  ReturnToolForm,
} from "../../components/engineering/ToolForms";
export function ToolBadge({ tool }: { tool: Tool }) {
  const status = toolStatus(tool);
  return (
    <span className={`status-pill tool-status-${status.toLowerCase()}`}>
      {toolStatuses[status]}
    </span>
  );
}
export default function Tools() {
  const { session } = useAuth();
  const admin = session?.user?.role === "ADMIN";
  const [params, setParams] = useSearchParams();
  const source = useData<ToolsData>("/tools?" + params.toString());
  const team = useData<{ users: Person[] }>("/team");
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [create, setCreate] = useState(false);
  const [handover, setHandover] = useState<{
    kind: "issue" | "return";
    tool: Tool;
  } | null>(null);
  const data = source.data;
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next);
  }
  function find(event: FormEvent) {
    event.preventDefault();
    update("search", search.trim());
  }
  const action = (tool: Tool) =>
    admin ? (
      tool.currentIssue ? (
        <button
          className="secondary-button text-sm"
          onClick={() => setHandover({ kind: "return", tool })}
        >
          Record return
        </button>
      ) : tool.serviceStatus === "ACTIVE" ? (
        <button
          className="primary-button text-sm"
          onClick={() => setHandover({ kind: "issue", tool })}
        >
          Issue tool
        </button>
      ) : (
        <Link
          className="text-sm font-medium text-teal-700 hover:underline"
          to={`/tools/${tool.id}`}
        >
          View details
        </Link>
      )
    ) : (
      <Link
        className="text-sm font-medium text-teal-700 hover:underline"
        to={`/tools/${tool.id}`}
      >
        View details
      </Link>
    );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Tools & assignments</h1>
          <p>Track tool availability, handovers and returns.</p>
        </div>
        {admin && (
          <div className="flex flex-wrap gap-3"><Link className="secondary-button" to="/administration/tool-categories">Manage categories</Link>
          <button className="primary-button" onClick={() => setCreate(true)}>
            <Icon name="plus" />
            Register tool
          </button></div>
        )}
      </div>
      {data && (
        <div className="mb-7 grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[
            {
              label: "Available",
              value: data.stats.available,
              status: "AVAILABLE",
              icon: "tools",
              tone: "teal",
            },
            {
              label: "Issued to staff",
              value: data.stats.issued,
              status: "ISSUED",
              icon: "user",
              tone: "blue",
            },
            {
              label: "Overdue returns",
              value: data.stats.overdue,
              status: "OVERDUE",
              icon: "clock",
              tone: "red",
            },
            {
              label: "Under maintenance",
              value: data.stats.maintenance,
              status: "MAINTENANCE",
              icon: "maintenance",
              tone: "amber",
            },
          ].map((stat) => (
            <button
              key={stat.status}
              className="stat-card text-left"
              onClick={() => {
                const next = new URLSearchParams();
                next.set("status", stat.status);
                setParams(next);
                setSearch("");
              }}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-slate-500">
                  {stat.label}
                </span>
                <span className={`stat-icon hidden sm:grid stat-${stat.tone}`}>
                  <Icon name={stat.icon} />
                </span>
              </div>
              <strong className="mt-4 block text-4xl font-semibold tracking-tight">
                {stat.value}
              </strong>
            </button>
          ))}
        </div>
      )}
      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold">
            Tool register{" "}
            <span className="ml-2 text-sm font-normal text-slate-400">
              {data?.stats.total ?? 0} registered
            </span>
          </h2>
          <button
            className={`secondary-button text-sm ${params.get("issuedTo") === "me" ? "border-teal-700 bg-teal-50 text-teal-800" : ""}`}
            aria-pressed={params.get("issuedTo") === "me"}
            onClick={() =>
              update("issuedTo", params.get("issuedTo") === "me" ? "" : "me")
            }
          >
            My issued tools
          </button>
        </div>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-5">
          <form onSubmit={find} className="min-w-48 flex-1">
            <label className="sr-only" htmlFor="toolSearch">
              Search tools
            </label>
            <div className="relative">
              <span className="absolute left-3 top-3 text-slate-400">
                <Icon name="search" className="h-4 w-4" />
              </span>
              <input
                id="toolSearch"
                type="search"
                className="input pl-9 pr-20"
                maxLength={160}
                placeholder="Search name, tag, category, model or serial"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <button
                type="submit"
                className="absolute right-3 top-3 text-xs font-semibold text-teal-700"
              >
                Search
              </button>
            </div>
          </form>
          <div>
            <label className="sr-only" htmlFor="toolStatusFilter">
              Tool status
            </label>
            <select
              id="toolStatusFilter"
              className="input min-w-36"
              value={params.get("status") ?? ""}
              onChange={(event) => update("status", event.target.value)}
            >
              <option value="">All statuses</option>
              {Object.entries(toolStatuses).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="sr-only" htmlFor="toolStaffFilter">
              Issued to
            </label>
            <select
              id="toolStaffFilter"
              className="input min-w-40"
              value={params.get("issuedTo") ?? ""}
              onChange={(event) => update("issuedTo", event.target.value)}
            >
              <option value="">All staff</option>
              <option value="me">Issued to me</option>
              {/^[a-f0-9-]{36}$/i.test(params.get("issuedTo") ?? "") &&
                !team.data?.users.some(
                  (u) => u.id === params.get("issuedTo"),
                ) && (
                  <option value={params.get("issuedTo")!}>
                    Selected staff account
                  </option>
                )}
              {team.data?.users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.fullName
                    ? `${user.fullName} (${user.username})`
                    : user.username}
                </option>
              ))}
            </select>
          </div>
          {params.size > 0 && (
            <button
              className="text-sm font-medium text-teal-700 underline"
              onClick={() => {
                setParams({});
                setSearch("");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
        <div className="px-5">
          <LoadState {...source} retry={source.reload} />
        </div>
        {data &&
          !source.loading &&
          !source.error &&
          (data.tools.length ? (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="ops-table">
                  <thead>
                    <tr>
                      <th>Tool</th>
                      <th>Status</th>
                      <th>Issued to</th>
                      <th>Expected return</th>
                      <th>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.tools.map((tool) => (
                      <tr key={tool.id}>
                        <td>
                          <Link
                            className="group block"
                            to={`/tools/${tool.id}`}
                          >
                            <span className="mb-1 block font-mono text-xs font-semibold text-teal-700">
                              {tool.assetTag}
                            </span>
                            <span className="font-medium text-slate-800 group-hover:text-teal-700">
                              {tool.name}
                            </span>
                            {tool.modelNumber && <span className="mt-1 block text-xs text-slate-500">Model: {tool.modelNumber}</span>}
                            {tool.category && (
                              <span className="mt-1 block text-sm text-slate-500">
                                {tool.category}
                              </span>
                            )}
                          </Link>
                        </td>
                        <td>
                          <ToolBadge tool={tool} />
                        </td>
                        <td>
                          {tool.currentIssue ? (
                            <span className="flex items-center gap-2">
                              <span className="avatar-small">
                                {tool.currentIssue.staff.username
                                  .slice(0, 2)
                                  .toUpperCase()}
                              </span>
                              {tool.currentIssue.staff.username}
                            </span>
                          ) : (
                            <span className="text-slate-400">Not issued</span>
                          )}
                        </td>
                        <td
                          className={
                            tool.currentIssue &&
                            issueOverdue(tool.currentIssue, data.today)
                              ? "font-medium text-red-700"
                              : "text-slate-500"
                          }
                        >
                          {tool.currentIssue?.expectedReturnAt
                            ? dateLabel(tool.currentIssue.expectedReturnAt)
                            : "—"}
                          {tool.currentIssue &&
                            issueOverdue(tool.currentIssue, data.today) && (
                              <span className="mt-1 block text-xs">
                                Overdue
                              </span>
                            )}
                        </td>
                        <td>{action(tool)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="divide-y divide-slate-100 md:hidden">
                {data.tools.map((tool) => (
                  <article key={tool.id} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <Link to={`/tools/${tool.id}`}>
                        <span className="block font-mono text-xs font-semibold text-teal-700">
                          {tool.assetTag}
                        </span>
                        <h3 className="mt-1 font-semibold">{tool.name}</h3>
                      </Link>
                      <ToolBadge tool={tool} />
                    </div>
                    <p className="mt-3 text-sm text-slate-500">
                      {tool.currentIssue
                        ? `Issued to ${tool.currentIssue.staff.username}`
                        : "Not currently issued"}
                    </p>
                    {tool.currentIssue?.expectedReturnAt && (
                      <p
                        className={`mt-2 text-sm ${issueOverdue(tool.currentIssue, data.today) ? "font-medium text-red-700" : "text-slate-500"}`}
                      >
                        {issueOverdue(tool.currentIssue, data.today)
                          ? "Overdue · "
                          : "Expected return · "}
                        {dateLabel(tool.currentIssue.expectedReturnAt)}
                      </p>
                    )}
                    <div className="mt-4">{action(tool)}</div>
                  </article>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-4 text-sm text-slate-500">
                <p>
                  {data.total} matching tool{data.total === 1 ? "" : "s"} · Page{" "}
                  {data.page} of{" "}
                  {Math.max(1, Math.ceil(data.total / data.limit))}
                </p>
                <div className="flex gap-2">
                  <button
                    className="secondary-button text-sm"
                    disabled={data.page <= 1}
                    onClick={() => update("page", String(data.page - 1))}
                  >
                    Previous
                  </button>
                  <button
                    className="secondary-button text-sm"
                    disabled={data.page * data.limit >= data.total}
                    onClick={() => update("page", String(data.page + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          ) : (
            <Empty
              icon="tools"
              title={
                params.size ? "No matching tools" : "Start your tool register"
              }
              action={
                params.size ? (
                  <button
                    className="secondary-button"
                    onClick={() => {
                      setParams({});
                      setSearch("");
                    }}
                  >
                    Clear filters
                  </button>
                ) : admin ? (
                  <button
                    className="primary-button"
                    onClick={() => setCreate(true)}
                  >
                    Register your first tool
                  </button>
                ) : undefined
              }
            >
              {params.size
                ? "Try another search, status or staff filter."
                : "Give each physical tool its own tag, then issue it to a staff member and record its return."}
            </Empty>
          ))}
      </section>
      {!admin && (
        <p className="mt-5 text-sm text-slate-500">
          Administrators issue tools and confirm physical returns. Use My issued
          tools to see what is currently assigned to you.
        </p>
      )}
      {create && (
        <ToolForm
          onClose={() => setCreate(false)}
          onSaved={() => {
            setCreate(false);
            source.reload();
          }}
        />
      )}
      {handover?.kind === "issue" && data && (
        <IssueToolForm
          tool={handover.tool}
          today={data.today}
          onClose={() => setHandover(null)}
          onSaved={() => {
            setHandover(null);
            source.reload();
          }}
        />
      )}
      {handover?.kind === "return" && (
        <ReturnToolForm
          tool={handover.tool}
          timeZone={data?.timeZone}
          onClose={() => setHandover(null)}
          onSaved={() => {
            setHandover(null);
            source.reload();
          }}
        />
      )}
    </>
  );
}
