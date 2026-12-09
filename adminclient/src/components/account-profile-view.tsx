import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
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
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { PhoneField } from '@/components/phone-field'
import { phoneWithCode } from '../../../pwa/form-options'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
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

export function AccountProfileView({
  isSupportAgent,
  onProfileUpdated,
  onUnauthorized,
}: {
  isSupportAgent: boolean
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
    let cancelled = false

    void Promise.resolve()
      .then(() => {
        if (cancelled) return null
        setIsLoadingProfile(true)
        setProfileError(null)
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
  }, [onUnauthorized])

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
        phoneNumber: phoneWithCode(value(form, 'phoneNumberCountryCode'), value(form, 'phoneNumber')),
        address: value(form, 'address') || null,
      })
      setProfile(updated)
      onProfileUpdated(updated)
      toast.success('Profile saved.')
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        onUnauthorized()
      } else {
        const msg = error instanceof Error ? error.message : 'Profile could not be saved.'
        setProfileError(msg)
        toast.error(msg)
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
      toast.success(`Driver ${result.userId} is now ${result.verificationStatus}.`)
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        onUnauthorized()
      } else {
        const msg = error instanceof Error ? error.message : 'Driver verification could not be updated.'
        setDriverError(msg)
        toast.error(msg)
      }
    } finally {
      setIsSavingDriver(false)
    }
  }

  const profileContent = (
    <div className="flex flex-col gap-docket-md">
      {isLoadingProfile && (
        <div className="flex flex-col gap-docket-sm" role="status" aria-label="Loading profile">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      )}
      {profileError && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Profile update failed</AlertTitle>
          <AlertDescription>{profileError}</AlertDescription>
        </Alert>
      )}
      {profileNotice && (
        <Alert role="status">
          <AlertTitle>Updated</AlertTitle>
          <AlertDescription>{profileNotice}</AlertDescription>
        </Alert>
      )}
      {profile && (
        <form onSubmit={(event) => void handleProfileSubmit(event)}>
          <FieldGroup className="gap-docket-md">
            <Field>
              <FieldLabel htmlFor="admin-profile-email">Email</FieldLabel>
              <Input id="admin-profile-email" value={profile.email} disabled />
              <FieldDescription>Account sign-in email cannot be edited here.</FieldDescription>
            </Field>
            <div className="grid gap-docket-md sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="admin-profile-first-name">First name</FieldLabel>
                <Input
                  id="admin-profile-first-name"
                  name="firstName"
                  defaultValue={profile.firstName}
                  maxLength={100}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="admin-profile-last-name">Last name</FieldLabel>
                <Input
                  id="admin-profile-last-name"
                  name="lastName"
                  defaultValue={profile.lastName}
                  maxLength={100}
                  required
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="admin-profile-phone">Phone number</FieldLabel>
              <PhoneField id="admin-profile-phone" name="phoneNumber" defaultValue={profile.phoneNumber} />
            </Field>
            <Field>
              <FieldLabel htmlFor="admin-profile-address">Address</FieldLabel>
              <Textarea
                id="admin-profile-address"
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
            <Button type="submit" disabled={isSavingProfile} className="w-fit">
              {isSavingProfile
                ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                : <Save data-icon="inline-start" aria-hidden="true" />}
              {isSavingProfile ? 'Saving profile…' : 'Save profile'}
            </Button>
          </FieldGroup>
        </form>
      )}
    </div>
  )

  return (
    <div className="flex flex-col gap-docket-lg">
      <div className="flex flex-col gap-docket-xs">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
          Account &amp; profile
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage your signed-in profile{isSupportAgent ? '' : ' and driver verification controls'}
        </p>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="font-heading text-lg font-semibold">
            {isSupportAgent ? 'My profile' : 'Account settings'}
          </CardTitle>
          <CardDescription>
            {isSupportAgent
              ? 'Update your contact details for the signed-in support account'
              : 'Update your signed-in profile or verify a driver account by ID'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isSupportAgent ? (
            profileContent
          ) : (
            <Tabs defaultValue="profile" className="flex flex-col gap-docket-md">
              <TabsList>
                <TabsTrigger value="profile">My profile</TabsTrigger>
                <TabsTrigger value="drivers">Driver verification</TabsTrigger>
              </TabsList>

              <TabsContent value="profile">
                {profileContent}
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
                  <Alert variant="destructive" role="alert">
                    <AlertTitle>Verification update failed</AlertTitle>
                    <AlertDescription>{driverError}</AlertDescription>
                  </Alert>
                )}
                {driverNotice && (
                  <Alert role="status">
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
                    <Button type="submit" disabled={isSavingDriver} className="w-fit">
                      {isSavingDriver
                        ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                        : <ShieldCheck data-icon="inline-start" aria-hidden="true" />}
                      {isSavingDriver ? 'Updating status…' : 'Update verification'}
                    </Button>
                  </FieldGroup>
                </form>
              </TabsContent>
            </Tabs>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
