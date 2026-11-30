import {useState,type FormEvent} from "react";
import {engineeringApi,type Person} from "../../engineering/api";
import {useData} from "../../engineering/useData";
import {useCeremony} from "../../hooks/useCeremony";
import {localDateTime,readingInstant,type UtilityMeter} from "../../engineering/utilities";
import {Dialog,LoadState} from "./UI";
import {Status} from "../Status";
export function ReadingReminderForm({meter,timeZone,onClose,onSaved}:{meter:UtilityMeter;timeZone:string;onClose:()=>void;onSaved:()=>void}){
  const action=useCeremony(),team=useData<{users:Person[]}>("/team");
  const [enabled,setEnabled]=useState(meter.reminderEnabled),[technician,setTechnician]=useState(meter.responsibleTechnicianId ?? "");
  const [first,setFirst]=useState(localDateTime(meter.reminderFirstDueAt ?? new Date(Date.now()+3600000),timeZone));
  const [hours,setHours]=useState(meter.reminderVersion ? meter.readingEveryHours : meter.kind==="GENERATOR"?1:24),[minutes,setMinutes]=useState(meter.reminderEveryMinutes);
  function submit(event:FormEvent){event.preventDefault();void action.run(async()=>{
    await engineeringApi(`/utilities/meters/${meter.id}/reminders`,"PUT",{reminderEnabled:enabled,responsibleTechnicianId:technician || null,
      reminderFirstDueAt:first ? readingInstant(first,timeZone):null,readingEveryHours:hours,reminderEveryMinutes:minutes,expectedUpdatedAt:meter.updatedAt});onSaved();
  },"Reading reminders saved.");}
  return <Dialog title="Missing-reading reminders" onClose={onClose} busy={action.busy}>
    <p className="mb-4 text-sm">{meter.code} · {meter.name}</p><LoadState {...team} retry={team.reload}/>
    <form onSubmit={submit}><fieldset disabled={action.busy} className="space-y-4">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Enable missing-reading reminders</label>
      <label className="block text-sm font-medium">Responsible technician<select className="input mt-2" required={enabled} value={technician} onChange={e=>setTechnician(e.target.value)}><option value="">Select technician</option>{team.data?.users.filter(u=>u.role==="TECHNICIAN").map(u=><option key={u.id} value={u.id}>{u.fullName || u.username}</option>)}{technician && team.data && !team.data.users.some(u=>u.id===technician && u.role==="TECHNICIAN") && <option value={technician} disabled>Unavailable technician — select another</option>}</select></label>
      <label className="block text-sm font-medium">First check date and time ({timeZone})<input className="input mt-2" type="datetime-local" required={enabled} value={first} onChange={e=>setFirst(e.target.value)}/></label>
      <label className="block text-sm font-medium">Expected reading every (hours)<input className="input mt-2" type="number" required min={1} max={8760} step={1} value={hours} onChange={e=>setHours(Number(e.target.value))}/></label>
      <label className="block text-sm font-medium">Repeat reminders every (minutes)<input className="input mt-2" type="number" required min={15} max={10080} step={1} value={minutes} onChange={e=>setMinutes(Number(e.target.value))}/></label>
      <p className="text-sm text-slate-600">At the first check, a reading is expected within the preceding {hours} hour(s). Checks continue every {hours} hour(s). Only the latest completed interval is checked; enter the actual observation time when adding a late reading. Reminders repeat while that interval is missing, and pause for inactive meters or assets.</p>
      <p className="text-xs text-slate-500">Delivered to the technician’s inbox and opted-in messaging channels. If the technician is unavailable, active administrators, managers and supervisors are notified. Checks run about once per minute.</p>
    </fieldset><Status {...action}/><div className="mt-6 flex justify-end gap-3"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={action.busy || (enabled && !team.data)}>Save reminders</button></div></form>
  </Dialog>;
}
