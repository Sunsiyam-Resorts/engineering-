export type MeterKind="GENERATOR"|"WATER";
export type MeterUnit="KW"|"M3"|"L";
export const unitLabel=(unit:MeterUnit)=>({KW:"kW",M3:"m³",L:"L"})[unit];
export type UtilityReading={id:string;meterId:string;value:string;observedAt:string;note:string;createdAt:string;updatedAt:string;
  recordedBy:{id:string;username:string;fullName:string};increase:string|null;previousObservedAt:string|null;_count:{changes:number}};
export type UtilityMeter={reminderEnabled:boolean;responsibleTechnicianId:string|null;responsibleTechnician?:{id:string;username:string;fullName:string}|null;
  reminderFirstDueAt:string|null;readingEveryHours:number;reminderEveryMinutes:number;reminderVersion:number;lastRemindedAt:string|null;id:string;code:string;name:string;kind:MeterKind;unit:MeterUnit;assetId:string;active:boolean;updatedAt:string;
  asset:{id:string;assetTag:string;name:string;active:boolean};readings?:UtilityReading[];_count?:{readings:number}};
export type MeterList={meters:UtilityMeter[];total:number;page:number;limit:number;timeZone:string};
export type ReadingList={meter:UtilityMeter;readings:UtilityReading[];total:number;page:number;limit:number;timeZone:string;
  summary:{firstValue:string|null;lastValue:string|null;increase:string|null;average:string|null;min:string|null;max:string|null}};
export function localDateTime(instant:string|Date,timeZone:string){
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(instant));
  const get=(kind:string)=>parts.find(p=>p.type===kind)!.value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
export function readingInstant(local:string,timeZone:string){
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) throw new Error("Enter a valid reading date and time.");
  const expected=Date.parse(local+":00Z");let timestamp=expected;
  for(let i=0;i<3;i++) timestamp+=expected-Date.parse(localDateTime(new Date(timestamp),timeZone)+":00Z");
  if(localDateTime(new Date(timestamp),timeZone)!==local) throw new Error("This local time is unavailable. Choose another time.");
  return new Date(timestamp).toISOString();
}
export const formatReading=(value:string|null|undefined)=>value===null||value===undefined ? "—" : Number(value).toLocaleString("en-GB",{maximumFractionDigits:3});
