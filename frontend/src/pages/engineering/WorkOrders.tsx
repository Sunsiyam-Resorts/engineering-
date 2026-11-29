import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useData } from "../../engineering/useData";
import { statuses, priorities, type WorkOrder } from "../../engineering/api";
import { Empty, LoadState, WorkTable } from "../../components/engineering/UI";
import { WorkOrderForm } from "../../components/engineering/WorkOrderForm";
import { Icon } from "../../components/engineering/Icon";
export default function WorkOrders() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [create, setCreate] = useState(false);
  const navigate = useNavigate();
  const source = useData<{
    orders: WorkOrder[];
    total: number;
    page: number;
    limit: number;
    today: string;
  }>("/work-orders?" + params.toString());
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
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Work orders</h1>
          <p>Track jobs from request to completion.</p>
        </div>
        <button className="primary-button" onClick={() => setCreate(true)}>
          <Icon name="plus" />
          New work order
        </button>
      </div>
      <section className="panel">
        {(params.has("sourceItemId") ||
          params.has("assetId") ||
          params.has("planId") ||
          params.has("active") ||
          params.has("overdue")) && (
          <div className="flex items-center justify-between border-b border-slate-100 bg-teal-50 px-5 py-3 text-sm text-teal-800">
            <span>
              {params.has("sourceItemId")
                ? "Defect follow-up history"
                : params.has("assetId")
                  ? "Registered asset work history"
                  : params.has("planId")
                    ? "Maintenance plan history"
                    : params.has("overdue")
                      ? "Overdue work orders"
                      : "Active work orders"}
            </span>
            <button
              className="text-xs underline"
              onClick={() => {
                const next = new URLSearchParams(params);
                [
                  "sourceItemId",
                  "assetId",
                  "planId",
                  "active",
                  "overdue",
                  "page",
                ].forEach((key) => next.delete(key));
                setParams(next);
              }}
            >
              Clear view filter
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-5">
          <form onSubmit={find} className="min-w-52 flex-1">
            <label className="sr-only" htmlFor="workSearch">
              Search work orders
            </label>
            <div className="relative">
              <span className="absolute left-3 top-3 text-slate-400">
                <Icon name="search" className="h-4 w-4" />
              </span>
              <input
                id="workSearch"
                type="search"
                className="input pl-9 pr-20"
                maxLength={160}
                placeholder="Search title, equipment or job number"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <button
                className="absolute right-3 top-3 text-xs font-semibold text-teal-700"
                type="submit"
              >
                Search
              </button>
            </div>
          </form>
          <div>
            <label className="sr-only" htmlFor="statusFilter">
              Status
            </label>
            <select
              id="statusFilter"
              className="input min-w-36"
              value={params.get("status") ?? ""}
              onChange={(event) => update("status", event.target.value)}
            >
              <option value="">All statuses</option>
              {Object.entries(statuses).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="sr-only" htmlFor="reviewFilter">
              Sign-off status
            </label>
            <select
              id="reviewFilter"
              className="input"
              value={params.get("review") ?? ""}
              onChange={(e) => update("review", e.target.value)}
            >
              <option value="">All sign-off stages</option>
              <option value="PENDING">Awaiting review</option>
              <option value="APPROVED">Management approved</option>
            </select>
          </div>
          <div>
            <label className="sr-only" htmlFor="priorityFilter">
              Priority
            </label>
            <select
              id="priorityFilter"
              className="input min-w-32"
              value={params.get("priority") ?? ""}
              onChange={(event) => update("priority", event.target.value)}
            >
              <option value="">All priorities</option>
              {Object.entries(priorities).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="sr-only" htmlFor="assigneeFilter">
              Assignment
            </label>
            <select
              id="assigneeFilter"
              className="input min-w-36"
              value={params.get("assignedTo") ?? ""}
              onChange={(event) => update("assignedTo", event.target.value)}
            >
              <option value="">All assignments</option>
              <option value="me">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
              {/^[a-f0-9-]{36}$/i.test(params.get("assignedTo") ?? "") && (
                <option value={params.get("assignedTo")!}>
                  Selected staff account
                </option>
              )}
            </select>
          </div>
        </div>
        <div className="px-5">
          <LoadState {...source} retry={source.reload} />
        </div>
        {source.data &&
          !source.loading &&
          !source.error &&
          (source.data.orders.length ? (
            <>
              <WorkTable
                orders={source.data.orders}
                today={source.data.today}
              />
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-4 text-sm text-slate-500">
                <p>
                  {source.data.total} work order
                  {source.data.total === 1 ? "" : "s"} · Page {source.data.page}{" "}
                  of{" "}
                  {Math.max(
                    1,
                    Math.ceil(source.data.total / source.data.limit),
                  )}
                </p>
                <div className="flex gap-2">
                  <button
                    className="secondary-button text-sm"
                    disabled={source.data.page <= 1}
                    onClick={() =>
                      update("page", String(source.data!.page - 1))
                    }
                  >
                    Previous
                  </button>
                  <button
                    className="secondary-button text-sm"
                    disabled={
                      source.data.page * source.data.limit >= source.data.total
                    }
                    onClick={() =>
                      update("page", String(source.data!.page + 1))
                    }
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          ) : (
            <Empty
              title={
                params.size
                  ? "No matching work orders"
                  : "Your work board is ready"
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
                ) : (
                  <button
                    className="primary-button"
                    onClick={() => setCreate(true)}
                  >
                    Create a work order
                  </button>
                )
              }
            >
              {params.size
                ? "Try another search or remove a filter."
                : "Create a work order to record the job, set a priority and assign responsibility."}
            </Empty>
          ))}
      </section>
      {create && (
        <WorkOrderForm
          onClose={() => setCreate(false)}
          onSaved={(order) => {
            setCreate(false);
            navigate(`/work-orders/${order.id}`);
          }}
        />
      )}
    </>
  );
}
