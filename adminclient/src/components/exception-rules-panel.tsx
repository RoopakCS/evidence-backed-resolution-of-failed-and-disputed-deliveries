import { useEffect, useState, type FormEvent } from 'react'
import { RefreshCw, Save, Sliders } from 'lucide-react'
import { listExceptionRules, updateExceptionRule, type ExceptionRule } from '@/api/ticket-api'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'

export function ExceptionRulesPanel() {
  const [rules, setRules] = useState<ExceptionRule[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [version, refresh] = useState(0)

  useEffect(() => {
    let active = true
    listExceptionRules()
      .then((data) => {
        if (active) setRules(data)
      })
      .catch((e) => {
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
      setRules((prev) => prev.map((r) => (r.ruleId === ruleId ? updated : r)))
      setNotice(`Saved rule "${updated.name}".`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update exception rule.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-docket-lg">
      <div className="flex flex-wrap items-start justify-between gap-docket-md">
        <div className="flex flex-col gap-docket-xs">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Exception rules
          </h1>
          <p className="text-sm text-muted-foreground">
            Tune automated exception detection thresholds for delivery attempts and scan gaps.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => refresh((v) => v + 1)}
          className="min-h-11"
        >
          {busy ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : (
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
          )}
          <span>Refresh rules</span>
        </Button>
      </div>

      {error && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Unable to update rules</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert role="status">
          <AlertTitle>Rule updated</AlertTitle>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {!rules.length ? (
        <Card className="rounded-2xl shadow-card">
          <CardContent className="pt-6">
            <Empty className="min-h-48 border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Sliders aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>No exception rules found</EmptyTitle>
                <EmptyDescription>
                  Configured exception detection rules will appear here once loaded.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-docket-md">
          {rules.map((rule) => (
            <Card key={rule.ruleId} className="rounded-2xl shadow-card">
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-docket-sm pb-3">
                <div className="flex flex-col gap-docket-xs">
                  <CardTitle className="font-heading text-base font-semibold">
                    {rule.name}
                  </CardTitle>
                  <CardDescription>{rule.description}</CardDescription>
                </div>
                <Badge variant={rule.enabled ? 'secondary' : 'outline'}>
                  {rule.enabled ? 'Active' : 'Disabled'}
                </Badge>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void saveRule(rule.ruleId, e)}>
                  <fieldset
                    disabled={busy}
                    className="flex flex-wrap items-end justify-between gap-docket-md"
                  >
                    <Field className="w-44">
                      <FieldLabel htmlFor={`threshold-${rule.ruleId}`}>
                        Threshold ({rule.unit})
                      </FieldLabel>
                      <Input
                        id={`threshold-${rule.ruleId}`}
                        name="thresholdValue"
                        type="number"
                        step="any"
                        defaultValue={rule.thresholdValue}
                        required
                        className="min-h-11"
                      />
                    </Field>

                    <Label
                      htmlFor={`enabled-${rule.ruleId}`}
                      className="flex min-h-11 cursor-pointer items-center gap-docket-sm rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground"
                    >
                      <Switch
                        id={`enabled-${rule.ruleId}`}
                        name="enabled"
                        defaultChecked={rule.enabled}
                      />
                      <span>Enabled</span>
                    </Label>

                    <Button type="submit" disabled={busy} className="min-h-11">
                      <Save data-icon="inline-start" aria-hidden="true" />
                      <span>Save rule</span>
                    </Button>
                  </fieldset>
                </form>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
