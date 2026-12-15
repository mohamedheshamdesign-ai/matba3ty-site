import {useState} from "react";
import type {Job} from "@/lib/job-management";
import {api} from "@/lib/client";

export function JobEditor({number,initial,refresh}:{number:string;initial?:Job;refresh:(operation:()=>Promise<unknown>,message?:string)=>Promise<void>}) {
  const [value,update]=useState<Job>(initial??{assignee:"",priority:"normal",due:"",notes:"",checked:false,version:0});
  const [saving,setSaving]=useState(false);
  return <details className="job-plan">
    <summary>متابعة الإنتاج · {initial?.assignee || "تعيين مسؤول"} {initial?.due}</summary>
    <form className="stack" onSubmit={async event=>{
      event.preventDefault();setSaving(true);
      try {await refresh(()=>api("admin/jobs",{kind:"job",number,value},"PATCH"),"اتحفظت تفاصيل الإنتاج.");} finally {setSaving(false);}
    }}>
      <label>المسؤول<input name="assignee" maxLength={120} value={value.assignee} onChange={e=>update({...value,assignee:e.target.value})}/></label>
      <div className="grid two">
        <label>موعد التجهيز الداخلي<input type="date" name="due" value={value.due} onChange={e=>update({...value,due:e.target.value})}/></label>
        <label>الأولوية<select value={value.priority} onChange={e=>update({...value,priority:e.target.value==="urgent"?"urgent":"normal"})}><option value="normal">عادي</option><option value="urgent">عاجل</option></select></label>
      </div>
      <label>ملاحظات للفريق فقط<textarea name="notes" maxLength={1000} value={value.notes} onChange={e=>update({...value,notes:e.target.value})}/></label>
      <label className="row"><input type="checkbox" checked={value.checked} onChange={e=>update({...value,checked:e.target.checked})}/>تمت مراجعة الجودة والكمية</label>
      <button className="button" disabled={saving}>حفظ تفاصيل الإنتاج</button>
    </form>
  </details>;
}
