import { useEffect, useState } from 'react'
import { RefreshCw, FileSearch, X } from 'lucide-react'
import { getAdminJson, requestAdminJson, getAdminBlob } from '@/api/admin-api'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
type Application = {id:string;firstName:string;lastName:string;email:string;phoneNumber:string;address:string;licenseNumber:string;vehicleType:string;vehicleRegistrationNumber:string;status:string;submittedAt:string;rejectionReason:string|null}
const base = '/identity/api/driver-applications'
export function DriverApplications({onApproved}:{onApproved:()=>void}) {
  const [items,setItems]=useState<Application[]>([])
  const [selected,setSelected]=useState<Application|null>(null)
  const [status,setStatus]=useState('Pending')
  const [sortOrder,setSortOrder]=useState<'newest'|'oldest'|'name'>('newest')
  const [page,setPage]=useState(1)
  const [pages,setPages]=useState(1)
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [reason,setReason]=useState('')
  const [verified,setVerified]=useState({licence:false,aadhaar:false})
  const [preview,setPreview]=useState<{url:string;kind:string;mediaType:string}|null>(null)
  async function load() {
    setLoading(true); setError('')
    try { const r=await getAdminJson<{items:Application[];totalPages:number}>(`${base}?status=${status}&page=${page}`);setItems(r.items);setPages(r.totalPages) }
    catch(e){setError(e instanceof Error?e.message:'Unable to load applications')}
    finally{setLoading(false)}
  }
  useEffect(()=>{void load()},[status,page])
  useEffect(()=>()=>{if(preview) URL.revokeObjectURL(preview.url)},[preview])
  async function review(a:Application){setSelected(a);setReason('');setVerified({licence:false,aadhaar:false});setPreview(null);setError('');setNotice('')}
  async function document(kind:string){
    if(!selected)return
    setBusy(true);setError('')
    try{const blob=await getAdminBlob(`${base}/${selected.id}/documents/${kind}`);setPreview({url:URL.createObjectURL(blob),kind,mediaType:blob.type})}
    catch(e){setError(e instanceof Error?e.message:'Unable to preview document')}
    finally{setBusy(false)}
  }
  async function decide(approve:boolean){
    if(!selected)return
    setBusy(true);setError('');setNotice('')
    try{
      const a=await requestAdminJson<Application>(`${base}/${selected.id}/decision`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({approve,rejectionReason:reason,licenceVerified:verified.licence,aadhaarVerified:verified.aadhaar})})
      setSelected(a);setPreview(null);setNotice(approve?'Approved. The activation email has been queued.':'Application permanently rejected. No driver account was created.');await load();if(approve)onApproved()
    }catch(e){setError(e instanceof Error?e.message:'Decision could not be saved')}
    finally{setBusy(false)}
  }
  const sortedItems=[...items].sort((a,b)=>sortOrder==='name'?`${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`):sortOrder==='oldest'?Date.parse(a.submittedAt)-Date.parse(b.submittedAt):Date.parse(b.submittedAt)-Date.parse(a.submittedAt))
  return <section className="space-y-docket-lg" aria-labelledby="driver-applications-heading">
    <header className="flex flex-wrap items-start justify-between gap-docket-md"><div><h1 id="driver-applications-heading" className="font-heading text-2xl font-semibold">Driver applications</h1><p className="mt-docket-xs text-sm text-muted-foreground">Review identity documents before creating a driver account</p></div><Button variant="outline" className="min-h-11" disabled={busy||loading} onClick={()=>void load()}><RefreshCw className="size-4"/>Refresh</Button></header>
    {error&&<p role="alert" className="rounded-lg border border-destructive bg-destructive/5 p-docket-md text-destructive">{error}</p>}
    {notice&&<p role="status" className="rounded-lg border border-border bg-secondary p-docket-md text-secondary-foreground">{notice}</p>}
    <div className="flex flex-wrap items-center justify-between gap-docket-md"><label className="flex items-center gap-docket-sm text-sm">Application status<NativeSelect value={status} disabled={busy} onChange={e=>{setStatus(e.target.value);setPage(1);setSelected(null);setPreview(null)}}><option>Pending</option><option>Approved</option><option>Rejected</option></NativeSelect></label><label className="flex items-center gap-docket-sm text-sm">Sort this page<NativeSelect value={sortOrder} onChange={e=>setSortOrder(e.target.value as typeof sortOrder)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Applicant name</option></NativeSelect></label><span className="text-sm text-muted-foreground">Page {page} of {pages}</span></div>
    <div className="overflow-x-auto rounded-xl border border-border bg-card"><table className="w-full text-left text-sm"><thead className="bg-muted text-muted-foreground"><tr>{['Applicant','Licence and vehicle','Submitted','Review'].map(x=><th key={x} className="p-docket-md font-medium">{x}</th>)}</tr></thead><tbody>{loading?[0,1,2].map(index=><tr key={index} aria-hidden="true" className="border-t border-border">{[0,1,2,3].map(cell=><td key={cell} className="p-docket-md"><Skeleton className="h-5 w-24" /></td>)}</tr>):sortedItems.map(a=><tr key={a.id} className="border-t border-border"><td className="p-docket-md"><strong className="block font-medium">{a.firstName} {a.lastName}</strong><span className="text-muted-foreground">{a.email}</span></td><td className="p-docket-md">{a.licenseNumber}<span className="block text-muted-foreground">{a.vehicleType} · {a.vehicleRegistrationNumber}</span></td><td className="p-docket-md whitespace-nowrap">{new Date(a.submittedAt).toLocaleDateString()}</td><td className="p-docket-md"><Button variant="outline" className="min-h-11" disabled={busy} onClick={()=>void review(a)}><FileSearch className="size-4"/>Review</Button></td></tr>)}{!loading&&!items.length&&<tr><td colSpan={4} className="p-docket-xl text-center text-muted-foreground">{loading?'Loading applications…':`No ${status.toLowerCase()} applications`}</td></tr>}</tbody></table></div>
    <nav aria-label="Application pages" className="flex justify-end gap-docket-sm"><Button variant="outline" disabled={page<=1||busy||loading} onClick={()=>setPage(p=>p-1)}>Previous</Button><Button variant="outline" disabled={page>=pages||busy||loading} onClick={()=>setPage(p=>p+1)}>Next</Button></nav>
    {selected&&<article className="space-y-docket-lg rounded-xl border border-border bg-card p-docket-lg shadow-card"><header className="flex items-start justify-between gap-docket-md"><div><h2 className="font-heading text-xl font-semibold">{selected.firstName} {selected.lastName}</h2><p className="mt-docket-xs text-sm text-muted-foreground">{selected.status} · {selected.email}</p></div><Button variant="outline" disabled={busy} onClick={()=>{setSelected(null);setPreview(null)}}><X className="size-4"/>Close review</Button></header>
      <dl className="grid gap-docket-md text-sm sm:grid-cols-2">{[['Phone',selected.phoneNumber],['Address',selected.address],['Licence',selected.licenseNumber],['Vehicle',`${selected.vehicleType} · ${selected.vehicleRegistrationNumber}`]].map(([label,value])=><div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="mt-docket-xs font-medium break-words">{value}</dd></div>)}</dl>
      <section className="space-y-docket-md border-t border-border pt-docket-lg"><h3 className="font-heading text-lg font-semibold">Document verification</h3><p className="text-sm text-muted-foreground">Check that both documents are complete and match the applicant details. Previews are private and are not cached.</p><div className="grid gap-docket-md sm:grid-cols-2">{(['licence','aadhaar'] as const).map(kind=><div key={kind} className="space-y-docket-md rounded-lg border border-border p-docket-md"><Button variant="outline" className="min-h-11" disabled={busy} onClick={()=>void document(kind)}>Preview {kind==='licence'?'driving licence':'Aadhaar card'}</Button>{selected.status==='Pending'&&<label className="flex items-center gap-docket-sm text-sm"><input type="checkbox" disabled={busy} checked={verified[kind]} onChange={e=>setVerified(v=>({...v,[kind]:e.target.checked}))}/>I reviewed and verified this document</label>}</div>)}</div>
      {preview&&<div className="space-y-docket-sm"><div className="flex items-center justify-between"><h4 className="text-sm font-medium">{preview.kind==='licence'?'Driving licence':'Aadhaar card'} preview</h4><Button variant="outline" onClick={()=>setPreview(null)}>Close preview</Button></div>{preview.mediaType==='application/pdf'?<iframe title="Private application document" src={preview.url} className="h-[32rem] w-full rounded-lg border border-border"/>:<img src={preview.url} alt={preview.kind==='licence'?'Submitted driving licence':'Submitted Aadhaar card'} className="max-h-[32rem] w-full rounded-lg border border-border object-contain"/>}</div>}
      </section>
      {selected.status==='Pending'?<section className="space-y-docket-md border-t border-border pt-docket-lg"><h3 className="font-heading text-lg font-semibold">Record your decision</h3><p className="text-sm text-muted-foreground">Approval creates the driver account and queues an activation email. Rejection is permanent and prevents resubmission.</p><label className="grid gap-docket-sm text-sm font-medium">Rejection reason <span className="font-normal text-muted-foreground">Required only when rejecting</span><Textarea value={reason} maxLength={2000} disabled={busy} onChange={e=>setReason(e.target.value)} placeholder="Explain which requirement was not met"/></label><div className="flex flex-wrap gap-docket-md"><Button className="min-h-11" disabled={busy||!verified.licence||!verified.aadhaar} onClick={()=>void decide(true)}>Approve and send activation</Button><Button variant="destructive" className="min-h-11" disabled={busy||!reason.trim()} onClick={()=>void decide(false)}>Reject permanently</Button></div></section>:<p className="border-t border-border pt-docket-md text-sm">{selected.status==='Rejected'?`Rejection reason: ${selected.rejectionReason}`:'Approved. The driver must set their password using the activation email before signing in.'}</p>}
    </article>}
  </section>
}
