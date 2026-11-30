import {useState,type FormEvent} from "react";
import {engineeringApi,timestampLabel} from "../../engineering/api";
import {useCeremony} from "../../hooks/useCeremony";
import {useData} from "../../engineering/useData";
import {Dialog,LoadState} from "./UI";
import {Status} from "../Status";
import {AssetPicker} from "./AssetPicker";
import {localDateTime,readingInstant,unitLabel,type MeterKind,type MeterUnit,type UtilityMeter,type UtilityReading} from "../../engineering/utilities";
export function UtilityMeterForm({meter,onClose,onSaved,assetId:initialAsset=""}:{meter?:UtilityMeter;onClose:()=>void;onSaved:()=>void;assetId?:string}){
  const action=useCeremony();
  const [name,setName]=useState(meter?.name ?? ""),[code,setCode]=useState(meter?.code ?? ""),[kind,setKind]=useState<MeterKind>(meter?.kind ?? "GENERATOR"),
    [unit,setUnit]=useState<MeterUnit>(meter?.unit ?? "KW"),[assetId,setAssetId]=useState(meter?.assetId ?? initialAsset),[assetLabel,setAssetLabel]=useState(meter?.asset.name ?? ""),[active,setActive]=useState(meter?.active ?? true);
  function submit(event:FormEvent){event.preventDefault();void action.run(async()=>{
    await engineeringApi(meter ? `/utilities/meters/${meter.id}` : "/utilities/meters",meter ? "PATCH":"POST",
      meter ? {name,active,expectedUpdatedAt:meter.updatedAt} : {name,code,kind,unit,assetId});onSaved();
  },"Meter saved.");}
  return <Dialog title={meter ? "Edit meter":"Register generator / water meter"} onClose={onClose} busy={action.busy}>
    <form onSubmit={submit}><fieldset disabled={action.busy} className="space-y-4">
      <label className="block text-sm font-medium">Meter code<input className="input mt-2 font-mono" required maxLength={40} readOnly={!!meter} value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="GEN-01 or WM-01"/></label>
      <label className="block text-sm font-medium">Name<input className="input mt-2" required maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label className="block text-sm font-medium">Reading type<select className="input mt-2" disabled={!!meter} value={kind} onChange={e=>{const next=e.target.value as MeterKind;setKind(next);setUnit(next==="GENERATOR"?"KW":"L");}}><option value="GENERATOR">Generator — hourly load (kW)</option><option value="WATER">Water meter — cumulative total</option></select></label>
      <label className="block text-sm font-medium">Unit<select className="input mt-2" disabled={!!meter || kind==="GENERATOR"} value={unit} onChange={e=>setUnit(e.target.value as MeterUnit)}>{kind==="GENERATOR" ? <option value="KW">kW</option> : <><option value="M3">Cubic metres (m³)</option><option value="L">Litres (L)</option></>}</select></label>
      {meter ? <p className="text-sm">Asset: {meter.asset.assetTag} · {meter.asset.name}</p> : <AssetPicker required id="utilityAsset" value={assetId} label={assetLabel} onChange={(id,label)=>{setAssetId(id);setAssetLabel(label);}}/>}
      {!meter && <p className="text-sm text-slate-500">Select the registered generator or meter asset. Asset, code, type and unit stay fixed to keep reading history consistent.</p>}
      {meter && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active — allow new readings</label>}
    </fieldset><Status {...action}/><div className="mt-6 flex justify-end gap-3"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={action.busy || !assetId}>Save meter</button></div></form>
  </Dialog>;
}
export function UtilityReadingForm({meter,timeZone,reading,onClose,onSaved}:{meter:UtilityMeter;timeZone:string;reading?:UtilityReading;onClose:()=>void;onSaved:()=>void}){
  const action=useCeremony();
  const [value,setValue]=useState(reading?.value ?? ""),[when,setWhen]=useState(localDateTime(reading?.observedAt ?? new Date(),timeZone)),[note,setNote]=useState(reading?.note ?? ""),[reason,setReason]=useState("");
  function submit(event:FormEvent){event.preventDefault();void action.run(async()=>{
    const body={value,observedAt:reading && when===localDateTime(reading.observedAt,timeZone) ? reading.observedAt : readingInstant(when,timeZone),note};
    await engineeringApi(`/utilities/meters/${meter.id}/readings${reading ? `/${reading.id}` : ""}`,reading ? "PATCH":"POST",reading ? {...body,reason,expectedUpdatedAt:reading.updatedAt}:body);onSaved();
  },"Reading saved.");}
  return <Dialog title={reading ? "Correct reading":"Add reading"} onClose={onClose} busy={action.busy}>
    <p className="mb-5 text-sm text-slate-600">{meter.code} · {meter.name}</p><form onSubmit={submit}><fieldset disabled={action.busy} className="space-y-4">
      <label className="block text-sm font-medium">{meter.kind==="GENERATOR" ? "Generator load":"Cumulative water-meter reading"} ({unitLabel(meter.unit)})<input className="input mt-2" type="number" inputMode="decimal" required min={0} max={999999999.999} step="0.001" value={value} onChange={e=>setValue(e.target.value)}/></label>
      <label className="block text-sm font-medium">Reading date and time ({timeZone})<input className="input mt-2" type="datetime-local" step={60} required value={when} onChange={e=>setWhen(e.target.value)}/></label>
      <p className="text-xs text-slate-500">{meter.kind==="GENERATOR" ? "One load reading per generator per hour. kW records load at that time; it is not a kWh energy total." : "Enter the meter’s cumulative total. Increases are calculated from consecutive readings. For a replaced or reset meter, register a new meter log."}</p>
      <label className="block text-sm font-medium">Notes (optional)<textarea className="input mt-2" maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
      {reading && <label className="block text-sm font-medium">Reason for correction<textarea className="input mt-2" required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/><span className="mt-1 block text-xs text-slate-500">The original values and your reason remain in history.</span></label>}
    </fieldset><Status {...action}/><div className="mt-6 flex justify-end gap-3"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={action.busy}>{reading ? "Save correction":"Record reading"}</button></div></form>
  </Dialog>;
}
type Change={id:string;before:{value:string;observedAt:string;note:string};after:{value:string;observedAt:string;note:string};reason:string;createdAt:string;actor:{username:string;fullName:string}};
export function UtilityReadingHistory({reading,meterId,onClose}:{reading:UtilityReading;meterId:string;onClose:()=>void}){
  const [page,setPage]=useState(1);
  const source=useData<{changes:Change[];total:number;limit:number;timeZone:string}>(`/utilities/meters/${meterId}/readings/${reading.id}/history?page=${page}`);
  return <Dialog title="Reading correction history" onClose={onClose}><LoadState {...source} retry={source.reload}/>
    {source.data && <><ul className="space-y-5">{source.data.changes.map(change=><li key={change.id} className="rounded-xl border border-slate-200 p-4 text-sm"><p className="font-semibold">{change.actor.fullName || change.actor.username} · {timestampLabel(change.createdAt,source.data!.timeZone)}</p><p className="mt-2">{change.before.value} → {change.after.value}</p><p className="mt-1">{timestampLabel(change.before.observedAt,source.data!.timeZone)} → {timestampLabel(change.after.observedAt,source.data!.timeZone)}</p><p className="mt-2 whitespace-pre-wrap">Reason: {change.reason}</p>{change.before.note!==change.after.note && <p className="mt-2 whitespace-pre-wrap">Notes: {change.before.note || "(empty)"} → {change.after.note || "(empty)"}</p>}</li>)}</ul>{!source.data.total && <p>No corrections recorded.</p>}<div className="mt-5 flex justify-between"><button className="secondary-button" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="secondary-button" disabled={page*20>=source.data.total} onClick={()=>setPage(p=>p+1)}>Next</button></div></>}
  </Dialog>;
}
