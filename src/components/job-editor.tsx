import {useState} from "react";
import type {Job} from "@/lib/job-management";
import {api} from "@/lib/client";

export function JobEditor({number,initial,refresh,lines,printing,locked}:{number:string;initial?:Job;lines:string[];printing:boolean;locked:boolean;refresh:(operation:()=>Promise<unknown>,message?:string)=>Promise<void>}) {
  const [value,update]=useState<Job>(() => {
    const job:Job = initial ?? {assignee:"",priority:"normal",due:"",notes:"",checked:false,version:0};
    if (!printing || lines.length < 2) return {...job,items:undefined};
    return job.items ? job : {...job,checked:false,items:lines.map(()=>"waiting")};
  });
  const [saving,setSaving]=useState(false);
  return <details className="job-plan">
    <summary>متابعة الإنتاج · <bdi>{initial?.assignee || "تعيين مسؤول"}</bdi> {initial?.due && <bdi dir="ltr">{initial.due}</bdi>}</summary>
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
      {value.items && <fieldset className="stack"><legend>متابعة البنود داخل المطبعة</legend>
        {lines.map((line,index)=><label key={index}>{index+1}. {line}
          <select value={value.items![index]} onChange={event=>{
            const items = [...value.items!];
            items[index]=event.target.value as typeof items[number];
            update({...value,items,checked:false});
          }}>
            <option value="waiting">في الانتظار</option><option value="printing">قيد الطباعة</option>
            <option value="checking">مراجعة الجودة</option><option value="finished">اكتمل البند</option>
          </select>
        </label>)}
      </fieldset>}
      {locked ? <small>الطباعة خلصت أو الطلب اتقفل، فمراجعة الجودة مش بتتغيّر دلوقتي.</small>
        : lines.length>1 && !printing && !value.checked ? <small>سجّل اكتمال كل بند أثناء الطباعة قبل تأكيد الجودة.</small>
        : lines.length>1 && value.items?.some(item=>item!=="finished") && <small>خلي كل البنود اللي فوق «اكتمل البند» الأول، وبعدها أكد الجودة.</small>}
      <label className="row"><input type="checkbox" disabled={locked || (lines.length>1 && (!printing || value.items?.some(item=>item!=="finished")))} checked={value.checked} onChange={e=>update({...value,checked:e.target.checked})}/>{printing || locked ? 'تمت مراجعة الجودة والكمية' : 'راجعت مواصفات الطلب قبل الطباعة'}</label>
      <button className="button" disabled={saving}>حفظ تفاصيل الإنتاج</button>
    </form>
  </details>;
}
