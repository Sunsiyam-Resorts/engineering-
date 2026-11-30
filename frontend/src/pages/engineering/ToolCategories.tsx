import {useState, type FormEvent} from "react";
import {Link} from "react-router-dom";
import {useAuth} from "../../hooks/useAuth";
import {useData} from "../../engineering/useData";
import {engineeringApi} from "../../engineering/api";
import type {ToolCategories as CategoryData, ToolCategory} from "../../engineering/tools";
import {useCeremony} from "../../hooks/useCeremony";
import {LoadState} from "../../components/engineering/UI";
import {Status} from "../../components/Status";
export default function ToolCategories() {
  const {session} = useAuth();
  return session?.user?.role === "ADMIN" ? <Categories /> : <p role="alert">Global administrator access is required to manage categories.</p>;
}
function Categories() {
  const source = useData<CategoryData>("/tools/categories"), action = useCeremony();
  const [name,setName] = useState(""), [code,setCode] = useState("");
  const [editing,setEditing] = useState<ToolCategory | null>(null);
  function reset() { setName(""); setCode(""); setEditing(null); }
  function edit(category:ToolCategory) {
    setEditing(category); setName(category.name); setCode(category.code);
  }
  function submit(event:FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      await engineeringApi(editing ? `/tools/categories/${editing.id}` : "/tools/categories",
        editing ? "PATCH" : "POST",{name,code,...(editing ? {expectedUpdatedAt:editing.updatedAt} : {})});
      reset();source.reload();
    },editing ? "Category saved." : "Category created.");
  }
  function toggle(category:ToolCategory) {
    void action.run(async () => {
      await engineeringApi(`/tools/categories/${category.id}`,"PATCH",{active:!category.active,expectedUpdatedAt:category.updatedAt});
      source.reload();
    },"Category updated.");
  }
  return <>
    <div className="page-heading"><div><h1>Tool categories</h1><p>Choose the categories and codes used when tools are registered.</p></div><Link className="secondary-button" to="/tools">Open tool register</Link></div>
    <Status {...action}/>
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <section className="panel p-6"><h2 className="mb-4 text-lg font-semibold">{editing ? "Edit category" : "Create category"}</h2>
        <form onSubmit={submit}><fieldset disabled={action.busy} className="space-y-5">
          <label className="block text-sm font-medium">Category name<input className="input mt-2" required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Power tools"/></label>
          <label className="block text-sm font-medium">Category code<input className="input mt-2 font-mono" required minLength={2} maxLength={8} pattern="[A-Z][A-Z0-9]{1,7}" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="e.g. PWT"/></label>
          <p className="text-sm text-slate-500">Codes contain 2–8 letters or numbers and start with a letter. New tools receive IDs such as {code || "PWT"}-001, {code || "PWT"}-002. Each category has its own sequence.</p>
          <p className="text-sm text-slate-500">Renaming updates the category shown on existing tools. Changing the code updates all tool IDs in this category while preserving their numbers and history (PWT-007 becomes PWR-007). Numbering continues. Deactivate a category to stop new registrations.</p>
          <div className="flex gap-3"><button className="primary-button" disabled={action.busy}>{editing ? "Save category" : "Create category"}</button>
          {editing && <button type="button" className="secondary-button" onClick={reset}>Cancel edit</button>}</div>
        </fieldset></form>
      </section>
      <section className="panel"><div className="panel-heading"><h2>Preset categories</h2></div><LoadState {...source} retry={source.reload}/>
        <ul className="divide-y divide-slate-100">{source.data?.categories.map(category=><li key={category.id} className="flex flex-wrap items-center justify-between gap-4 p-5"><div><p className="font-semibold">{category.name} <span className="font-mono text-teal-700">{category.code}</span></p><p className="mt-1 text-sm text-slate-500">{category._count.tools} tools · {category.active ? "Active" : "Inactive"}</p></div><div className="flex gap-2"><button className="secondary-button" disabled={action.busy} onClick={()=>edit(category)}>Edit</button><button className="secondary-button" disabled={action.busy} onClick={()=>toggle(category)}>{category.active ? "Deactivate" : "Activate"}</button></div></li>)}</ul>
      </section>
    </div>
  </>;
}
