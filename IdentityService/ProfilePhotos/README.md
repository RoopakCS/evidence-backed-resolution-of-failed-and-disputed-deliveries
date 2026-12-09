# Customer profile photos

CustomerClient now uses the shared solid parcel mark on the landing page, mobile landing menu, normal/collapsed portal sidebar, favicon and install icons. Colors come from the existing design tokens.

Profile photos use the existing `EvidenceStorage` Cloudinary configuration and `Docket.Security.Storage.CloudinarySignature`; no second provider or profile-specific credential section is introduced. The upload is an authenticated Cloudinary **image** resource, resized to a maximum of 512 × 512. Permanent unsigned URLs are not exposed.

- `POST /api/users/me/photo`: Customer-only multipart `photo`, JPEG/PNG/WebP magic-byte validation, maximum 5 MB, authenticated and rate limited per account. Returns the updated `UserResponse`.
- `GET /api/users/me/photo`: returns only the current authenticated customer's photo with `private, no-store` and `nosniff` headers.
- `UserResponse.profilePhotoVersion`: lets the UI refresh an authorized blob URL after upload/replacement and on later sign-in.
- The additive `CustomerProfilePhotos` migration adds nullable storage-key, MIME and version fields. Existing users remain valid without a photo.
- Concurrent replacements use a conditional version update; the losing upload is removed and returns 409. Storage failures retain the previous working image. Replaced images are deleted after the database update succeeds.

The frontend updates its existing stored-user/session mechanism, displays the image on the profile and account menu, validates file size/type, disables duplicate upload actions and keeps initials as the offline/error fallback. Blob URLs are revoked on cleanup and are never saved to local storage. Existing PWA API exclusions keep photos out of service-worker caches.

For deployment, configure the already existing `EvidenceStorage__CloudName`, `EvidenceStorage__ApiKey` and `EvidenceStorage__ApiSecret` where IdentityService can read them, apply the migration, restart Identity, and rebuild CustomerClient. The LAN Nginx site now has an exact `/api/users/me/photo` proxy location with a bounded 6 MB multipart request limit. Do not put secrets into Git.

Validation performed locally: 18 isolated real-MySQL API checks, actual Cloudinary authenticated upload/download with unsigned URLs denied and synthetic image cleanup, production builds, and browser checks of landing/collapsed logos, upload display, session update, reload persistence and invalid-file handling. Browser UI checks use an isolated mocked customer/API state rather than modifying existing customer records.

Isolated API tests:

```bash
# Supply DOCKET_TEST_MYSQL_PASSWORD privately; tests create/drop only a unique test schema.
dotnet run --project IdentityService/Tests/ProfilePhotos/ProfilePhotosTests.csproj -c Release
```

The optional `-- --cloudinary` mode reads the existing Identity/root environment files, uploads only a synthetic image, tests private access, and deletes it afterward. It does not upload customer data.
