import { useEffect, useState, type FormEvent } from 'react'
import { LoaderCircle, Save, ShieldCheck } from 'lucide-react'
import {
  ApiError,
  getAdminJson,
  mutateAdminJson,
  type DriverProfile,
  type UserProfile,
} from '@/api/admin-api'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

function value(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim()
}

export function AdminProfileSheet({
  open,
  onOpenChange,
  onProfileUpdated,
  onUnauthorized,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onProfileUpdated: (profile: UserProfile) => void
  onUnauthorized: () => void
}) {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [isLoadingProfile, setIsLoadingProfile] = useState(false)
  const [isSavingProfile, setIsSavingProfile] = useState(false)
  const [isSavingDriver, setIsSavingDriver] = useState(false)
  const [profileNotice, setProfileNotice] = useState<string | null>(null)
  const [driverNotice, setDriverNotice] = useState<DriverProfile | null>(null)
  const [driverError, setDriverError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false

    void Promise.resolve()
      .then(() => {
        if (cancelled) return null
        setIsLoadingProfile(true)
        setProfileError(null)
        setProfileNotice(null)
        setDriverNotice(null)
        setDriverError(null)
        return getAdminJson<UserProfile>('/api/users/me')
      })
      .then((result) => {
        if (!cancelled && result) setProfile(result)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        if (error instanceof ApiError && error.statusCode === 401) {
          onUnauthorized()
          return
        }
        setProfileError(error instanceof Error ? error.message : 'Profile could not be loaded.')
      })
      .finally(() => {
        if (!cancelled) setIsLoadingProfile(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, onUnauthorized])

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!profile) return
    setProfileNotice(null)
    setProfileError(null)
    setIsSavingProfile(true)
    const form = new FormData(event.currentTarget)

    try {
      const updated = await mutateAdminJson<UserProfile>('/api/users/me', 'PUT', {
        firstName: value(form, 'firstName'),
        lastName: value(form, 'lastName'),
        phoneNumber: value(form, 'phoneNumber'),
        address: value(form, 'address') || null,
      })
      setProfile(updated)
      onProfileUpdated(updated)
      setProfileNotice('Profile saved.')
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        onUnauthorized()
      } else {
        setProfileError(error instanceof Error ? error.message : 'Profile could not be saved.')
      }
    } finally {
      setIsSavingProfile(false)
    }
  }

  async function handleDriverSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setDriverError(null)
    setDriverNotice(null)
    setIsSavingDriver(true)
    const form = new FormData(event.currentTarget)
    const driverUserId = value(form, 'driverUserId')
    const verificationStatus = value(form, 'verificationStatus')

    try {
      const result = await mutateAdminJson<DriverProfile>(
        `/api/drivers/${encodeURIComponent(driverUserId)}/verify`,
        'PUT',
        { verificationStatus },
      )
      setDriverNotice(result)
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        onUnauthorized()
      } else {
        setDriverError(error instanceof Error ? error.message : 'Driver verification could not be updated.')
      }
    } finally {
      setIsSavingDriver(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="flex flex-col sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Administrator account</SheetTitle>
          <SheetDescription>
            Manage the signed-in profile or update a driver&apos;s verification status.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4 pb-4">
          <Tabs defaultValue="profile" className="flex flex-col gap-docket-md">
            <TabsList>
              <TabsTrigger value="profile">My profile</TabsTrigger>
              <TabsTrigger value="drivers">Driver verification</TabsTrigger>
            </TabsList>

            <TabsContent value="profile" className="flex flex-col gap-docket-md">
              {isLoadingProfile && (
                <div className="flex flex-col gap-docket-sm" role="status" aria-label="Loading profile">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              )}
              {profileError && (
                <Alert variant="destructive">
                  <AlertTitle>Profile request failed</AlertTitle>
                  <AlertDescription>{profileError}</AlertDescription>
                </Alert>
              )}
              {profileNotice && (
                <Alert>
                  <AlertTitle>Profile updated</AlertTitle>
                  <AlertDescription>{profileNotice}</AlertDescription>
                </Alert>
              )}
              {profile && !isLoadingProfile && (
                <form onSubmit={(event) => void handleProfileSubmit(event)}>
                  <FieldGroup className="gap-docket-md">
                    <Field>
                      <FieldLabel htmlFor="admin-first-name">First name</FieldLabel>
                      <Input
                        id="admin-first-name"
                        name="firstName"
                        defaultValue={profile.firstName}
                        maxLength={100}
                        required
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="admin-last-name">Last name</FieldLabel>
                      <Input
                        id="admin-last-name"
                        name="lastName"
                        defaultValue={profile.lastName}
                        maxLength={100}
                        required
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="admin-email">Email</FieldLabel>
                      <Input id="admin-email" value={profile.email} readOnly />
                      <FieldDescription>Email is not editable through this endpoint.</FieldDescription>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="admin-phone">Phone number</FieldLabel>
                      <Input
                        id="admin-phone"
                        name="phoneNumber"
                        type="tel"
                        defaultValue={profile.phoneNumber}
                        maxLength={20}
                        required
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="admin-address">Address</FieldLabel>
                      <Textarea
                        id="admin-address"
                        name="address"
                        defaultValue={profile.address ?? ''}
                        maxLength={500}
                        rows={3}
                      />
                    </Field>
                    <div className="flex items-center gap-docket-sm text-xs text-muted-foreground">
                      <Badge variant={profile.isActive ? 'secondary' : 'outline'}>
                        {profile.isActive ? 'Active account' : 'Inactive account'}
                      </Badge>
                      <span>{profile.role}</span>
                    </div>
                    <Button type="submit" disabled={isSavingProfile} className="min-h-11">
                      {isSavingProfile
                        ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                        : <Save data-icon="inline-start" aria-hidden="true" />}
                      {isSavingProfile ? 'Saving profile…' : 'Save profile'}
                    </Button>
                  </FieldGroup>
                </form>
              )}
            </TabsContent>

            <TabsContent value="drivers" className="flex flex-col gap-docket-md">
              <Alert>
                <ShieldCheck aria-hidden="true" />
                <AlertTitle>Driver account ID required</AlertTitle>
                <AlertDescription>
                  Enter the driver&apos;s existing user ID to verify or reject that account.
                </AlertDescription>
              </Alert>
              {driverError && (
                <Alert variant="destructive">
                  <AlertTitle>Verification update failed</AlertTitle>
                  <AlertDescription>{driverError}</AlertDescription>
                </Alert>
              )}
              {driverNotice && (
                <Alert>
                  <AlertTitle>Verification status updated</AlertTitle>
                  <AlertDescription>
                    Driver {driverNotice.userId} is now {driverNotice.verificationStatus}.
                  </AlertDescription>
                </Alert>
              )}
              <form onSubmit={(event) => void handleDriverSubmit(event)}>
                <FieldGroup className="gap-docket-md">
                  <Field>
                    <FieldLabel htmlFor="driver-user-id">Driver user ID</FieldLabel>
                    <Input
                      id="driver-user-id"
                      name="driverUserId"
                      inputMode="text"
                      autoComplete="off"
                      pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
                      title="Enter a valid user ID."
                      required
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="driver-verification-status">Verification status</FieldLabel>
                    <NativeSelect id="driver-verification-status" name="verificationStatus" defaultValue="Verified">
                      <NativeSelectOption value="Pending">Pending</NativeSelectOption>
                      <NativeSelectOption value="Verified">Verified</NativeSelectOption>
                      <NativeSelectOption value="Rejected">Rejected</NativeSelectOption>
                    </NativeSelect>
                  </Field>
                  <Button type="submit" disabled={isSavingDriver} className="min-h-11">
                    {isSavingDriver
                      ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                      : <ShieldCheck data-icon="inline-start" aria-hidden="true" />}
                    {isSavingDriver ? 'Updating status…' : 'Update verification'}
                  </Button>
                </FieldGroup>
              </form>
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  )
}
