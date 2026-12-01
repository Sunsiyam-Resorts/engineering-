import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useData } from "../../engineering/useData";
import { dateLabel, timestampLabel } from "../../engineering/api";
import { issueOverdue, type ToolDetailData } from "../../engineering/tools";
import { Empty, LoadState } from "../../components/engineering/UI";
import {
  ToolForm,
  IssueToolForm,
  ReturnToolForm,
} from "../../components/engineering/ToolForms";
import { Icon } from "../../components/engineering/Icon";
import { ToolBadge } from "./Tools";
export default function ToolDetail() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const source = useData<ToolDetailData>(`/tools/${id}?${params}`);
  const { session } = useAuth();
  const admin = session?.user?.role === "ADMIN";
  const [form, setForm] = useState<"edit" | "issue" | "return" | null>(null);
  const data = source.data;
  const tool = data?.tool;
  function saved() {
    setForm(null);
    setParams({});
    source.reload();
  }
  return (
    <>
      <Link
        to="/tools"
        className="mb-6 inline-block text-sm font-medium text-teal-700 hover:underline"
      >
        Back to tools
      </Link>
      <LoadState {...source} retry={source.reload} />
      {data && tool && !source.error && (
        <>
          <div className="page-heading">
            <div>
              <div className="mb-3 flex items-center gap-3">
                <span className="font-mono text-sm font-semibold text-teal-700">
                  {tool.assetTag}
                </span>
                <ToolBadge tool={tool} />
              </div>
              <h1>{tool.name}</h1>
              <p>{tool.category || "Department tool"}</p>
            </div>
            {admin && (
              <div className="flex flex-wrap gap-3">
                <button
                  className="secondary-button"
                  disabled={source.loading}
                  onClick={() => setForm("edit")}
                >
                  <Icon name="edit" className="h-4 w-4" />
                  Edit tool
                </button>
                {tool.currentIssue ? (
                  <button
                    className="primary-button"
                    disabled={source.loading}
                    onClick={() => setForm("return")}
                  >
                    <Icon name="check" />
                    Record return
                  </button>
                ) : (
                  tool.serviceStatus === "ACTIVE" && (
                    <button
                      className="primary-button"
                      disabled={source.loading}
                      onClick={() => setForm("issue")}
                    >
                      <Icon name="user" />
                      Issue tool
                    </button>
                  )
                )}
              </div>
            )}
          </div>
          <div className="mb-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className="panel">
              <div className="panel-heading">
                <h2>Current assignment</h2>
                <Icon name="user" className="h-5 w-5 text-slate-400" />
              </div>
              {tool.currentIssue ? (
                <div className="px-6 pb-6">
                  <div className="mb-5 flex items-center gap-3">
                    <span className="avatar-small h-11 w-11 text-sm">
                      {tool.currentIssue.staff.username
                        .slice(0, 2)
                        .toUpperCase()}
                    </span>
                    <div>
                      <h3 className="font-semibold">
                        {tool.currentIssue.staff.username}
                      </h3>
                      <p className="mt-1 text-sm text-slate-500">
                        Currently responsible for this tool
                      </p>
                    </div>
                  </div>
                  <dl className="grid gap-5 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-slate-400">Issued at</dt>
                      <dd className="mt-1.5 font-medium">
                        {timestampLabel(
                          tool.currentIssue.issuedAt,
                          data.timeZone,
                          true,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">Issued by</dt>
                      <dd className="mt-1.5 font-medium">
                        {tool.currentIssue.issuedBy.username}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">
                        Expected return
                      </dt>
                      <dd
                        className={`mt-1.5 font-medium ${issueOverdue(tool.currentIssue, data.today) ? "text-red-700" : ""}`}
                      >
                        {tool.currentIssue.expectedReturnAt
                          ? dateLabel(tool.currentIssue.expectedReturnAt)
                          : "Not specified"}
                        {issueOverdue(tool.currentIssue, data.today)
                          ? " · Overdue"
                          : ""}
                      </dd>
                    </div>
                  </dl>
                  {tool.currentIssue.issueNote && (
                    <p className="mt-5 whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-600">
                      {tool.currentIssue.issueNote}
                    </p>
                  )}
                </div>
              ) : (
                <Empty
                  icon="tools"
                  title={
                    tool.serviceStatus === "ACTIVE"
                      ? "Ready to issue"
                      : tool.serviceStatus === "MAINTENANCE"
                        ? "Out for maintenance"
                        : "Tool retired"
                  }
                >
                  {tool.serviceStatus === "ACTIVE"
                    ? "This tool is in service and has no outstanding assignment."
                    : "This tool cannot be issued until an administrator restores it to service. Its issue and return history remains available."}
                </Empty>
              )}
            </section>
            <aside className="panel">
              <div className="panel-heading">
                <h2>Tool details</h2>
              </div>
              <dl className="space-y-5 px-6 pb-6 text-sm">
                {[
                  { label: "Tool tag", value: tool.assetTag },
                  {
                    label: "Category",
                    value: tool.category || "Not specified",
                  },
                  {
                    label: "Model number",
                    value: tool.modelNumber || "Not recorded",
                  },
                  {
                    label: "Serial number",
                    value: tool.serialNumber || "Not recorded",
                  },
                  {
                    label: "Registered",
                    value: timestampLabel(tool.createdAt, data.timeZone),
                  },
                ].map((row) => (
                  <div key={row.label}>
                    <dt className="text-xs text-slate-400">{row.label}</dt>
                    <dd className="mt-1.5 break-words font-medium text-slate-700">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
              {tool.description && (
                <p className="mx-6 mb-6 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm leading-relaxed text-slate-600">
                  {tool.description}
                </p>
              )}
            </aside>
          </div>
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Issue & return history</h2>
                <p>
                  {data.total} handover{data.total === 1 ? "" : "s"} recorded ·
                  Times shown in {data.timeZone}
                </p>
              </div>
              <Icon name="clock" className="h-5 w-5 text-slate-400" />
            </div>
            {data.issues.length ? (
              <>
                <ol className="divide-y divide-slate-100">
                  {data.issues.map((issue) => (
                    <li key={issue.id} className="p-6">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="font-semibold text-slate-800">
                            {issue.staff.username}
                          </h3>
                          <p className="mt-2 text-sm text-slate-500">
                            Issued{" "}
                            {timestampLabel(
                              issue.issuedAt,
                              data.timeZone,
                              true,
                            )}{" "}
                            by {issue.issuedBy.username}
                          </p>
                        </div>
                        <span
                          className={`status-pill ${issue.returnedAt ? (issue.returnCondition === "DAMAGED" ? "tool-status-maintenance" : "tool-status-available") : "tool-status-issued"}`}
                        >
                          {issue.returnedAt
                            ? issue.returnCondition === "DAMAGED"
                              ? "Returned damaged"
                              : "Returned"
                            : "Still issued"}
                        </span>
                      </div>
                      <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                        <div>
                          <p className="text-xs text-slate-400">
                            Expected return
                          </p>
                          <p
                            className={`mt-1.5 ${issueOverdue(issue, data.today) ? "font-medium text-red-700" : "text-slate-600"}`}
                          >
                            {issue.expectedReturnAt
                              ? dateLabel(issue.expectedReturnAt)
                              : "Not specified"}
                            {issueOverdue(issue, data.today)
                              ? " · Overdue"
                              : ""}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-400">
                            Actual return
                          </p>
                          <p className="mt-1.5 text-slate-600">
                            {issue.returnedAt
                              ? `${timestampLabel(issue.returnedAt, data.timeZone, true)} · Received by ${issue.receivedBy?.username ?? "staff"}`
                              : "Not returned yet"}
                          </p>
                        </div>
                      </div>
                      {(issue.issueNote || issue.returnNote) && (
                        <details className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
                          <summary className="cursor-pointer font-medium text-teal-700">
                            Handover notes
                          </summary>
                          {issue.workOrder && (
                            <Link
                              className="mt-2 block text-sm text-teal-800"
                              to={`/work-orders/${issue.workOrder.id}`}
                            >
                              Job WO-
                              {String(issue.workOrder.number).padStart(4, "0")}{" "}
                              · {issue.workOrder.title}
                            </Link>
                          )}
                          {issue.issueNote && (
                            <div className="mt-3">
                              <p className="mb-1 text-xs font-semibold text-slate-500">
                                At issue
                              </p>
                              <p className="whitespace-pre-wrap leading-relaxed text-slate-600">
                                {issue.issueNote}
                              </p>
                            </div>
                          )}
                          {issue.returnNote && (
                            <div className="mt-3">
                              <p className="mb-1 text-xs font-semibold text-slate-500">
                                At return
                              </p>
                              <p className="whitespace-pre-wrap leading-relaxed text-slate-600">
                                {issue.returnNote}
                              </p>
                            </div>
                          )}
                        </details>
                      )}
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-4 text-sm text-slate-500">
                  <p>
                    Page {data.page} of{" "}
                    {Math.max(1, Math.ceil(data.total / data.limit))}
                  </p>
                  <div className="flex gap-2">
                    <button
                      className="secondary-button text-sm"
                      disabled={data.page <= 1}
                      onClick={() => setParams({ page: String(data.page - 1) })}
                    >
                      Previous
                    </button>
                    <button
                      className="secondary-button text-sm"
                      disabled={data.page * data.limit >= data.total}
                      onClick={() => setParams({ page: String(data.page + 1) })}
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <Empty icon="clock" title="No handovers yet">
                The staff member, issue time and actual return time will be
                recorded here for every assignment.
              </Empty>
            )}
          </section>
          {form === "edit" && (
            <ToolForm
              tool={tool}
              onClose={() => setForm(null)}
              onSaved={saved}
            />
          )}{" "}
          {form === "issue" && (
            <IssueToolForm
              tool={tool}
              today={data.today}
              onClose={() => setForm(null)}
              onSaved={saved}
            />
          )}{" "}
          {form === "return" && tool.currentIssue && (
            <ReturnToolForm
              tool={tool}
              timeZone={data.timeZone}
              onClose={() => setForm(null)}
              onSaved={saved}
            />
          )}
        </>
      )}
    </>
  );
}
