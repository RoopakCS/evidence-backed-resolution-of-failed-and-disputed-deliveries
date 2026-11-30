# Identity Service

Identity Service handles account registration and login, issues and refreshes access tokens, and manages customer and driver profiles. It is the source of the user IDs and role claims used by the other Docket APIs.

## Run locally

Prerequisites: .NET 10 SDK and a MySQL 8.4 database.

1. Configure the `Database` and `Jwt` settings in `appsettings.Development.json` or with environment variables. Keep secret values out of source control.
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

The HTTP launch profile listens at `http://localhost:5000`. The sample requests in [IdentityService.http](IdentityService.http) use this URL.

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

Except for registration, login, and token refresh, routes require a bearer access token:

```http
Authorization: Bearer <access-token>
```

| Method | Route | Access | Purpose |
|---|---|---|---|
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

### Register and sign in

Self-registration is limited to `Customer` and `Driver`; privileged roles must be provisioned administratively. For example:

```http
POST /api/auth/register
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

Registration returns access and refresh tokens. Login accepts `emailOrPhone`, `email`, or `phoneNumber` together with `password`; the response includes token expiry timestamps and the user profile. Refresh tokens can be exchanged at `/api/auth/refresh` and revoked at `/api/auth/revoke`.

Driver availability is subject to driver verification. Requests for the authenticated user's profile derive the user ID from the token; the verification endpoint is restricted to Administrators.

For complete request and response examples, including driver profile setup and token revocation, see [IdentityService.http](IdentityService.http).
