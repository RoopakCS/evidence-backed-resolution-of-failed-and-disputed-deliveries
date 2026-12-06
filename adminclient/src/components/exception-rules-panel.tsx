import { useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2, RefreshCw, Sliders } from 'lucide-react'
import { listExceptionRules, updateExceptionRule, type ExceptionRule } from '@/api/ticket-api'

export function ExceptionRulesPanel() {
  const [rules, setRules] = useState<ExceptionRule[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [version, refresh] = useState(0)

  useEffect(() => {
    let active = true
    listExceptionRules()
      .then(data => {
        if (active) setRules(data)
      })
      .catch(e => {
        if (active) setError(e instanceof Error ? e.message : 'Unable to load exception rules.')
      })
    return () => {
      active = false
    }
  }, [version])

  async function saveRule(ruleId: string, event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const thresholdValue = Number(fields.get('thresholdValue'))
    const enabled = fields.get('enabled') === 'on'

    setBusy(true)
    setError('')
    setNotice('')
    try {
      const updated = await updateExceptionRule(ruleId, { thresholdValue, enabled })
      setRules(prev => prev.map(r => (r.ruleId === ruleId ? updated : r)))
      setNotice(`Saved rule "${updated.name}".`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update exception rule.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="rules-heading" className="space-y-6 rounded-[16px] border border-border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="rules-heading" className="flex items-center gap-2 text-xl font-semibold text-foreground">
            <Sliders className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>Exception rules</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Tune automated exception detection thresholds for delivery attempts and scan gaps.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => refresh(v => v + 1)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-secondary disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh rules</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-[12px] border border-border bg-secondary px-4 py-3 text-sm text-foreground">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid gap-4">
        {rules.map(rule => (
          <form
            key={rule.ruleId}
            onSubmit={e => void saveRule(rule.ruleId, e)}
            className="rounded-[12px] border border-border bg-background p-4"
          >
            <fieldset disabled={busy} className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-[220px] flex-1 space-y-1">
                <div className="font-semibold text-foreground">{rule.name}</div>
                <p className="text-xs text-muted-foreground">{rule.description}</p>
              </div>
              <label className="block text-xs font-medium text-muted-foreground">
                Threshold ({rule.unit})
                <input
                  name="thresholdValue"
                  type="number"
                  step="any"
                  defaultValue={rule.thresholdValue}
                  required
                  className="mt-1 min-h-[44px] w-32 rounded-[12px] border border-border bg-card px-3 text-sm text-foreground"
                />
              </label>
              <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-foreground">
                <input
                  name="enabled"
                  type="checkbox"
                  defaultChecked={rule.enabled}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <span>Enabled</span>
              </label>
              <button
                type="submit"
                className="min-h-[44px] rounded-[12px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                Save rule
              </button>
            </fieldset>
          </form>
        ))}
        {!rules.length && (
          <p className="py-6 text-center text-sm text-muted-foreground">No exception rules found.</p>
        )}
      </div>
    </section>
  )
}
