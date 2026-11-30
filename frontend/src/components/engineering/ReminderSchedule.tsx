import {useState,type FormEvent} from "react";
import {useData} from "../../engineering/useData";
import {engineeringApi,type ReminderSettings} from "../../engineering/api";
import {useCeremony} from "../../hooks/useCeremony";
import {LoadState} from "./UI";
import {Status} from "../Status";
export function ReminderSchedule(){
  const source=useData<ReminderSettings>("/scheduler-settings");
  return <details className="panel mb-6 p-5"><summary className="cursor-pointer font-semibold">Blocked-work reminder schedule</summary>
    <p className="mt-3 text-sm text-slate-500">Department-wide settings. Global administrators, managers and supervisors can change these. Changes apply on the next scheduler cycle.</p>
    <LoadState {...source} retry={source.reload}/>
    {source.data && !source.error && <ScheduleForm key={source.data.updatedAt ?? "default"} settings={source.data} onSaved={source.reload}/>}</details>;
}
function ScheduleForm({settings,onSaved}:{settings:ReminderSettings;onSaved:()=>void}){
  const [time,setTime]=useState(settings.blockedReminderTime),[days,setDays]=useState(settings.blockedReminderEveryDays);
  const action=useCeremony();
  function submit(event:FormEvent){event.preventDefault();void action.run(async()=>{
    await engineeringApi("/scheduler-settings","PUT",{blockedReminderTime:time,blockedReminderEveryDays:days,expectedUpdatedAt:settings.updatedAt});
    onSaved();
  },"Reminder schedule saved.");}
  return <form className="mt-5" onSubmit={submit}><fieldset disabled={action.busy} className="flex flex-wrap items-end gap-4">
    <label className="block text-sm font-medium">Reminder time ({settings.timeZone})<input type="time" step={60} required className="input mt-2" value={time} onChange={e=>setTime(e.target.value)}/></label>
    <label className="block text-sm font-medium">Repeat every (days)<input type="number" min={1} max={365} required className="input mt-2" value={days} onChange={e=>setDays(Number(e.target.value))}/></label>
    <button className="primary-button" disabled={action.busy}>Save reminder schedule</button>
  </fieldset><p className="mt-3 text-sm text-slate-500">Use 1 for daily or 7 for weekly. Reminders start on the follow-up date at the selected local time and repeat while blocked. Changing settings does not resend a reminder already sent today.</p><Status {...action}/></form>;
}
