import { useEffect, useRef, useState, type FormEvent } from 'react'
import { FileCheck2, ArrowLeft, RefreshCw, Check, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DocketLogo } from '@/components/docket-logo'
import { PHONE_CODES, phoneWithCode } from '../../../pwa/form-options'
import { toast } from 'sonner'
type Application = { id: string; status: string; submittedAt: string; rejectionReason: string | null }
const storageKey = 'docket-driver-application'
function receipt(): {id?: string; key: string} {
  try {
    const fragment = new URLSearchParams(location.hash.slice(1))
    if (fragment.has('application') && fragment.has('key')) {
      const saved = { id: fragment.get('application')!, key: fragment.get('key')! }
      localStorage.setItem(storageKey, JSON.stringify(saved)); history.replaceState(null, '', location.pathname); return saved
    }
    const old = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (old && /^[a-f0-9]{64}$/.test(old.key)) return old
  } catch { /* A receipt can still be copied when storage is unavailable. */ }
  return {key: Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')}
}
async function failure(response: Response) {
  const data = await response.json().catch(() => null)
  return data?.error || data?.message || Object.values(data?.errors || {}).flat().join(' ') || 'Unable to process your application. Please retry.'
}
export function DriverApplication() {
  const [saved, setSaved] = useState(receipt)
  const [application, setApplication] = useState<Application | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [step, setStep] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [review, setReview] = useState<Record<string, string>>({})
  const steps = ['Personal details', 'Licence and vehicle', 'Documents', 'Review']
  const hints = ['Tell us how to identify and contact you', 'Provide the details that match your driving documents', 'Add clear copies of both mandatory documents', 'Check your details before sending your application']
  useEffect(() => { headingRef.current?.focus() }, [step])
  function validateStep(index: number) {
    const section = formRef.current?.querySelector(`[data-step="${index}"]`)
    const controls = section?.querySelectorAll<HTMLInputElement>('input, select, textarea')
    if (!controls) return false
    for (const control of controls) {
      if (!control.checkValidity()) {
        setStep(index)
        requestAnimationFrame(() => { control.reportValidity(); control.focus() })
        return false
      }
    }
    if (index === 2) {
      for (const name of ['licence', 'aadhaar']) {
        const input = section?.querySelector<HTMLInputElement>(`input[name="${name}"]`)
        const file = input?.files?.[0]
        if (!file || !file.size || file.size > 5 * 1024 * 1024 || !['image/png', 'image/jpeg', 'application/pdf'].includes(file.type)) {
          setError('Upload both documents as PDF, JPEG or PNG, up to 5 MB each.')
          setStep(2); requestAnimationFrame(() => input?.focus()); return false
        }
      }
    }
    return true
  }
  const [files, setFiles] = useState<Record<string, string>>({})
  async function track() {
    if (!saved.id) return
    setBusy(true); setError('')
    try {
      const r = await fetch(`/identity/api/driver-applications/${saved.id}/status`, {headers: {'X-Application-Key': saved.key}, cache: 'no-store'})
      if (!r.ok) throw new Error(await failure(r))
      setApplication(await r.json())
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to check your application') }
    finally { setBusy(false) }
  }
  useEffect(() => { void track() }, [saved.id])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setNotice('')
    if (step < 3) {
      if (!validateStep(step)) return
      const values = new FormData(event.currentTarget)
      values.set('phoneNumber', phoneWithCode(String(values.get('phoneCountryCode') || '+91'), String(values.get('phoneNumber') || '')))
      setReview(Object.fromEntries(Array.from(values.entries()).filter(([, value]) => typeof value === 'string') as [string, string][]))
      setStep(current => current + 1)
      return
    }
    for (let index = 0; index <= 3; index++) if (!validateStep(index)) return
    const form = new FormData(event.currentTarget)
    form.set('phoneNumber', phoneWithCode(String(form.get('phoneCountryCode') || '+91'), String(form.get('phoneNumber') || '')))
    form.delete('phoneCountryCode')
    for (const name of ['licence', 'aadhaar']) {
      const file = form.get(name)
      if (!(file instanceof File) || !file.size || file.size > 5 * 1024 * 1024 || !['image/png', 'image/jpeg', 'application/pdf'].includes(file.type)) {
        setError('Upload both documents as PDF, JPEG or PNG, up to 5 MB each.'); return
      }
    }
    setBusy(true)
    try {
      try { localStorage.setItem(storageKey, JSON.stringify(saved)) } catch { /* Retain the current receipt in memory. */ }
      const r = await fetch('/identity/api/driver-applications', {method: 'POST', headers: {'X-Application-Key': saved.key}, body: form})
      if (!r.ok) throw new Error(await failure(r))
      const data: Application = await r.json()
      const next = {id: data.id, key: saved.key}; setSaved(next); setApplication(data)
      try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { setNotice('Save your private tracking link before leaving this page.') }
    } catch(e) { setError(e instanceof Error ? e.message : 'Unable to submit your application') }
    finally { setBusy(false) }
  }
  const field = (name: string, label: string, maxLength: number, type = 'text') => <label className="grid gap-docket-sm text-sm font-medium">{label}{name === 'phoneNumber' && <select name="phoneCountryCode" aria-label="Phone country code" defaultValue="+91" className="min-h-11 rounded-lg border border-border bg-background px-docket-sm text-sm">{PHONE_CODES.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select>}<Input required name={name} type={type} maxLength={maxLength} className="min-h-11" autoComplete={name === 'email' ? 'email' : name === 'phoneNumber' ? 'tel-national' : undefined}/></label>
  return <main className="min-h-svh bg-page-background px-docket-md py-docket-xl sm:px-docket-lg"><div className="mx-auto max-w-3xl space-y-docket-lg">
    <header className="flex items-center justify-between gap-docket-md"><a href={import.meta.env.BASE_URL} className="flex items-center gap-docket-sm font-heading text-xl font-semibold"><DocketLogo className="size-8"/>Docket <span className="text-sm font-normal text-muted-foreground">Driver</span></a><a href={import.meta.env.BASE_URL} className="inline-flex items-center gap-docket-sm text-sm text-primary underline"><ArrowLeft className="size-4"/>Sign in</a></header>
    <div><h1 className="font-heading text-2xl font-semibold">{saved.id ? 'Your driver application' : 'Apply to drive with Docket'}</h1><p className="mt-docket-sm text-muted-foreground">Submit your details and documents. An administrator reviews your application before you can activate a driver account.</p></div>
    {error && <p role="alert" className="rounded-lg border border-destructive bg-destructive/5 p-docket-md text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {saved.id ? <section className="space-y-docket-lg rounded-xl border border-border bg-card p-docket-lg shadow-card" aria-busy={busy}>
      <div className="flex items-start justify-between gap-docket-md"><div><p className="text-sm text-muted-foreground">Application status</p><h2 className="mt-docket-xs font-heading text-xl font-semibold">{application?.status || 'Checking application'}</h2></div><Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void track()}><RefreshCw className="size-4"/>Refresh</Button></div>
      {application?.status === 'Pending' && <p>Your documents are awaiting review. This application does not give access to driver deliveries.</p>}
      {application?.status === 'Rejected' && <div className="space-y-docket-sm"><h3 className="font-semibold">Application rejected</h3><p>{application.rejectionReason}</p><p className="text-sm text-muted-foreground">This decision is final. The application cannot be reopened or resubmitted.</p></div>}
      {application?.status === 'Approved' && <div className="space-y-docket-md"><p>Your application is approved. Check your email for the activation link to set your password.</p><a className="text-primary underline" href={`${import.meta.env.BASE_URL}account`}>Activate account or request another link</a></div>}
      <div className="border-t border-border pt-docket-md"><p className="mb-docket-sm text-sm text-muted-foreground">Keep your tracking link private. Anyone with this link can view the application decision.</p><Input aria-label="Private tracking link" readOnly value={`${location.origin}${import.meta.env.BASE_URL}apply#application=${saved.id}&key=${saved.key}`} onFocus={e => e.target.select()} className="mb-docket-md min-h-11"/><Button variant="outline" className="min-h-11" onClick={async () => { try { await navigator.clipboard.writeText(`${location.origin}${import.meta.env.BASE_URL}apply#application=${saved.id}&key=${saved.key}`); setNotice('Private tracking link copied'); toast.success('Private tracking link copied') } catch { setError('Clipboard access is unavailable. Use this browser to check your application.') } }}>Copy private tracking link</Button></div>
    </section> : <form ref={formRef} noValidate onSubmit={e => void submit(e)} className="rounded-xl border border-border bg-card p-docket-lg shadow-card" aria-busy={busy}>
      <nav aria-label="Registration progress" className="mb-docket-lg">
        <ol className="grid grid-cols-4 gap-docket-sm">{steps.map((title, index) => <li key={title} aria-current={step === index ? 'step' : undefined} className={`border-b-2 pb-docket-md text-xs sm:text-sm ${index === step ? 'border-primary text-primary' : 'border-border text-muted-foreground'}`}>
          <span className="mb-docket-xs flex h-5 items-center gap-docket-xs font-medium">{index < step ? <><Check className="size-4" aria-hidden="true"/><span className="sr-only">Completed step </span></> : null}{index + 1}</span><span className={index === step ? 'font-semibold' : ''}>{title}</span>
        </li>)}</ol>
      </nav>
      <div className="mb-docket-lg"><p className="mb-docket-xs text-sm text-muted-foreground" aria-live="polite">Step {step + 1} of {steps.length}</p><h2 ref={headingRef} tabIndex={-1} id="application-step-heading" className="font-heading text-xl font-semibold outline-none">{steps[step]}</h2><p className="mt-docket-xs text-sm text-muted-foreground">{hints[step]}</p></div>
      <fieldset disabled={busy} className="space-y-docket-lg">
        <section data-step="0" hidden={step !== 0} aria-labelledby="application-step-heading" className="space-y-docket-md"><div className="grid gap-docket-md sm:grid-cols-2">{field('firstName','First name',100)}{field('lastName','Last name',100)}{field('email','Email address',255,'email')}{field('phoneNumber','Phone number',20,'tel')}</div>{field('address','Residential address',500)}</section>
        <section data-step="1" hidden={step !== 1} aria-labelledby="application-step-heading"><div className="grid gap-docket-md sm:grid-cols-2">{field('licenseNumber','Driving licence number',50)}{field('vehicleType','Vehicle type',50)}{field('vehicleRegistrationNumber','Vehicle registration number',50)}</div></section>
        <section data-step="2" hidden={step !== 2} aria-labelledby="application-step-heading" className="space-y-docket-md"><p className="text-sm text-muted-foreground">PDF, JPEG or PNG, up to 5 MB each. Documents are private and accessible only to authorised reviewers.</p>{[['licence','Driving licence'],['aadhaar','Aadhaar card']].map(([name,label]) => <label key={name} className="grid gap-docket-sm rounded-lg border border-border p-docket-md text-sm font-medium"><span className="flex items-center gap-docket-sm"><FileCheck2 className="size-4 text-muted-foreground"/>{label}</span><Input type="file" name={name} required accept="image/jpeg,image/png,application/pdf" className="min-h-11" onChange={e => {setFiles(v => ({...v,[name]:e.target.files?.[0]?.name || ''}));setError('')}}/><span className="text-xs font-normal text-muted-foreground">{files[name] || 'No document selected'}</span></label>)}</section>
        <section data-step="3" hidden={step !== 3} aria-labelledby="application-step-heading" className="space-y-docket-lg">
          {[{title:'Personal details',index:0,items:[['Name',`${review.firstName || ''} ${review.lastName || ''}`],['Email',review.email],['Phone',review.phoneNumber],['Address',review.address]]},{title:'Licence and vehicle',index:1,items:[['Licence number',review.licenseNumber],['Vehicle type',review.vehicleType],['Registration',review.vehicleRegistrationNumber]]},{title:'Documents',index:2,items:[['Driving licence',files.licence],['Aadhaar card',files.aadhaar]]}].map(group => <div key={group.title} className="border-b border-border pb-docket-md"><div className="mb-docket-md flex items-center justify-between gap-docket-sm"><h3 className="font-heading font-semibold">{group.title}</h3><Button type="button" variant="outline" className="min-h-11" onClick={() => {setError('');setStep(group.index)}} aria-label={`Edit ${group.title.toLowerCase()}`}>Edit</Button></div><dl className="grid gap-docket-md text-sm sm:grid-cols-2">{group.items.map(([label,value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="mt-docket-xs break-words font-medium">{value}</dd></div>)}</dl></div>)}
          <label className="flex items-start gap-docket-sm text-sm"><input type="checkbox" name="declaration" required className="mt-1"/>I confirm these details and documents are mine and accurate. I understand that rejection is final.</label>
        </section>
        <footer className="flex flex-wrap items-center justify-between gap-docket-md border-t border-border pt-docket-lg">
          <Button type="button" variant="outline" className="min-h-11" disabled={busy || step === 0} onClick={() => {setError('');setStep(current => current - 1)}}><ArrowLeft className="size-4"/>Back</Button>
          <Button type="submit" className="min-h-11" disabled={busy}>{busy ? 'Submitting documents…' : step === 3 ? 'Submit application for review' : 'Continue'}{step < 3 && <ArrowRight className="size-4"/>}</Button>
        </footer>
      </fieldset>
    </form>}
  </div></main>
}
