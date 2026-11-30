import type { AuthService } from "../auth/auth.service.js";
import { OperationsScheduler } from "./scheduler.service.js";
export function startSchedulerRuntime(auth:AuthService) {
  const worker=new OperationsScheduler(auth);
  let stopping=false;
  let wake:(()=>void)|undefined;
  const done=(async()=>{
    while(!stopping) {
      try {await worker.runOnce();}
      catch {console.error("Operations scheduler is unavailable; retrying next minute.");}
      if(stopping) break;
      await new Promise<void>(resolve=>{
        const timer=setTimeout(()=>{wake=undefined;resolve();},60000);
        wake=()=>{clearTimeout(timer);wake=undefined;resolve();};
      });
    }
  })();
  return {done,async stop(){stopping=true;wake?.();await done;}};
}
