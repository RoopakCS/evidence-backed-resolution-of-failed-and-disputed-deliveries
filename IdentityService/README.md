# Identity Service

Identity Service handles account registration and login, issues and refreshes access tokens, and manages customer and driver profiles. It is the source of the user IDs and role claims used by the other Docket APIs.

## Run locally

Prerequisites: .NET 10 SDK and a MySQL 8.4 database.

1. Configure the `Database` settings in `appsettings.Development.json` or with environment variables. Configure `Jwt` settings when running the API. Keep secret values out of source control.
2. Start the Identity database from the repository root if using Docker Compose:

   ```sh
   docker compose up -d identity-db
   ```

   The compose service is configured for database `docket_identity` on host port `3308`. Set `DB_ROOT_PASSWORD` for Compose and configure the service's database credentials to match your local setup.
3. Apply the EF Core migrations, then start the API:

   ```sh
   dotnet ef database update --project IdentityService --startup-project IdentityService
   dotnet run --project IdentityService --launch-profile http
   ```

The HTTP launch profile listens at `http://localhost:5000`. The examples below use this base URL.

The unauthenticated `GET /health` endpoint returns HTTP `200` with `Healthy` when the service process is responding. It is a liveness check and does not probe the database.

### Bootstrap the first Administrator

Run the bootstrap command once per database. Accounts/password hashes persist across service restarts when MySQL data is retained.

### Administrator-created driver accounts

`POST /api/drivers/accounts` requires an Administrator JWT. Send the existing `CreateUserRequest` fields with `role: "Driver"` and a required `driverProfile` object containing `licenseNumber`, `vehicleType`, and `vehicleRegistrationNumber`. The login and profile are committed together, with Pending verification and Unavailable status. The response contains user details only. Email, phone and licence uniqueness are enforced; passwords remain BCrypt hashes.

Administrators explicitly verify through the existing `PUT /api/drivers/{userId}/verify` endpoint after reviewing details. The driver then chooses Available through `PUT /api/drivers/me/availability`. Self-registration cannot provision privileged roles; driver creation remains admin-only.

The generic admin user-creation endpoint also accepts optional `driverProfile` details for Driver accounts. Existing payloads without this field remain supported. No migration is required. Rebuild/restart IdentityService to enable the new route.

The isolated integration executable is `Tests/DriverAccounts/DriverAccountsTests.csproj`. With `DOCKET_TEST_MYSQL_PASSWORD` set privately, run `dotnet run --project IdentityService/Tests/DriverAccounts/DriverAccountsTests.csproj --configuration DriverAccounts` from the repository root. It migrates and removes a uniquely named test schema on local port 3308; application data is not modified.

### Run the bootstrap command

Self-registration cannot create privileged roles. For a local Development database with no existing Administrator, run:

```sh
dotnet run --project IdentityService --launch-profile http -- --bootstrap-admin
```

The command prompts for the account details and reads the password without echoing it. It stores a BCrypt password hash, refuses to run outside Development, and exits without changes if an Administrator already exists. Configure all `Database` settings and apply the IdentityService migrations first. Never pass passwords as command-line arguments or add them to configuration files.

### Configuration

The service reads the following settings:

| Setting | Purpose |
|---|---|
| `Database:Host` | MySQL hostname |
| `Database:Port` | MySQL port |
| `Database:Name` | Database name |
| `Database:Username` | Database user |
| `Database:Password` | Database password |
| `Jwt:SecretKey` | Signing key for access and refresh tokens |
| `Jwt:Issuer` | Token issuer |
| `Jwt:Audience` | Token audience |
| `Jwt:AccessTokenExpiryMinutes` | Access-token lifetime; defaults to 15 minutes |
| `Jwt:RefreshTokenExpiryDays` | Refresh-token lifetime; defaults to 30 days |

ASP.NET Core environment variables can override configuration, for example `Database__Host` and `Jwt__SecretKey`.

## API

Except for `/health`, registration, login, and token refresh, routes require a bearer access token:

```http
Authorization: Bearer <access-token>
```

| Method | Route | Access | Purpose |
|---|---|---|---|
| `GET` | `/health` | Public | Check that the service process is responding |
| `POST` | `/api/auth/register` | Anonymous | Register a Customer or Driver account |
| `POST` | `/api/auth/login` | Anonymous | Authenticate with email or phone and password |
| `POST` | `/api/auth/refresh` | Anonymous | Exchange a refresh token for new tokens |
| `POST` | `/api/auth/revoke` | Authenticated | Revoke a refresh token |
| `GET` | `/api/users/me` | Authenticated | Read the current user's profile |
| `PUT` | `/api/users/me` | Authenticated | Update the current user's profile |
| `GET` | `/api/drivers/me` | Driver | Read the current driver's profile |
| `PUT` | `/api/drivers/me` | Driver | Create or update the current driver's profile |
| `PUT` | `/api/drivers/me/availability` | Driver | Update driver availability |
| `PUT` | `/api/drivers/{driverUserId}/verify` | Administrator | Update a driver's verification status |

### Register and authenticate

Self-registration is limited to `Customer` and `Driver`; privileged roles must be provisioned administratively. Registration returns `201 Created` with an access token, refresh token, expiry timestamps, and user profile.

```http
POST http://localhost:5000/api/auth/register
Content-Type: application/json

{
  "firstName": "Alice",
  "lastName": "Johnson",
  "email": "alice@example.com",
  "phoneNumber": "+15550101001",
  "password": "replace-with-a-secure-password",
  "role": "Customer"
}
```

Sign in with any one of `emailOrPhone`, `email`, or `phoneNumber` and the password:

```http
POST http://localhost:5000/api/auth/login
Content-Type: application/json

{
  "emailOrPhone": "alice@example.com",
  "password": "replace-with-a-secure-password"
}
```

The login response has the same shape as the registration response:

```json
{
  "accessToken": "<access-token>",
  "accessTokenExpiresAt": "2026-11-30T12:00:00Z",
  "refreshToken": "<refresh-token>",
  "refreshTokenExpiresAt": "2026-12-30T11:45:00Z",
  "user": {
    "id": "<user-guid>",
    "firstName": "Alice",
    "lastName": "Johnson",
    "email": "alice@example.com",
    "phoneNumber": "+15550101001",
    "role": "Customer",
    "isActive": true,
    "address": null
  }
}
```

Use the refresh token to obtain a replacement token pair:

```http
POST http://localhost:5000/api/auth/refresh
Content-Type: application/json

{
  "refreshToken": "<refresh-token>"
}
```

The refresh response contains `accessToken`, `accessTokenExpiresAt`, `refreshToken`, and `refreshTokenExpiresAt`. Revoke a refresh token to log out that session:

```http
POST http://localhost:5000/api/auth/revoke
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "refreshToken": "<refresh-token>"
}
```

Successful revocation returns `204 No Content`.

### User profile

Read the current user's profile:

```http
GET http://localhost:5000/api/users/me
Authorization: Bearer <access-token>
```

Update the current user's profile. All fields except `address` are required in the update request:

```http
PUT http://localhost:5000/api/users/me
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "firstName": "Alice",
  "lastName": "Johnson",
  "phoneNumber": "+15550101001",
  "address": "742 Evergreen Terrace, Springfield"
}
```

Both profile endpoints return a user object containing `id`, `firstName`, `lastName`, `email`, `phoneNumber`, `role`, `isActive`, and `address`. The user ID is read from the access token rather than supplied by the caller.

### Driver profile and verification

Drivers create or update their profile with license and vehicle details:

```http
PUT http://localhost:5000/api/drivers/me
Authorization: Bearer <driver-access-token>
Content-Type: application/json

{
  "licenseNumber": "DL-2026-998877",
  "vehicleType": "Van",
  "vehicleRegistrationNumber": "KA-01-AB-1234"
}
```

Read the driver's profile:

```http
GET http://localhost:5000/api/drivers/me
Authorization: Bearer <driver-access-token>
```

The response includes the profile ID, user ID, license and vehicle details, `verificationStatus`, `availabilityStatus`, and timestamps. A profile that has not been created yet returns `404 Not Found`.

Only verified drivers can change their availability:

```http
PUT http://localhost:5000/api/drivers/me/availability
Authorization: Bearer <driver-access-token>
Content-Type: application/json

{
  "availabilityStatus": "Available"
}
```

Allowed availability values are `Available` and `Unavailable`. An Administrator can verify or reject a driver:

```http
PUT http://localhost:5000/api/drivers/<driver-user-guid>/verify
Authorization: Bearer <administrator-access-token>
Content-Type: application/json

{
  "verificationStatus": "Verified"
}
```

Allowed verification values are `Pending`, `Verified`, and `Rejected`. A driver token is required for driver routes; the verification route requires the Administrator role.
