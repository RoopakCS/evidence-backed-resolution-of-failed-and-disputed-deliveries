using Docket.Security.Storage;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Security.Cryptography;
using Docket.Security.Extensions;
using IdentityService.Configuration;
using IdentityService.Controllers;
using IdentityService.Data;
using IdentityService.Middleware;
using IdentityService.Models;
using IdentityService.Models.Enums;
using IdentityService.Onboarding;
using IdentityService.Repositories.Interfaces;
using IdentityService.Repositories.Implementations;
using IdentityService.Services.Interfaces;
using IdentityService.Services.Implementations;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MySqlConnector;
using System.Threading.RateLimiting;
if(args.Contains("--cloudinary")) {
 DotNetEnv.Env.NoClobber().Load(".env");
 string Setting(string key)=>Environment.GetEnvironmentVariable("EvidenceStorage__"+key)??"";
 var config=Options.Create(new EvidenceStorageSettings{CloudName=Setting("CloudName"),ApiKey=Setting("ApiKey"),ApiSecret=Setting("ApiSecret"),Folder=Setting("Folder")});
 using var http=new HttpClient();var store=new PrivateDriverDocuments(http,config);
 var bytes=Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=");
 var id=Guid.NewGuid();string key="";
 try {
  using var stream=new MemoryStream(bytes);
  var file=new Microsoft.AspNetCore.Http.FormFile(stream,0,bytes.Length,"licence","synthetic.png");
  key=await store.UploadAsync(id,"licence",file,"image/png",CancellationToken.None);
  var result=await store.ReadAsync(key,"image/png",CancellationToken.None);
  if(!result.Content.SequenceEqual(bytes))throw new Exception("Private document content did not match");
  Console.WriteLine("PASS real Cloudinary authenticated upload and expiring API download");
  foreach(var type in new[]{"upload","authenticated"}){
   using var response=await http.GetAsync($"https://res.cloudinary.com/{Uri.EscapeDataString(config.Value.CloudName)}/raw/{type}/{key}");
   if(response.IsSuccessStatusCode)throw new Exception("Permanent unsigned document URL was accessible");
  }
  Console.WriteLine("PASS permanent unsigned document URLs denied");
 } finally {if(key!="")await store.DeleteAsync(key);}
 Console.WriteLine("PASS synthetic Cloudinary test document removed");
 return;
}
var password=Environment.GetEnvironmentVariable("DOCKET_TEST_MYSQL_PASSWORD") ?? throw new Exception("Supply test database credentials through the environment.");
var database="docket_onboarding_test_"+Guid.NewGuid().ToString("N")[..16];
string Connection(string db)=>new MySqlConnectionStringBuilder{Server="127.0.0.1",Port=3308,UserID="root",Password=password,Database=db}.ConnectionString;
async Task Schema(bool create){
 if(!System.Text.RegularExpressions.Regex.IsMatch(database,"^docket_onboarding_test_[a-f0-9]{16}$"))throw new Exception("Unsafe test database name");
 await using var c=new MySqlConnection(Connection(""));await c.OpenAsync();using var cmd=new MySqlCommand($"{(create?"CREATE":"DROP")} DATABASE IF {(create?"NOT ":"")}EXISTS `{database}`",c);await cmd.ExecuteNonQueryAsync();
}
var opts=new DbContextOptionsBuilder<IdentityDbContext>().UseMySql(Connection(database),new MySqlServerVersion(new Version(8,4,0))).Options;
var checks=0;
void Check(bool yes,string name){if(!yes)throw new Exception("FAILED "+name);checks++;Console.WriteLine("PASS "+name);}
WebApplication? app=null;
try {
 await Schema(true);await using(var db=new IdentityDbContext(opts))await db.Database.MigrateAsync();
 var builder=WebApplication.CreateBuilder();builder.Logging.ClearProviders();builder.WebHost.UseUrls("http://127.0.0.1:0");
 var jwt=new JwtSettings{Issuer="onboarding-test",Audience="onboarding-test",SecretKey=Convert.ToHexString(RandomNumberGenerator.GetBytes(32))};
 builder.Configuration.AddInMemoryCollection(new Dictionary<string,string?>{["DRIVER_ACCOUNT_URL"]="https://driver.example.test/driver/account",["Jwt:Issuer"]=jwt.Issuer,["Jwt:Audience"]=jwt.Audience,["Jwt:SecretKey"]=jwt.SecretKey});
 builder.Services.AddDocketSecurity(builder.Configuration);builder.Services.Configure<JwtSettings>(builder.Configuration.GetSection("Jwt"));
 builder.Services.AddControllers().AddApplicationPart(typeof(DriverApplicationsController).Assembly).AddJsonOptions(o=>o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
 builder.Services.AddRateLimiter(o=>o.AddFixedWindowLimiter("driver-account",l=>{l.PermitLimit=1000;l.Window=TimeSpan.FromMinutes(1);}));
 builder.Services.AddDbContext<IdentityDbContext>(o=>o.UseMySql(Connection(database),new MySqlServerVersion(new Version(8,4,0))));
 builder.Services.AddScoped<DriverAccountService>();builder.Services.AddScoped<IUserRepository,UserRepository>();builder.Services.AddScoped<IRefreshTokenRepository,RefreshTokenRepository>();builder.Services.AddScoped<ITokenService,TokenService>();builder.Services.AddScoped<IAuthService,AuthService>();
 var storage=Options.Create(new EvidenceStorageSettings{CloudName="test",ApiKey="test",ApiSecret="test"});
 var cloud=new TestCloud();builder.Services.AddSingleton(new PrivateDriverDocuments(new HttpClient(cloud),storage));
 app=builder.Build();app.UseMiddleware<ExceptionHandlingMiddleware>();app.UseRateLimiter();app.UseAuthentication();app.UseAuthorization();app.MapControllers();await app.StartAsync();
 using var client=new HttpClient{BaseAddress=new Uri(app.Urls.Single())};using var admin=new HttpClient{BaseAddress=client.BaseAddress};
 admin.DefaultRequestHeaders.Authorization=new AuthenticationHeaderValue("Bearer",new TokenService(Options.Create(jwt)).GenerateAccessToken(new User{Role=Role.Administrator}).Token);
 var key=Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
 client.DefaultRequestHeaders.Add("X-Application-Key",key);
 MultipartFormDataContent Form(string suffix){var f=new MultipartFormDataContent();foreach(var p in new Dictionary<string,string>{{"firstName","Test"},{"lastName","Applicant"},{"email",$"applicant{suffix}@example.test"},{"phoneNumber","+15555550"+suffix.PadLeft(3,'0')},{"address","Synthetic test address"},{"licenseNumber","TEST-LIC-"+suffix},{"vehicleType","Van"},{"vehicleRegistrationNumber","TEST-REG-"+suffix}})f.Add(new StringContent(p.Value),p.Key);foreach(var name in new[]{"licence","aadhaar"}){var bytes=new ByteArrayContent(new byte[]{137,80,78,71,13,10,26,10,0,0,0,0});bytes.Headers.ContentType=new MediaTypeHeaderValue("image/png");f.Add(bytes,name,name+".png");}return f;}
 var response=await client.PostAsync("/api/driver-applications",Form("1"));Check(response.StatusCode==HttpStatusCode.Created,"application submission");var application=await response.Content.ReadFromJsonAsync<JsonElement>();var id=application.GetProperty("id").GetGuid();
 await using(var db=new IdentityDbContext(opts)){Check(!await db.Users.AnyAsync(),"pending application creates no identity account");Check((await db.DriverApplications.SingleAsync()).TrackingHash!=key,"tracking secret is hashed at rest");}
 response=await client.PostAsync("/api/driver-applications",Form("1"));Check(response.IsSuccessStatusCode,"same submission key is idempotent");
 using(var wrong=new HttpClient{BaseAddress=client.BaseAddress}){wrong.DefaultRequestHeaders.Add("X-Application-Key",Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32)));Check((await wrong.GetAsync($"/api/driver-applications/{id}/status")).StatusCode==HttpStatusCode.NotFound,"tracking requires matching private receipt");}
 Check((await client.GetAsync($"/api/driver-applications/{id}/documents/licence")).StatusCode==HttpStatusCode.Unauthorized,"anonymous document preview denied");
 Check((await admin.GetAsync($"/api/driver-applications/{id}/documents/licence")).IsSuccessStatusCode,"administrator document preview");
 Check((await admin.PostAsJsonAsync($"/api/driver-applications/{id}/decision",new{approve=true,licenceVerified=false,aadhaarVerified=false})).StatusCode==HttpStatusCode.BadRequest,"approval requires document verification");
 builder.Configuration["DRIVER_ACCOUNT_URL"]="";
 response=await admin.PostAsJsonAsync($"/api/driver-applications/{id}/decision",new{approve=true,licenceVerified=true,aadhaarVerified=true});Check(response.StatusCode==HttpStatusCode.ServiceUnavailable,"activation configuration failure refuses approval");
 await using(var db=new IdentityDbContext(opts)){Check((await db.DriverApplications.SingleAsync()).Status=="Pending"&&!await db.Users.AnyAsync(),"account creation failure rolls back decision");}
 builder.Configuration["DRIVER_ACCOUNT_URL"]="https://driver.example.test/driver/account";
 var decisions=await Task.WhenAll(Enumerable.Range(0,2).Select(_=>admin.PostAsJsonAsync($"/api/driver-applications/{id}/decision",new{approve=true,licenceVerified=true,aadhaarVerified=true})));
 Check(decisions.Count(r=>r.IsSuccessStatusCode)==1&&decisions.Count(r=>r.StatusCode==HttpStatusCode.Conflict)==1,"concurrent decisions produce one approval");
 string raw;
 await using(var db=new IdentityDbContext(opts)){
  var user=await db.Users.Include(u=>u.DriverProfile).SingleAsync();Check(!user.IsActive&&user.Role==Role.Driver&&user.DriverProfile!.VerificationStatus==DriverVerificationStatus.Verified,"approval creates inactive verified driver");
  Check(await db.OutboxMessages.CountAsync()==1&&await db.AccountTokens.CountAsync()==1,"approval commits exactly one activation outbox and token");
  using var payload=JsonDocument.Parse((await db.OutboxMessages.SingleAsync()).Payload);raw=payload.RootElement.GetProperty("ActionUrl").GetString()!.Split("token=")[1];
 }
 response=await client.PostAsJsonAsync("/api/driver-account/complete/activate",new{token=raw,password="Synthetic-Test-Password-994!"});Check(response.IsSuccessStatusCode,"activation sets driver password");
 response=await client.PostAsJsonAsync("/api/auth/login",new{emailOrPhone="applicant1@example.test",password="Synthetic-Test-Password-994!"});Check(response.IsSuccessStatusCode,"approved activated driver can log in");
 client.DefaultRequestHeaders.Remove("X-Application-Key");client.DefaultRequestHeaders.Add("X-Application-Key",Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32)));
 response=await client.PostAsync("/api/driver-applications",Form("2"));Check(response.IsSuccessStatusCode,"second application submission");var rejected=(await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
 response=await admin.PostAsJsonAsync($"/api/driver-applications/{rejected}/decision",new{approve=false,rejectionReason="Document does not meet the requirements"});Check(response.IsSuccessStatusCode,"permanent rejection stores reason");
 response=await admin.PostAsJsonAsync($"/api/driver-applications/{rejected}/decision",new{approve=true,licenceVerified=true,aadhaarVerified=true});Check(response.StatusCode==HttpStatusCode.Conflict,"rejected application cannot be reopened");
 client.DefaultRequestHeaders.Remove("X-Application-Key");client.DefaultRequestHeaders.Add("X-Application-Key",Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32)));
 response=await client.PostAsync("/api/driver-applications",Form("2"));Check(response.StatusCode==HttpStatusCode.Conflict,"rejected identity cannot resubmit");
 await using(var db=new IdentityDbContext(opts))Check(await db.Users.CountAsync()==1,"rejection never creates a driver account");
 response=await client.PostAsJsonAsync("/api/auth/register",new{firstName="Bypass",lastName="Test",email="bypass@example.test",phoneNumber="+15555550999",password="Synthetic-Test-Password-994!",role="Driver"});Check(response.StatusCode==HttpStatusCode.BadRequest,"direct driver self-registration bypass is blocked");
 cloud.Fail=true;
 response=await client.PostAsync("/api/driver-applications",Form("3"));Check(response.StatusCode==HttpStatusCode.ServiceUnavailable,"storage failure is surfaced without account creation");
 await using(var db=new IdentityDbContext(opts))Check(await db.DriverApplications.CountAsync()==2,"storage failure rolls back application reservation");
 Console.WriteLine($"PASS {checks} onboarding integration checks");
} finally {if(app is not null)await app.DisposeAsync();await Schema(false);}
sealed class TestCloud:HttpMessageHandler {
 public bool Fail;
 protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct){
  if(Fail)return new(HttpStatusCode.ServiceUnavailable);
  if(request.Method==HttpMethod.Get)return new(HttpStatusCode.OK){Content=new ByteArrayContent(new byte[]{137,80,78,71,13,10,26,10})};
  var text=await request.Content!.ReadAsStringAsync(ct);
  var key=System.Text.RegularExpressions.Regex.Match(text,@"[^\r\n]*driver-applications/[a-f0-9-]+/(licence|aadhaar)").Value;
  return new(HttpStatusCode.OK){Content=JsonContent.Create(new{type="authenticated",public_id=key})};
 }
}
