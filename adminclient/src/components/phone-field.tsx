import { Input } from '@/components/ui/input'
import { PHONE_CODES, splitPhone } from '../../../pwa/form-options'

export function PhoneField({ id, name, defaultValue = '', required = true }: {id: string; name: string; defaultValue?: string; required?: boolean}) {
  const initial = splitPhone(defaultValue)
  return <div className="flex items-center gap-docket-sm">
    <select name={`${name}CountryCode`} aria-label={`${name === 'recipientPhone' ? 'Recipient' : 'Phone'} country code`} defaultValue={initial.code} className="min-h-11 w-32 shrink-0 rounded-lg border border-border bg-background px-docket-sm text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring">
      {initial.code === '' && <option value="">International</option>}
      {PHONE_CODES.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
    </select>
    <Input id={id} name={name} type="tel" autoComplete="tel-national" defaultValue={initial.national} maxLength={20} required={required} />
  </div>
}
