import { useState, useRef, type FormEvent } from "react";
import { useCeremony } from "../../hooks/useCeremony";
import { useData } from "../../engineering/useData";
import {
  engineeringApi,
  timestampLabel,
  type WorkOrder,
} from "../../engineering/api";
import { Status } from "../Status";
import { Dialog, LoadState } from "./UI";
type Photo = {
  id: string;
  caption: string;
  itemId: string | null;
  createdAt: string;
  locked: boolean;
  author: { id: string; username: string };
};
export function WorkPhotos({
  order,
  canEdit,
  onChanged,
}: {
  order: WorkOrder;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const source = useData<{ photos: Photo[] }>(
      `/work-orders/${order.id}/photos`,
    ),
    action = useCeremony();
  const [file, setFile] = useState<File | null>(null),
    [caption, setCaption] = useState(""),
    [itemId, setItemId] = useState(""),
    [remove, setRemove] = useState<Photo | null>(null);
  function upload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    void action.run(async () => {
      if (file.size > 5 * 1024 * 1024)
        throw new Error("Choose a photo smaller than 5 MB.");
      const query = new URLSearchParams({
        caption,
        ...(itemId ? { itemId } : {}),
      });
      const response = await fetch(
        `/api/engineering/work-orders/${order.id}/photos?${query}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": file.type },
          body: file,
        },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        if (response.status === 401)
          window.dispatchEvent(new Event("session-expired"));
        throw new Error(
          data.error === "photo_limit_reached"
            ? "This job has reached its photo limit."
            : data.error === "work_order_closed"
              ? "Photos cannot change while work is submitted or closed."
              : "The photo could not be uploaded. Use a JPEG, PNG or WebP image under 5 MB and 20 megapixels.",
        );
      }
      setFile(null);
      if (input.current) input.current.value = "";
      setCaption("");
      setItemId("");
      source.reload();
      onChanged();
    }, "Photo saved to the job.");
  }
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Photo evidence</h2>
          <p>
            Images stay with the job and are preserved once submitted for
            review.
          </p>
        </div>
      </div>
      <div className="px-6">
        <LoadState {...source} retry={source.reload} />
      </div>
      <div className="grid gap-4 px-6 pb-6 sm:grid-cols-2">
        {source.data?.photos.map((p) => (
          <figure
            key={p.id}
            className="overflow-hidden rounded-xl border border-slate-200"
          >
            <a
              href={`/api/engineering/work-orders/${order.id}/photos/${p.id}/content`}
              target="_blank"
              rel="noreferrer"
            >
              <img
                loading="lazy"
                className="h-44 w-full object-cover"
                src={`/api/engineering/work-orders/${order.id}/photos/${p.id}/content`}
                alt={p.caption}
              />
            </a>
            <figcaption className="p-4">
              <p className="text-sm font-semibold">{p.caption}</p>
              <p className="mt-1 text-sm text-slate-500">
                {p.author.username} ·{" "}
                {timestampLabel(p.createdAt, order.timeZone, true)}
              </p>
              {p.itemId && (
                <p className="mt-2 text-sm text-slate-500">
                  Check:{" "}
                  {order.items?.find((i) => i.id === p.itemId)?.label ??
                    "Recorded checklist item"}
                </p>
              )}
              {p.locked ? (
                <p className="mt-2 text-sm text-teal-800">
                  Preserved in a submitted review
                </p>
              ) : (
                canEdit && (
                  <button
                    className="mt-3 text-sm font-medium text-red-700"
                    onClick={() => setRemove(p)}
                  >
                    Remove photo
                  </button>
                )
              )}
            </figcaption>
          </figure>
        ))}
      </div>
      {source.data && !source.data.photos.length && (
        <p className="px-6 pb-6 text-sm text-slate-500">No photos recorded.</p>
      )}
      {canEdit && (
        <form
          onSubmit={upload}
          className="space-y-4 border-t border-slate-100 p-6"
        >
          <fieldset disabled={action.busy} className="space-y-4">
            <label className="block text-sm font-medium">
              Photo
              <input
                ref={input}
                className="input mt-2"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                required
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <label className="block text-sm font-medium">
              Caption
              <input
                className="input mt-2"
                maxLength={500}
                required
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              Related checklist item
              <select
                className="input mt-2"
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
              >
                <option value="">Whole job</option>
                {order.items?.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-sm text-slate-500">
              JPEG, PNG or WebP · maximum 5 MB and 20 megapixels · up to 20
              active photos. Save any unsaved checklist entries first.
            </p>
            <button
              className="secondary-button"
              disabled={action.busy || !file}
            >
              Upload evidence
            </button>
          </fieldset>
          <Status {...action} />
        </form>
      )}
      {remove && (
        <Dialog
          title="Remove this photo?"
          busy={action.busy}
          onClose={() => setRemove(null)}
        >
          <p className="text-sm text-slate-600">
            It will leave the active gallery. Photos already included in a
            submitted review cannot be removed.
          </p>
          <Status {...action} />
          <div className="mt-6 flex justify-end gap-3">
            <button
              className="secondary-button"
              disabled={action.busy}
              onClick={() => setRemove(null)}
            >
              Cancel
            </button>
            <button
              className="danger-button"
              disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await engineeringApi(
                    `/work-orders/${order.id}/photos/${remove.id}`,
                    "DELETE",
                  );
                  setRemove(null);
                  source.reload();
                  onChanged();
                }, "Photo removed from the active gallery.")
              }
            >
              Remove photo
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
