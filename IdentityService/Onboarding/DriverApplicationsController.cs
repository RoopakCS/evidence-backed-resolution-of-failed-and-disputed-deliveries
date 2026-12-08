using System.Security.Cryptography;
using System.Text;
using Docket.Security.Claims;
using IdentityService.Data;
using IdentityService.Exceptions;
using IdentityService.Models;
using IdentityService.Models.Enums;
using IdentityService.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;
namespace IdentityService.Onboarding;
[ApiController,Route("api/driver-applications")]
public sealed class DriverApplicationsController(IdentityDbContext db,PrivateDriverDocuments documents,DriverAccountService accounts,ILogger<DriverApplicationsController> logger) : ControllerBase
{
    private string TrackingHash()
    {
        var raw=Request.Headers["X-Application-Key"].ToString();
        if(raw.Length!=64 || !raw.All(Uri.IsHexDigit)) throw new ServiceException(401,"A valid private application key is required.");
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(raw)));
    }
    private static object Status(DriverApplication a) => new { a.Id,a.Status,a.SubmittedAt,a.DecidedAt,a.RejectionReason,activationRequired=a.Status=="Approved" };
    private static object Detail(DriverApplication a) => new { a.Id,a.FirstName,a.LastName,a.Email,a.PhoneNumber,a.Address,a.LicenseNumber,a.VehicleType,a.VehicleRegistrationNumber,a.Status,a.SubmittedAt,a.DecidedAt,a.RejectionReason,a.DriverUserId,documents=new[]{new {kind="licence",mediaType=a.LicenceMediaType},new {kind="aadhaar",mediaType=a.AadhaarMediaType}} };
    [HttpPost,AllowAnonymous,EnableRateLimiting("driver-account"),RequestSizeLimit(11*1024*1024),RequestFormLimits(MultipartBodyLengthLimit=11*1024*1024)]
    public async Task<IActionResult> Submit([FromForm] DriverApplicationRequest request,CancellationToken ct)
    {
        var hash=TrackingHash();
        var existing=await db.DriverApplications.AsNoTracking().SingleOrDefaultAsync(a=>a.TrackingHash==hash,ct);
        if(existing is not null) return Ok(Status(existing));
        var licenceType=await PrivateDriverDocuments.ValidateAsync(request.Licence,ct);
        var aadhaarType=await PrivateDriverDocuments.ValidateAsync(request.Aadhaar,ct);
        var a=new DriverApplication {
            FirstName=request.FirstName.Trim(),LastName=request.LastName.Trim(),Email=request.Email.Trim().ToLowerInvariant(),PhoneNumber=request.PhoneNumber.Trim(),Address=request.Address.Trim(),
            LicenseNumber=request.LicenseNumber.Trim().ToUpperInvariant(),VehicleType=request.VehicleType.Trim(),VehicleRegistrationNumber=request.VehicleRegistrationNumber.Trim().ToUpperInvariant(),
            TrackingHash=hash,LicenceMediaType=licenceType,AadhaarMediaType=aadhaarType };
        if(new[]{a.FirstName,a.LastName,a.Address,a.LicenseNumber,a.VehicleType,a.VehicleRegistrationNumber}.Any(string.IsNullOrWhiteSpace)) throw new ServiceException(400,"Complete all application fields.");
        await using var tx=await db.Database.BeginTransactionAsync(ct);
        try {
            if(await db.Users.AnyAsync(u=>u.Email==a.Email || u.PhoneNumber==a.PhoneNumber,ct) || await db.DriverProfiles.AnyAsync(p=>p.LicenseNumber==a.LicenseNumber,ct))
                throw new ServiceException(409,"An account or application already uses these details.");
            db.DriverApplications.Add(a);
            await db.SaveChangesAsync(ct);
            a.LicenceObjectKey=documents.ObjectKey(a.Id,"licence");
            a.LicenceObjectKey=await documents.UploadAsync(a.Id,"licence",request.Licence,licenceType,ct);
            a.AadhaarObjectKey=documents.ObjectKey(a.Id,"aadhaar");
            a.AadhaarObjectKey=await documents.UploadAsync(a.Id,"aadhaar",request.Aadhaar,aadhaarType,ct);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return Created($"/api/driver-applications/{a.Id}/status",Status(a));
        } catch(DbUpdateException ex) when(ex.InnerException is MySqlException {Number:1062}) {
            await tx.RollbackAsync(CancellationToken.None);
            db.ChangeTracker.Clear();
            var duplicate=await db.DriverApplications.AsNoTracking().SingleOrDefaultAsync(x=>x.TrackingHash==hash,CancellationToken.None);
            if(duplicate is not null) return Ok(Status(duplicate));
            throw new ServiceException(409,"An account or application already uses these details. Rejected applications cannot be resubmitted.");
        } catch {
            await tx.RollbackAsync(CancellationToken.None);
            foreach(var key in new[]{a.LicenceObjectKey,a.AadhaarObjectKey})
                if(!string.IsNullOrEmpty(key)) try { await documents.DeleteAsync(key); } catch { logger.LogWarning("Private document cleanup needs attention for application {ApplicationId}",a.Id); }
            throw;
        }
    }
    [HttpGet("{id:guid}/status"),AllowAnonymous,EnableRateLimiting("driver-account")]
    public async Task<IActionResult> Track(Guid id,CancellationToken ct)
    {
        var hash=TrackingHash(); Response.Headers.CacheControl="no-store";
        var a=await db.DriverApplications.AsNoTracking().SingleOrDefaultAsync(a=>a.Id==id && a.TrackingHash==hash,ct);
        return a is null ? NotFound() : Ok(Status(a));
    }
    [HttpGet,Authorize(Roles="Administrator")]
    public async Task<IActionResult> List([FromQuery]string status="Pending",[FromQuery]int page=1,CancellationToken ct=default)
    {
        if(status is not ("Pending" or "Approved" or "Rejected")) return BadRequest(new {error="Unknown application status."});
        page=Math.Max(1,page);
        var query=db.DriverApplications.AsNoTracking().Where(a=>a.Status==status);
        var total=await query.CountAsync(ct);
        var rows=await query.OrderBy(a=>a.SubmittedAt).Skip((page-1)*20).Take(20).ToListAsync(ct);
        Response.Headers.CacheControl="no-store";
        return Ok(new {items=rows.Select(Detail),page,total,totalPages=Math.Max(1,(int)Math.Ceiling(total/20d))});
    }
    [HttpGet("{id:guid}"),Authorize(Roles="Administrator")]
    public async Task<IActionResult> Get(Guid id,CancellationToken ct)
    {
        Response.Headers.CacheControl="no-store";
        var a=await db.DriverApplications.AsNoTracking().SingleOrDefaultAsync(a=>a.Id==id,ct);
        return a is null ? NotFound() : Ok(Detail(a));
    }
    [HttpGet("{id:guid}/documents/{kind}"),Authorize(Roles="Administrator")]
    public async Task<IActionResult> Preview(Guid id,string kind,CancellationToken ct)
    {
        if(kind is not ("licence" or "aadhaar")) return NotFound();
        var a=await db.DriverApplications.AsNoTracking().SingleOrDefaultAsync(a=>a.Id==id,ct);
        if(a is null) return NotFound();
        var file=await documents.ReadAsync(kind=="licence" ? a.LicenceObjectKey : a.AadhaarObjectKey,kind=="licence" ? a.LicenceMediaType : a.AadhaarMediaType,ct);
        Response.Headers.CacheControl="no-store, private";
        Response.Headers["X-Content-Type-Options"]="nosniff";
        Response.Headers["Content-Security-Policy"]="default-src 'none'; sandbox";
        return File(file.Content,file.MediaType);
    }
    [HttpPost("{id:guid}/decision"),Authorize(Roles="Administrator")]
    public async Task<IActionResult> Decide(Guid id,[FromBody] DriverApplicationDecision request,CancellationToken ct)
    {
        if(!Guid.TryParse(User.GetUserId(),out var actor)) return Unauthorized();
        if(request.Approve && (!request.LicenceVerified || !request.AadhaarVerified)) return BadRequest(new {error="Verify both mandatory documents before approval."});
        if(!request.Approve && (string.IsNullOrWhiteSpace(request.RejectionReason) || request.RejectionReason.Trim().Length>2000)) return BadRequest(new {error="A rejection reason of 1–2000 characters is required."});
        await using var tx=await db.Database.BeginTransactionAsync(ct);
        try {
            var now=DateTime.UtcNow;
            var changed=await db.DriverApplications.Where(a=>a.Id==id && a.Status=="Pending").ExecuteUpdateAsync(s=>s.SetProperty(a=>a.Status,request.Approve?"Approved":"Rejected").SetProperty(a=>a.DecidedAt,now).SetProperty(a=>a.DecidedBy,actor).SetProperty(a=>a.RejectionReason,request.Approve?null:request.RejectionReason!.Trim()),ct);
            if(changed!=1) { await tx.RollbackAsync(ct); return Conflict(new {error="Application was already decided or does not exist. Decisions are final."}); }
            var a=await db.DriverApplications.SingleAsync(a=>a.Id==id,ct);
            if(request.Approve) {
                if(await db.Users.AnyAsync(u=>u.Email==a.Email || u.PhoneNumber==a.PhoneNumber,ct)) throw new ServiceException(409,"Account details are already in use. Approval was rolled back.");
                var user=new User {FirstName=a.FirstName,LastName=a.LastName,Email=a.Email,PhoneNumber=a.PhoneNumber,Address=a.Address,Role=Role.Driver,IsActive=false,PasswordHash=BCrypt.Net.BCrypt.HashPassword(Convert.ToHexString(RandomNumberGenerator.GetBytes(32)))};
                user.DriverProfile=new DriverProfile {UserId=user.Id,LicenseNumber=a.LicenseNumber,VehicleType=a.VehicleType,VehicleRegistrationNumber=a.VehicleRegistrationNumber,VerificationStatus=DriverVerificationStatus.Verified,AvailabilityStatus=DriverAvailabilityStatus.Unavailable};
                db.Users.Add(user); accounts.StageActivation(user); a.DriverUserId=user.Id;
            }
            await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
            return Ok(Detail(a));
        } catch(DbUpdateException ex) when(ex.InnerException is MySqlException {Number:1062}) {
            await tx.RollbackAsync(CancellationToken.None);
            throw new ServiceException(409,"Account details are already in use. Approval was rolled back.");
        }
    }
}
